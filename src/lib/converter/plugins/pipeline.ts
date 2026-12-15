import { nameIs, nameMatches, type ToolPlugin } from "../plugin";
import type { SurfaceStore } from "../store";
import { isHostname, isIp, isUrl, lines, normHost, parseDate, stripAnsi } from "../util";

// Outputs of the recon team's JSON pipeline (phase 1A passive discovery, 1B DNS
// resolution, 1C infrastructure mapping). Matched on file name like every other
// plug-in, so the files may move between phase folders.

const asList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" ? [v] : []);

/** Parsed objects of a .jsonl file. Broken lines are reported once, not fatal. */
function records(text: string, file: string, store: SurfaceStore): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  let bad = 0;
  for (const l of text.split(/\r?\n/)) {
    if (!l.trim()) continue;
    try {
      const v: unknown = JSON.parse(l);
      if (v && typeof v === "object" && !Array.isArray(v)) out.push(v as Record<string, unknown>);
      else bad++;
    } catch {
      bad++;
    }
  }
  if (bad) store.warnings.push(`${file}: ${bad} unreadable line(s) ignored`);
  return out;
}

/** Keeps the latest time any tool reported as the time of the scan. */
function seenAt(store: SurfaceStore, v: unknown) {
  const d = typeof v === "string" ? parseDate(v) : undefined;
  if (d && (!store.scannedAt || d > store.scannedAt)) store.scannedAt = d;
}

/** discoveries.jsonl: {"host", "sources": ["subfinder", ...]} */
export const discoveries: ToolPlugin = {
  id: "passive-discoveries",
  label: "Passive discovery with sources",
  match: nameMatches(/^discover(y|ies).*\.jsonl$/),
  async parse(f, ctx) {
    for (const r of records(await ctx.readText(f), f.rel, ctx.store)) {
      if (typeof r.host !== "string" || !isHostname(r.host)) continue;
      const sources = asList(r.sources);
      for (const s of sources.length ? sources : ["passive-merge"]) ctx.store.host(r.host, SOURCE_IDS[s] ?? s);
    }
  },
};

/** Same ids as the text-file plug-ins, so one tool never counts as two sources. */
const SOURCE_IDS: Record<string, string> = { crtsh: "crt.sh", github: "github-subdomains" };

/** dnsx JSON lines (dnsx.jsonl, resolved*.jsonl) and the merged phaseN_master.jsonl. */
export const dnsRecords: ToolPlugin = {
  id: "dnsx-json",
  label: "DNS answers (dnsx JSON)",
  match: nameMatches(/^(dnsx|resolved|phase\d*_master).*\.jsonl$/),
  async parse(f, ctx) {
    for (const r of records(await ctx.readText(f), f.rel, ctx.store)) {
      if (typeof r.host !== "string" || !isHostname(r.host)) continue;
      // The master file nests the answer under "dns", and lists unresolved hosts too.
      const dns = (f.name.includes("_master") ? r.dns : r) as Record<string, unknown> | undefined;
      if (!dns) {
        ctx.store.host(r.host, "passive-merge");
        continue;
      }
      const addrs = asList(dns.a).filter(isIp);
      const cnames = asList(dns.cname).filter(isHostname);
      ctx.store.host(r.host, "dnsx", { resolved: addrs.length > 0 || cnames.length > 0 });
      if (addrs.length) ctx.store.freshDns.add(normHost(r.host));
      for (const a of addrs) ctx.store.link(r.host, a, "dnsx");
      for (const c of cnames) ctx.store.cname(r.host, c, "dnsx");
      seenAt(ctx.store, dns.timestamp);
    }
  },
};

interface Infrastructure {
  run_at?: string;
  host_infrastructure?: { host: string; ips?: string[]; cnames?: string[]; cdn_cloud?: { ip: string; classification?: string }[] }[];
  cname_providers?: { cname: string; hosts?: string[] }[];
  tls_discovered_hosts?: string[];
}

/** infrastructure.json: IPs, CNAMEs, cloud / CDN classification and TLS names per host. */
export const infrastructure: ToolPlugin = {
  id: "infrastructure-map",
  label: "Infrastructure map (cdncheck, tlsx)",
  match: nameMatches(/^infrastructure.*\.json$/),
  async parse(f, ctx) {
    const j = await ctx.readJson<Infrastructure>(f);
    for (const h of j.host_infrastructure ?? []) {
      if (!isHostname(h.host)) continue;
      if (h.ips?.length) ctx.store.freshDns.add(normHost(h.host));
      for (const ip of h.ips ?? []) ctx.store.link(h.host, ip, "dnsx");
      for (const c of h.cnames ?? []) if (isHostname(c)) ctx.store.cname(h.host, c, "dnsx");
      for (const c of h.cdn_cloud ?? []) {
        const ip = ctx.store.ip(c.ip, "cdncheck");
        // "[cloud] [aws]", possibly with ANSI colours
        const tags = [...stripAnsi(c.classification ?? "").matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].toLowerCase());
        if (ip && tags[0]) ip.kind = tags[0];
        if (ip && tags[1]) ip.provider = tags[1];
      }
    }
    for (const p of j.cname_providers ?? [])
      for (const h of p.hosts ?? []) if (isHostname(h) && isHostname(p.cname)) ctx.store.cname(h, p.cname, "dnsx");
    for (const n of j.tls_discovered_hosts ?? []) if (isHostname(n)) ctx.store.host(n, "tlsx");
    seenAt(ctx.store, j.run_at);
  },
};

/** tls_discovered_hosts.txt: names read from the certificates the servers present. */
export const tlsDiscovered: ToolPlugin = {
  id: "tls-discovered",
  label: "Names on live certificates (tlsx)",
  match: nameMatches(/^tls_discovered.*\.txt$/),
  async parse(f, ctx) {
    for (const l of lines(await ctx.readText(f))) if (isHostname(l)) ctx.store.host(l, "tlsx");
  },
};

/** Certificate transparency logs: crt.sh rows and certspotter (pages of) issuances. */
export const certLogs: ToolPlugin = {
  id: "cert-logs",
  label: "Certificate logs (crt.sh, certspotter)",
  match: nameMatches(/^(crt\.?sh|certspotter).*\.json$/),
  async parse(f, ctx) {
    const source = f.name.startsWith("crt") ? "crt.sh" : "certspotter";
    const rows = ((await ctx.readJson<unknown[]>(f)) ?? []).flat() as Record<string, unknown>[];
    for (const r of rows) {
      const names = [...asList(r.dns_names), ...asList(r.common_name), ...asList(r.name_value).flatMap((v) => v.split("\n"))];
      // Wildcards ("*.example.com") cover names, they are not a host themselves.
      for (const n of new Set(names.map(normHost))) if (isHostname(n) && !n.startsWith("*.")) ctx.store.host(n, source);
    }
  },
};

/** summary.json of a phase: states the target domain and when the phase ran. */
export const phaseSummary: ToolPlugin = {
  id: "phase-summary",
  label: "Phase summaries",
  match: nameIs("summary.json"),
  async parse(f, ctx) {
    const j = await ctx.readJson<{ domain?: string; run_at?: string }>(f);
    seenAt(ctx.store, j.run_at);
    if (j.domain && isHostname(j.domain)) {
      ctx.store.declaredTarget ??= normHost(j.domain);
      ctx.store.records++;
    }
  },
};

/** Catch-all for JSON lines nobody wrote a plug-in for: imports the host / IP / URL each record names. */
export const genericJsonl: ToolPlugin = {
  id: "generic-jsonl",
  label: "Unrecognised JSON lines (auto-detected)",
  match: (f) => f.ext === ".jsonl",
  async parse(f, ctx) {
    const source = `unknown:${f.name}`;
    let used = 0;
    for (const r of records(await ctx.readText(f), f.rel, ctx.store)) {
      const v = [r.url, r.host, r.hostname, r.subdomain, r.ip, r.input].find((x): x is string => typeof x === "string" && (isUrl(x) || isIp(x) || isHostname(x)));
      if (!v) continue;
      if (isUrl(v)) ctx.store.url(v, source);
      else if (isIp(v)) ctx.store.ip(v, source);
      else ctx.store.host(v, source);
      used++;
    }
    ctx.store.warnings.push(`${f.rel}: no plug-in for this file, auto-imported ${used} entries. Add a plug-in for full detail.`);
  },
};

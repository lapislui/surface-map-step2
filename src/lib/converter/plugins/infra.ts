import { nameIs, nameMatches, type ToolPlugin } from "../plugin";
import { ipFromPtr, isHostname, isIp, lines, normHost } from "../util";

/** cdncheck output: "52.172.10.250 [cloud] [azure]" (ANSI colours stripped) */
export const cdnMap: ToolPlugin = {
  id: "cdncheck",
  label: "Cloud / CDN detection (cdncheck)",
  match: nameMatches(/^cdn(_map|check).*\.txt$/),
  async parse(f, ctx) {
    for (const l of lines(await ctx.readText(f))) {
      const [addr] = l.split(/\s+/);
      const tags = [...l.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1].toLowerCase());
      const ip = ctx.store.ip(addr, "cdncheck");
      if (!ip) continue;
      if (tags[0]) ip.kind = tags[0];
      if (tags[1]) ip.provider = tags[1];
    }
  },
};

/** IPs the in-scope hosts resolved to: host_ips.txt */
export const hostIps: ToolPlugin = {
  id: "host-ips",
  label: "Resolved host IPs",
  match: nameIs("host_ips.txt"),
  async parse(f, ctx) {
    for (const l of lines(await ctx.readText(f))) ctx.store.ip(l, "dnsx");
  },
};

/** Non-CDN IPs that might be the real origin servers. */
export const originCandidates: ToolPlugin = {
  id: "origin-candidates",
  label: "Origin server candidates",
  match: nameIs("host_origin_candidates.txt", "origin_candidate_ips.txt", "infra_ips.txt"),
  async parse(f, ctx) {
    for (const l of lines(await ctx.readText(f))) {
      const ip = ctx.store.ip(l, "origin-check");
      if (ip) ip.originCandidate = true;
    }
  },
};

/** "      5 ghs.google.com" (uniq -c of CNAME targets) */
export const cnameProviders: ToolPlugin = {
  id: "cname-providers",
  label: "CNAME / third-party providers",
  match: nameIs("cname_providers.txt"),
  async parse(f, ctx) {
    for (const l of lines(await ctx.readText(f))) {
      const m = l.match(/^(\d+)\s+(\S+)$/) ?? l.match(/^()(\S+)$/);
      if (!m || !isHostname(m[2])) continue;
      const t = normHost(m[2]);
      if (!ctx.store.providerCounts.has(t)) ctx.store.providerCounts.set(t, new Set());
      ctx.store.records++;
    }
  },
};

/** CIDR blocks owned by the target's ASN(s). */
export const asnRanges: ToolPlugin = {
  id: "asnmap",
  label: "ASN IP ranges",
  match: nameMatches(/^asn.*\.txt$/),
  async parse(f, ctx) {
    for (const l of lines(await ctx.readText(f))) {
      const m = l.match(/^(\d+\.\d+\.\d+\.\d+)\/(\d{1,2})$/);
      if (!m) continue;
      ctx.store.ipRanges.push({ cidr: l, addresses: 2 ** (32 - Number(m[2])) });
      ctx.store.records++;
    }
  },
};

/** all_ips.txt is the ASN ranges expanded to single IPs (tens of thousands).
 *  Mapping each would bury the client's real assets, so only count them. */
export const ipExpansion: ToolPlugin = {
  id: "ip-expansion",
  label: "Expanded ASN IP list",
  match: nameIs("all_ips.txt"),
  async parse(f, ctx) {
    const n = lines(await ctx.readText(f)).filter(isIp).length;
    ctx.store.warnings.push(`all_ips.txt: ${n} addresses from ASN ranges counted, not mapped individually`);
  },
};

/** PTR names (dnsx -ptr): reverse_dns.txt */
export const reverseDns: ToolPlugin = {
  id: "reverse-dns",
  label: "Reverse DNS (PTR)",
  match: nameMatches(/^(reverse_dns|ptr).*\.txt$/),
  async parse(f, ctx) {
    for (const l of lines(await ctx.readText(f))) {
      const ip = ipFromPtr(l);
      if (ip) {
        const rec = ctx.store.ip(ip, "reverse-dns");
        if (rec) rec.ptr = normHost(l);
      } else {
        ctx.store.unmatchedPtrs.push(normHost(l));
      }
    }
  },
};

/** Hostnames seen on infrastructure (PTR + TLS names). Provider PTRs are folded
 *  into their IP; real names become (possibly out-of-scope) related hosts. */
export const infraHostnames: ToolPlugin = {
  id: "infra-hostnames",
  label: "Infrastructure hostnames",
  match: nameMatches(/^infra_hostnames.*\.txt$|^tls_names\.txt$/),
  async parse(f, ctx) {
    for (const l of lines(await ctx.readText(f))) {
      if (isIp(l)) {
        ctx.store.ip(l, "tls-names");
        continue;
      }
      const ip = ipFromPtr(l);
      if (ip) {
        const rec = ctx.store.ip(ip, "reverse-dns");
        if (rec && !rec.ptr) rec.ptr = normHost(l);
        continue;
      }
      if (isHostname(l)) {
        const h = ctx.store.host(l, "infra-hostnames", { discovered: false });
        if (!h.tags.includes("infra")) h.tags.push("infra");
      }
    }
  },
};

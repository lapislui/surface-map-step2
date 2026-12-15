import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { analyze } from "./analyzers";
import type { PluginContext, ScanFile, ToolPlugin } from "./plugin";
import { plugins as defaultPlugins } from "./plugins";
import { SurfaceStore } from "./store";
import type { Severity, SurfaceModel } from "./types";
import { inferRoot, uniqPush } from "./util";

async function walk(dir: string, root = dir): Promise<ScanFile[]> {
  const out: ScanFile[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(abs, root)));
    else if (e.isFile()) {
      const name = e.name.toLowerCase();
      out.push({
        abs,
        rel: path.relative(root, abs).split(path.sep).join("/"),
        name,
        ext: path.extname(name),
        size: (await stat(abs)).size,
      });
    }
  }
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

export interface ConvertOptions {
  target?: string; // root domain; inferred when omitted
  plugins?: ToolPlugin[];
  now?: Date;
}

export async function convertScan(scanDir: string, opts: ConvertOptions = {}): Promise<SurfaceModel> {
  const store = new SurfaceStore();
  const files = await walk(scanDir);
  const runs = new Map<string, { plugin: ToolPlugin; files: string[]; records: number }>();
  const skipped: { file: string; reason: string }[] = [];

  const ctx: PluginContext = {
    store,
    scanDir,
    readText: (f) => readFile(f.abs, "utf8"),
    readJson: async (f) => JSON.parse(await readFile(f.abs, "utf8")),
    skip: (f, reason) => skipped.push({ file: f.rel, reason }),
  };

  for (const f of files) {
    const plugin = (opts.plugins ?? defaultPlugins).find((p) => p.match(f));
    if (!plugin) {
      skipped.push({ file: f.rel, reason: "no plug-in for this file type" });
      continue;
    }
    if (f.size === 0 && plugin.id !== "tool-state") {
      skipped.push({ file: f.rel, reason: `empty output (${plugin.label})` });
      continue;
    }
    const before = store.records;
    try {
      await plugin.parse(f, ctx);
    } catch (e) {
      store.warnings.push(`${f.rel}: ${plugin.id} failed: ${(e as Error).message}`);
      continue;
    }
    if (plugin.id === "screenshots" || plugin.id === "tool-state") continue;
    if (store.records === before && plugin.id !== "ip-expansion") {
      skipped.push({ file: f.rel, reason: `no entries (${plugin.label})` });
      continue;
    }
    const run = runs.get(plugin.id) ?? { plugin, files: [], records: 0 };
    run.files.push(f.rel);
    run.records += store.records - before;
    runs.set(plugin.id, run);
  }

  return finalise(store, {
    target: opts.target,
    now: opts.now ?? new Date(),
    sourceDir: path.basename(scanDir),
    plugins: [...runs.values()].map((r) => ({ plugin: r.plugin.id, label: r.plugin.label, files: r.files, records: r.records })),
    skippedFiles: skipped,
  });
}

export interface FinaliseOptions extends Pick<SurfaceModel["meta"], "sourceDir" | "plugins" | "skippedFiles"> {
  target?: string;
  now: Date;
}

/** Turns what the plug-ins (or the web check) gathered into the finished model, findings included. */
export function finalise(store: SurfaceStore, opts: FinaliseOptions): SurfaceModel {
  const folded = store.foldColourResidue();
  if (folded.length)
    store.warnings.push(`${folded.length} name(s) had a broken terminal colour code stuck on the front (e.g. ${folded[0]}); matched to the real host`);
  const stale = store.dropStaleDns();
  if (stale) store.warnings.push(`${stale} old address(es) remembered by VirusTotal left out: this scan's own DNS check gave a different answer`);
  const hosts = [...store.hosts.values()];
  const target = (opts.target ?? store.declaredTarget ?? inferRoot(hosts.filter((h) => h.discoveredBy.length).map((h) => h.name))).toLowerCase();
  if (!target) throw new Error("Could not work out the target domain. Pass it with --target example.com");

  for (const h of hosts) {
    h.inScope = h.name === target || h.name.endsWith("." + target);
    h.isRoot = h.name === target;
    if (h.live || h.ips.length) h.resolved = true;
    if (!h.inScope) uniqPush(h.tags, "out-of-scope");
  }
  for (const ip of store.ips.values()) {
    if (ip.originCandidate) for (const hn of ip.hosts) uniqPush(store.hosts.get(hn)!.tags, "origin-candidate");
  }
  // A host whose URLs are all known-dead (5xx / none) is still "resolved" but not "live".
  for (const h of hosts) {
    if (h.urls.length && h.urls.every((u) => (store.urls.get(u)?.status ?? 0) >= 500)) h.live = false;
  }

  const ips = [...store.ips.values()].sort((a, b) => b.hosts.length - a.hosts.length || a.ip.localeCompare(b.ip, "en", { numeric: true }));
  const urls = [...store.urls.values()].sort((a, b) => a.host.localeCompare(b.host) || a.url.localeCompare(b.url));
  const sortedHosts = hosts.sort((a, b) => Number(b.isRoot) - Number(a.isRoot) || a.name.localeCompare(b.name));
  const { now } = opts;
  // Judge time-based rules (cert expiry) against when the scan ran, not when we converted it.
  const scannedAt = store.scannedAt ?? now;
  const findings = analyze({ target, now: scannedAt, hosts: sortedHosts, ips, urls });

  const sev: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  findings.forEach((f) => sev[f.severity]++);
  const inScope = sortedHosts.filter((h) => h.inScope);

  return {
    schemaVersion: 1,
    meta: {
      target,
      generatedAt: now.toISOString(),
      scannedAt: scannedAt.toISOString(),
      sourceDir: opts.sourceDir,
      plugins: opts.plugins,
      skippedFiles: opts.skippedFiles,
      warnings: [...store.warnings, ...(store.unmatchedPtrs.length ? [`PTR names with no IP mapping: ${store.unmatchedPtrs.join(", ")}`] : [])],
    },
    hosts: sortedHosts,
    ips,
    urls,
    // A CNAME to another name of the target is an alias, not a third party.
    providers: [...store.providerCounts].filter(([name]) => name !== target && !name.endsWith("." + target)).map(([name, hs]) => ({ name, hosts: hs.size, cnames: [...hs] })).sort((a, b) => b.hosts - a.hosts),
    ipRanges: store.ipRanges,
    findings,
    stats: {
      subdomainsFound: inScope.length,
      subdomainsResolved: inScope.filter((h) => h.resolved).length,
      liveHosts: inScope.filter((h) => h.live).length,
      liveUrls: urls.filter((u) => u.status && u.status < 500).length,
      uniqueIps: ips.length,
      screenshots: urls.filter((u) => u.screenshot).length,
      technologies: new Set(urls.flatMap((u) => u.tech)).size,
      loginPages: urls.filter((u) => u.isLogin).length,
      findingsBySeverity: sev,
    },
  };
}

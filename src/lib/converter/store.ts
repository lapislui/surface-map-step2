import type { HostAsset, IpAsset, SurfaceModel, UrlAsset } from "./types";
import { isIp, isPrivateIp, normHost, parseUrl, uniqPush } from "./util";

/** Mutable builder the plug-ins write into. Everything is upsert, so the same
 *  host showing up in five tool outputs just gathers five sources. */
export class SurfaceStore {
  hosts = new Map<string, HostAsset>();
  ips = new Map<string, IpAsset>();
  urls = new Map<string, UrlAsset>();
  providerCounts = new Map<string, Set<string>>(); // cname target -> hosts
  ipRanges: { cidr: string; addresses: number }[] = [];
  unmatchedPtrs: string[] = [];
  warnings: string[] = [];
  records = 0;
  scannedAt?: Date; // latest probe time reported by any tool
  freshDns = new Set<string>(); // hosts with a DNS answer from this scan (not from a third party's history)
  declaredTarget?: string; // root domain, when a tool output states it

  /** Reopens a finished model so more results can be added to it. */
  static fromModel(source: SurfaceModel): SurfaceStore {
    const m = structuredClone(source);
    const s = new SurfaceStore();
    for (const h of m.hosts) s.hosts.set(h.name, h);
    for (const i of m.ips) s.ips.set(i.ip, i);
    for (const u of m.urls) s.urls.set(u.url, u);
    for (const p of m.providers) s.providerCounts.set(p.name, new Set(p.cnames));
    s.ipRanges = m.ipRanges;
    s.warnings = m.meta.warnings;
    s.scannedAt = new Date(m.meta.scannedAt);
    s.declaredTarget = m.meta.target;
    return s;
  }

  host(name: string, plugin: string, opts: { resolved?: boolean; discovered?: boolean } = {}): HostAsset {
    const n = normHost(name);
    let h = this.hosts.get(n);
    if (!h) {
      h = {
        name: n,
        inScope: false,
        isRoot: false,
        discoveredBy: [],
        resolved: false,
        ips: [],
        cnames: [],
        certNames: [],
        urls: [],
        live: false,
        tags: [],
      };
      this.hosts.set(n, h);
    }
    if (opts.discovered !== false) uniqPush(h.discoveredBy, plugin);
    if (opts.resolved) h.resolved = true;
    this.records++;
    return h;
  }

  /**
   * Some tools lose the escape byte of a colour code but keep the rest, so
   * "ESC[36mwww.x.com" is written as "36mwww.x.com". Folds such a name into the real
   * host, but only when that host is known and the odd one carries no data of its own.
   */
  foldColourResidue(): string[] {
    const folded: string[] = [];
    for (const h of [...this.hosts.values()]) {
      const real = this.hosts.get(h.name.match(/^\d{1,2}m(.+)$/)?.[1] ?? "");
      if (!real || h.ips.length || h.cnames.length || h.urls.length) continue;
      uniqPush(real.discoveredBy, ...h.discoveredBy);
      this.hosts.delete(h.name);
      folded.push(h.name);
    }
    return folded;
  }

  /** VirusTotal remembers old DNS answers. Where this scan has its own answer, drop the ones it did not confirm. */
  dropStaleDns(): number {
    let dropped = 0;
    for (const ip of [...this.ips.values()]) {
      if (ip.discoveredBy.some((d) => d !== "virustotal")) continue;
      const stale = ip.hosts.filter((h) => this.freshDns.has(h));
      if (!stale.length) continue;
      for (const n of stale) {
        const h = this.hosts.get(n)!;
        h.ips = h.ips.filter((a) => a !== ip.ip);
      }
      ip.hosts = ip.hosts.filter((h) => !stale.includes(h));
      if (!ip.hosts.length) this.ips.delete(ip.ip);
      dropped += stale.length;
    }
    return dropped;
  }

  ip(addr: string, plugin: string): IpAsset | undefined {
    if (!isIp(addr)) return undefined;
    let i = this.ips.get(addr);
    if (!i) {
      i = { ip: addr, private: isPrivateIp(addr), hosts: [], originCandidate: false, discoveredBy: [] };
      this.ips.set(addr, i);
    }
    uniqPush(i.discoveredBy, plugin);
    this.records++;
    return i;
  }

  link(hostName: string, addr: string, plugin: string) {
    const ip = this.ip(addr, plugin);
    if (!ip) return;
    const h = this.host(hostName, plugin, { resolved: true, discovered: false });
    uniqPush(h.ips, addr);
    uniqPush(ip.hosts, h.name);
  }

  cname(hostName: string, target: string, plugin: string) {
    const h = this.host(hostName, plugin, { resolved: true, discovered: false });
    const t = normHost(target);
    uniqPush(h.cnames, t);
    if (!this.providerCounts.has(t)) this.providerCounts.set(t, new Set());
    this.providerCounts.get(t)!.add(h.name);
  }

  url(raw: string, plugin: string): UrlAsset | undefined {
    const p = parseUrl(raw);
    if (!p) {
      this.warnings.push(`${plugin}: could not parse URL "${raw}"`);
      return undefined;
    }
    let u = this.urls.get(p.url);
    if (!u) {
      u = {
        ...p,
        tech: [],
        headers: {},
        cookies: [],
        consoleErrors: 0,
        requests: 0,
        isLogin: false,
        discoveredBy: [],
      };
      this.urls.set(p.url, u);
    }
    uniqPush(u.discoveredBy, plugin);
    const h = this.host(p.host, plugin, { discovered: false });
    uniqPush(h.urls, p.url);
    this.records++;
    return u;
  }
}

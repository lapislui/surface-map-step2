// Turns the converter's SurfaceModel into the smaller, UI-shaped view the
// client components render. Pure function: runs on the server, output is
// serialised to the client.

import type { Finding, Severity, SurfaceModel, UrlAsset } from "@/lib/converter/types";

export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];
const RANK: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };

export const worst = (a: Severity | null, b: Severity | null): Severity | null =>
  a === null ? b : b === null ? a : RANK[a] <= RANK[b] ? a : b;

export type GroupKind = "cloud" | "cdn" | "waf" | "saas" | "other";

export interface GroupView {
  id: string;
  label: string;
  kind: GroupKind;
  hosts: string[];
}

export const SECURITY_HEADERS = [
  ["strict-transport-security", "HSTS"],
  ["content-security-policy", "CSP"],
  ["x-frame-options", "Frame options"],
  ["x-content-type-options", "No-sniff"],
  ["referrer-policy", "Referrer policy"],
  ["permissions-policy", "Permissions policy"],
] as const;

export interface UrlView {
  url: string;
  host: string;
  status?: number;
  title?: string;
  screenshot?: string;
  isLogin: boolean;
  tech: string[];
  server?: string;
  headers: { label: string; present: boolean }[];
  cookies: { name: string; secure: boolean; httpOnly: boolean }[];
  tls?: { issuer?: string; subject?: string; validTo?: string; protocol?: string };
  severity: Severity | null;
}

export interface HostView {
  name: string;
  short: string;
  group: string | null;
  live: boolean;
  resolved: boolean;
  inScope: boolean;
  isRoot: boolean;
  ips: { ip: string; provider?: string; kind?: string; ptr?: string; private: boolean }[];
  cnames: string[];
  certNames: string[];
  tags: string[];
  discoveredBy: string[];
  urls: UrlView[];
  severity: Severity | null;
  findingIds: string[];
  tech: string[];
  vt?: { malicious: number; suspicious: number; harmless: number; categories: string[] };
}

export interface TechView {
  name: string;
  versions: string[];
  hosts: string[];
}

export interface SurfaceView {
  target: string;
  scannedAt: string;
  generatedAt: string;
  stats: SurfaceModel["stats"];
  hosts: HostView[];
  groups: GroupView[];
  findings: Finding[];
  tech: TechView[];
  ipRanges: SurfaceModel["ipRanges"];
  plugins: { label: string; records: number }[];
  totalIps: number;
}

const PROVIDER_LABEL: Record<string, string> = {
  aws: "Amazon Web Services",
  azure: "Microsoft Azure",
  google: "Google",
  cloudfront: "AWS CloudFront",
  cloudflare: "Cloudflare",
  office365: "Microsoft 365",
};

/** CNAME targets that tell us who really hosts a name. */
const CNAME_RULES: [RegExp, string][] = [
  [/cloudfront\.net$/, "cloudfront"],
  [/(amazonaws\.com|elb\.amazonaws\.com)$/, "aws"],
  [/(ghs\.google\.com|googlehosted\.com)$/, "google"],
  [/(outlook\.com|office\.com|office365\.com|cloud\.microsoft)$/, "office365"],
  [/(nopaperforms\.com|pageserve\.co|odoo\.com|thinkexam\.in|netcorecloud\.net)$/, "saas"],
];

function kindOf(id: string, ipKind?: string): GroupKind {
  if (id === "saas") return "saas";
  if (id === "other") return "other";
  if (ipKind === "cdn" || ipKind === "waf" || ipKind === "cloud") return ipKind;
  return id === "cloudfront" ? "cdn" : id === "cloudflare" ? "waf" : "cloud";
}

const urlHost = (s: string) => {
  try {
    return new URL(s).hostname;
  } catch {
    return s;
  }
};

export function buildView(m: SurfaceModel): SurfaceView {
  const ipIndex = new Map(m.ips.map((i) => [i.ip, i]));
  const providerByCname = new Map<string, string>();
  for (const p of m.providers)
    for (const host of p.cnames) {
      const rule = CNAME_RULES.find(([re]) => re.test(p.name));
      if (rule && !providerByCname.has(host)) providerByCname.set(host, rule[1]);
    }

  // Which findings touch which host / url.
  const findingsByHost = new Map<string, Finding[]>();
  for (const f of m.findings) {
    const touched = new Set<string>();
    for (const a of f.assets) {
      const ip = ipIndex.get(a);
      if (ip) ip.hosts.forEach((h) => touched.add(h));
      else touched.add(urlHost(a));
    }
    // Evidence lines usually start with the host name.
    for (const e of f.evidence) {
      const first = e.split(/[\s:]/)[0];
      if (first.includes(".")) touched.add(urlHost(first));
    }
    for (const h of touched) findingsByHost.set(h, [...(findingsByHost.get(h) ?? []), f]);
  }

  const urlsByHost = new Map<string, UrlAsset[]>();
  for (const u of m.urls) urlsByHost.set(u.host, [...(urlsByHost.get(u.host) ?? []), u]);

  const root = m.meta.target;
  const groupHosts = new Map<string, string[]>();
  const groupKind = new Map<string, string | undefined>();

  const hosts: HostView[] = m.hosts.map((h) => {
    const hostFindings = findingsByHost.get(h.name) ?? [];
    const severity = hostFindings.reduce<Severity | null>((s, f) => worst(s, f.severity), null);

    // Group: CNAME evidence first, then the most common provider of its IPs.
    let group: string | null = null;
    if (h.resolved) {
      group = providerByCname.get(h.name) ?? null;
      if (!group) {
        const counts = new Map<string, number>();
        for (const ip of h.ips) {
          const p = ipIndex.get(ip)?.provider;
          if (p) counts.set(p, (counts.get(p) ?? 0) + 1);
        }
        group = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "other";
        const ipKind = h.ips.map((ip) => ipIndex.get(ip)).find((i) => i?.provider === group)?.kind;
        if (!groupKind.has(group)) groupKind.set(group, ipKind);
      }
      groupHosts.set(group, [...(groupHosts.get(group) ?? []), h.name]);
    }

    const urls: UrlView[] = (urlsByHost.get(h.name) ?? [])
      .map((u) => {
        const uf = m.findings.filter((f) => f.assets.includes(u.url) || f.evidence.some((e) => e.startsWith(u.url)));
        return {
          url: u.url,
          host: u.host,
          status: u.status,
          title: u.title,
          screenshot: u.screenshot,
          isLogin: u.isLogin,
          tech: u.tech,
          server: u.headers["server"],
          headers: SECURITY_HEADERS.map(([key, label]) => ({ label, present: key in u.headers })),
          cookies: u.cookies.map((c) => ({ name: c.name, secure: c.secure, httpOnly: c.httpOnly })),
          tls: u.tls && {
            issuer: u.tls.issuer,
            subject: u.tls.subject,
            validTo: u.tls.validTo,
            protocol: u.tls.protocol,
          },
          severity: uf.reduce<Severity | null>((s, f) => worst(s, f.severity), null) ?? severity,
        };
      })
      .sort((a, b) => Number(!!b.screenshot) - Number(!!a.screenshot) || a.url.localeCompare(b.url));

    const stats = h.vt?.stats;
    return {
      name: h.name,
      short: h.name === root ? root : h.name.endsWith("." + root) ? h.name.slice(0, -root.length - 1) : h.name,
      group,
      live: h.live,
      resolved: h.resolved,
      inScope: h.inScope,
      isRoot: h.isRoot,
      ips: h.ips.map((ip) => {
        const i = ipIndex.get(ip);
        return { ip, provider: i?.provider, kind: i?.kind, ptr: i?.ptr, private: i?.private ?? false };
      }),
      cnames: h.cnames,
      certNames: h.certNames,
      tags: h.tags,
      discoveredBy: h.discoveredBy,
      urls,
      severity,
      findingIds: hostFindings.map((f) => f.id),
      tech: [...new Set(urls.flatMap((u) => u.tech))],
      vt: stats && {
        malicious: stats.malicious ?? 0,
        suspicious: stats.suspicious ?? 0,
        harmless: stats.harmless ?? 0,
        categories: h.vt?.categories ?? [],
      },
    };
  });

  const groups: GroupView[] = [...groupHosts.entries()]
    .map(([id, members]) => ({
      id,
      label:
        id === "saas" ? "Third-party SaaS" : id === "other" ? "Other / self-hosted" : (PROVIDER_LABEL[id] ?? id),
      kind: kindOf(id, groupKind.get(id)),
      hosts: members.filter((n) => n !== root),
    }))
    .filter((g) => g.hosts.length)
    .sort((a, b) => b.hosts.length - a.hosts.length);

  const techMap = new Map<string, TechView>();
  for (const h of hosts)
    for (const t of h.tech) {
      const [name, version] = t.split(":");
      const entry = techMap.get(name) ?? { name, versions: [], hosts: [] };
      if (version && !entry.versions.includes(version)) entry.versions.push(version);
      if (!entry.hosts.includes(h.name)) entry.hosts.push(h.name);
      techMap.set(name, entry);
    }

  const findings = [...m.findings].sort((a, b) => RANK[a.severity] - RANK[b.severity]);

  return {
    target: root,
    scannedAt: m.meta.scannedAt,
    generatedAt: m.meta.generatedAt,
    stats: m.stats,
    hosts,
    groups,
    findings,
    tech: [...techMap.values()].sort((a, b) => b.hosts.length - a.hosts.length),
    ipRanges: m.ipRanges,
    plugins: m.meta.plugins.map((p) => ({ label: p.label, records: p.records })),
    totalIps: m.ips.length,
  };
}

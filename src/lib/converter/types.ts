// Normalised attack-surface model. Every tool plug-in writes into this shape,
// and the UI only ever reads this shape, so new tools never touch the UI.

export type Severity = "critical" | "high" | "medium" | "low" | "info";

export interface SourceRef {
  plugin: string; // plug-in id, e.g. "subfinder"
  file: string; // path relative to the scan folder
}

export interface VtInfo {
  reputation?: number;
  stats?: Record<string, number>;
  categories?: string[];
  firstSeen?: string;
  certNotBefore?: string;
  certNotAfter?: string;
}

export interface HostAsset {
  name: string;
  inScope: boolean;
  isRoot: boolean;
  discoveredBy: string[]; // plug-in ids
  resolved: boolean;
  ips: string[];
  cnames: string[];
  certNames: string[]; // names seen on the TLS cert served for this host
  urls: string[];
  live: boolean;
  vt?: VtInfo;
  tags: string[]; // e.g. "dev", "login", "origin-candidate"
}

export interface IpAsset {
  ip: string;
  private: boolean;
  provider?: string; // aws, azure, google, cloudflare...
  kind?: string; // cloud, cdn, waf
  ptr?: string;
  hosts: string[];
  originCandidate: boolean;
  discoveredBy: string[];
}

export interface CookieInfo {
  name: string;
  domain: string;
  httpOnly: boolean;
  secure: boolean;
}

export interface TlsInfo {
  subject?: string;
  issuer?: string;
  validFrom?: string;
  validTo?: string;
  protocol?: string;
  cipher?: string;
  sans: string[];
}

export interface UrlAsset {
  url: string; // normalised: scheme://host[:port]/path
  host: string;
  scheme: string;
  port: number;
  path: string;
  finalUrl?: string;
  status?: number;
  title?: string;
  ip?: string;
  screenshot?: string; // file name inside the scan's screenshots folder
  tech: string[];
  headers: Record<string, string>;
  cookies: CookieInfo[];
  tls?: TlsInfo;
  consoleErrors: number;
  requests: number;
  isLogin: boolean;
  discoveredBy: string[];
}

export interface Finding {
  id: string;
  severity: Severity;
  title: string;
  summary: string; // plain language, written for the client
  recommendation: string;
  assets: string[]; // host names / urls / ips involved
  evidence: string[];
}

export interface PluginRun {
  plugin: string;
  label: string;
  files: string[];
  records: number;
}

export interface SurfaceModel {
  schemaVersion: 1;
  meta: {
    target: string;
    generatedAt: string;
    scannedAt: string;
    sourceDir: string;
    plugins: PluginRun[];
    skippedFiles: { file: string; reason: string }[];
    warnings: string[];
  };
  hosts: HostAsset[];
  ips: IpAsset[];
  urls: UrlAsset[];
  providers: { name: string; hosts: number; cnames: string[] }[];
  ipRanges: { cidr: string; addresses: number }[];
  findings: Finding[];
  stats: {
    subdomainsFound: number;
    subdomainsResolved: number;
    liveHosts: number;
    liveUrls: number;
    uniqueIps: number;
    screenshots: number;
    technologies: number;
    loginPages: number;
    findingsBySeverity: Record<Severity, number>;
  };
}

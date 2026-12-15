import type { CookieInfo, TlsInfo } from "../converter/types";

/** One address that answered. */
export interface PageResult {
  url: string;
  finalUrl: string;
  status: number;
  title?: string;
  headers: Record<string, string>;
  cookies: CookieInfo[];
  tls?: TlsInfo;
  tech: string[];
  isLogin: boolean;
  screenshot?: string;
  consoleErrors: number;
  requests: number;
}

/** Everything the web check learned about one host. Stored as JSON until the check ends. */
export interface HostResult {
  host: string;
  ip?: string;
  ptr?: string;
  /** Name on the certificate: the entry that covers the host, or the wrong name it shows. */
  certName?: string;
  pages: PageResult[];
  /** Why there is nothing to show, in plain words. */
  note?: string;
}

export interface CheckProgress {
  id: string;
  status: "running" | "finishing" | "done" | "stopped";
  startedAt: string;
  total: number;
  finished: number;
  live: number;
  screenshots: number;
  recent: { host: string; live: boolean; note?: string }[];
}

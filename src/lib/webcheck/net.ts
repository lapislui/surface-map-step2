import { resolve4, reverse } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import type { TLSSocket } from "node:tls";
import { checkServerIdentity, type PeerCertificate } from "node:tls";
import { isIp, isPrivateIp } from "../converter/util";
import type { TlsInfo } from "../converter/types";

// Scan data decides which hosts are contacted, so a bad or hostile entry must never turn
// this into a way to reach the server's own network: every address is checked first, and
// the connection is pinned to the address that was checked.

const TIMEOUT = 12_000;
const MAX_BODY = 512 * 1024;
export const USER_AGENT = "Mozilla/5.0 (compatible; SurfaceMap/1.0; authorised site check)";

export interface NetOptions {
  /** Replaced in tests to reach local fixtures. */
  resolve?: (host: string) => Promise<string[]>;
  allowPrivate?: boolean;
  ports?: { http: number; https: number };
}

/** Public IPv4 only: no private, loopback, link-local, carrier, test or multicast ranges. */
export function isPublicIp(ip: string) {
  if (!isIp(ip) || isPrivateIp(ip)) return false;
  const [a, b, c] = ip.split(".").map(Number);
  if (a === 0 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  return !((a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113));
}

export async function resolvePublic(host: string, o: NetOptions = {}): Promise<{ ip?: string; note?: string }> {
  // Lets `npm run dev` try the check on a site on this machine; never in a deployed build.
  if (process.env.NODE_ENV === "development" && host.endsWith(".localhost")) return { ip: "127.0.0.1" };
  const ips = isIp(host) ? [host] : await (o.resolve ?? resolve4)(host).catch(() => [] as string[]);
  if (!ips.length) return { note: "Name no longer points at a server" };
  const ip = ips.find((x) => o.allowPrivate || isPublicIp(x));
  return ip ? { ip } : { note: "Points at a private address, not checked" };
}

export const ptrOf = (ip: string) =>
  reverse(ip)
    .then((n) => n[0]?.toLowerCase())
    .catch(() => undefined);

export interface Reply {
  status: number;
  headers: Record<string, string>;
  setCookies: string[];
  body: string;
  tls?: TlsInfo;
  certName?: string;
}

/** One GET to an already checked address. Bad certificates are recorded, not refused. */
export function get(url: URL, ip: string): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const secure = url.protocol === "https:";
    const req = (secure ? https : http).request(url, {
      headers: { "user-agent": USER_AGENT, accept: "text/html,*/*;q=0.8", "accept-encoding": "identity" },
      agent: false,
      lookup: (_h, opts, cb) => (opts.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4)),
      // Old servers are exactly what this should find, so accept outdated encryption too.
      ...(secure ? { rejectUnauthorized: false, minVersion: "TLSv1" as const, ciphers: "DEFAULT:@SECLEVEL=0" } : {}),
    });
    const timer = setTimeout(() => req.destroy(new Error("timeout")), TIMEOUT);
    req.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    req.on("response", (res) => {
      const seen = secure ? certificate(res.socket as TLSSocket, url.hostname) : undefined;
      const chunks: Buffer[] = [];
      let size = 0;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        resolve({
          status: res.statusCode ?? 0,
          headers: Object.fromEntries(Object.entries(res.headers).filter(([k]) => k !== "set-cookie").map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : (v ?? "")])),
          setCookies: res.headers["set-cookie"] ?? [],
          body: Buffer.concat(chunks).toString("utf8"),
          ...seen,
        });
        req.destroy();
      };
      res.on("data", (c: Buffer) => {
        chunks.push(c);
        size += c.length;
        if (size >= MAX_BODY) finish();
      });
      res.on("end", finish);
      res.on("error", finish); // keep what arrived before the connection dropped
      res.on("close", finish);
    });
    req.end();
  });
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const iso = (s: string) => {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
};

function certificate(socket: TLSSocket, host: string): { tls?: TlsInfo; certName?: string } {
  const cert: PeerCertificate = socket.getPeerCertificate();
  if (!cert?.subject) return {};
  const sans = (cert.subjectaltname ?? "")
    .split(/,\s*/)
    .map((s) => s.replace(/^(DNS|IP Address):/, "").toLowerCase())
    .filter(Boolean);
  const cn = first(cert.subject.CN)?.toLowerCase();
  const covers = !checkServerIdentity(host, cert);
  const match = sans.find((s) => s === host) ?? sans.find((s) => s.startsWith("*.") && host.endsWith(s.slice(1)));
  return {
    certName: covers ? (match ?? cn) : (cn ?? sans[0]),
    tls: {
      subject: cn,
      issuer: first(cert.issuer?.CN) ?? first(cert.issuer?.O),
      validFrom: iso(cert.valid_from),
      validTo: iso(cert.valid_to),
      protocol: socket.getProtocol()?.replace("TLSv1", "TLS 1").replace(/^TLS 1$/, "TLS 1.0"),
      cipher: socket.getCipher()?.name,
      sans,
    },
  };
}

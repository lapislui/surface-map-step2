const ANSI = /\x1b\[[0-9;]*m/g;

export const stripAnsi = (s: string) => s.replace(ANSI, "");

/** Non-empty, trimmed, ANSI-free lines; skips # comments. */
export function lines(text: string): string[] {
  return stripAnsi(text)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
}

const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
export const isIp = (s: string) => IPV4.test(s);

export function isPrivateIp(ip: string): boolean {
  if (!isIp(ip)) return false;
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

const HOST = /^(\*\.)?([a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/i;
export const isHostname = (s: string) => HOST.test(s) && !isIp(s);

export const normHost = (s: string) => s.trim().toLowerCase().replace(/\.$/, "");

export const isUrl = (s: string) => /^https?:\/\//i.test(s);

export function parseUrl(raw: string) {
  try {
    const u = new URL(raw.trim());
    const scheme = u.protocol.replace(":", "");
    const port = u.port ? Number(u.port) : scheme === "https" ? 443 : 80;
    const path = u.pathname || "/";
    const host = normHost(u.hostname);
    const defaultPort = (scheme === "https" && port === 443) || (scheme === "http" && port === 80);
    const url = `${scheme}://${host}${defaultPort ? "" : `:${port}`}${path === "/" ? "" : path}`;
    return { url, host, scheme, port, path };
  } catch {
    return null;
  }
}

/** Pulls an IPv4 address out of provider PTR names, e.g.
 *  server-108-158-46-42.bom78.r.cloudfront.net, ec2-3-6-153-194.ap-south-1...,
 *  157.248.111.34.bc.googleusercontent.com (reversed), static.111.60.201.195.clients.your-server.de (reversed) */
export function ipFromPtr(ptr: string): string | undefined {
  // Octets must start a label part: "ec2-13-232-181-30" is 13.232.181.30, not 2.13.232.181.
  const dashed = ptr.match(/(?:^|[^a-z\d])(\d{1,3})-(\d{1,3})-(\d{1,3})-(\d{1,3})(?:[^\d]|$)/i);
  if (dashed) {
    const ip = dashed.slice(1, 5).join(".");
    if (isIp(ip)) return ip;
  }
  const dotted = ptr.match(/(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(bc\.googleusercontent\.com|clients\.your-server\.de)/);
  if (dotted) {
    const ip = dotted.slice(1, 5).reverse().join(".");
    if (isIp(ip)) return ip;
  }
  return undefined;
}

/** Infers the scan target: the host that most other hosts are subdomains of. */
export function inferRoot(hosts: string[]): string {
  const set = [...new Set(hosts)];
  let best = "";
  let bestCount = 0;
  for (const h of set) {
    if (h.split(".").length < 2) continue;
    const c = set.filter((o) => o === h || o.endsWith("." + h)).length;
    if (c > bestCount || (c === bestCount && h.length < best.length)) {
      best = h;
      bestCount = c;
    }
  }
  return best;
}

export const uniqPush = <T>(arr: T[], ...items: T[]) => {
  for (const i of items) if (i !== undefined && i !== null && !arr.includes(i)) arr.push(i);
};

/** Parses tool timestamps like "2026-11-07 12:31:38.253810643+05:30" (Go format). */
export function parseDate(s?: string | null): Date | undefined {
  if (!s) return undefined;
  const iso = s.trim().replace(" ", "T").replace(/(\.\d{3})\d+/, "$1").replace(/ ?(UTC|GMT)$/, "Z");
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

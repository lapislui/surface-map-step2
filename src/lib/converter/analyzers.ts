import { parseDate } from "./util";
import type { Finding, HostAsset, IpAsset, UrlAsset } from "./types";

interface Input {
  target: string;
  now: Date;
  hosts: HostAsset[];
  ips: IpAsset[];
  urls: UrlAsset[];
}

/** Rule-based findings written in plain language for a non-technical client.
 *  Each rule is a small function, so adding one is one more entry in RULES. */
type Rule = (i: Input) => Finding[];

const scoped = (i: Input) => i.hosts.filter((h) => h.inScope);
const liveUrls = (i: Input) => i.urls.filter((u) => u.status && u.status < 500 && i.hosts.find((h) => h.name === u.host)?.inScope);

const privateIpLeak: Rule = (i) => {
  const leaks: string[] = [];
  const assets: string[] = [];
  for (const h of scoped(i)) {
    for (const n of h.certNames) {
      if (i.ips.find((x) => x.ip === n && x.private)) {
        leaks.push(`${h.name} serves a TLS certificate issued for ${n}`);
        assets.push(h.name, n);
      }
    }
  }
  if (!leaks.length) return [];
  return [
    {
      id: "private-ip-in-cert",
      severity: "medium",
      title: "Internal network address exposed",
      summary:
        "A public website hands out a security certificate that names a private, internal IP address. This tells an attacker how your internal network is laid out and suggests an internal device is reachable from the internet.",
      recommendation: "Replace the certificate with one issued for the public hostname, and check whether this device should be internet-facing at all.",
      assets: [...new Set(assets)],
      evidence: leaks,
    },
  ];
};

const certMismatch: Rule = (i) => {
  const ev: string[] = [];
  const assets: string[] = [];
  for (const h of scoped(i)) {
    const wrong = h.certNames.filter((n) => {
      if (n === h.name) return false;
      if (n.startsWith("*.") && h.name.endsWith(n.slice(1))) return false;
      if (n === i.target && h.name.endsWith("." + i.target)) return false; // wildcard SAN usually present
      return !i.ips.find((x) => x.ip === n);
    });
    if (wrong.length) {
      ev.push(`${h.name} presents a certificate for ${wrong.join(", ")}`);
      assets.push(h.name);
    }
  }
  if (!ev.length) return [];
  return [
    {
      id: "cert-name-mismatch",
      severity: "medium",
      title: "Websites using the wrong security certificate",
      summary:
        "These sites show a certificate that belongs to a different name. Visitors get browser warnings, and it often means a forgotten test server or a third-party device sits behind your domain.",
      recommendation: "Issue a correct certificate for each hostname, or take the site offline if it is not meant to be public.",
      assets,
      evidence: ev,
    },
  ];
};

const NONPROD = /(^|[.-])(dev|test|testing|stage|staging|uat|qa|beta|demo|sandbox|old|bak|backup|tmp)\d*([.-]|$)/;
const nonProd: Rule = (i) => {
  const hits = scoped(i).filter((h) => (h.resolved || h.live) && NONPROD.test(h.name.replace("." + i.target, "")));
  if (!hits.length) return [];
  return [
    {
      id: "non-production-exposed",
      severity: "medium",
      title: "Test and development sites are public",
      summary:
        "Development, beta and demo sites are reachable from the internet. They are usually patched less often and protected less carefully than the main site, which makes them an easy way in.",
      recommendation: "Put non-production sites behind a VPN or IP allow-list, or shut down the ones nobody uses.",
      assets: hits.map((h) => h.name),
      evidence: hits.map((h) => `${h.name}${h.live ? " (responding)" : " (resolves in DNS)"}`),
    },
  ];
};

const loginPages: Rule = (i) => {
  const hits = i.urls.filter((u) => u.isLogin);
  if (!hits.length) return [];
  return [
    {
      id: "login-pages",
      severity: "low",
      title: "Login pages reachable from the internet",
      summary: "Anyone on the internet can reach these sign-in pages and try passwords against them.",
      recommendation: "Turn on multi-factor authentication, rate-limit login attempts, and restrict admin logins to trusted networks.",
      assets: hits.map((u) => u.url),
      evidence: hits.map((u) => u.url),
    },
  ];
};

const HEADERS: [string, string][] = [
  ["strict-transport-security", "HSTS (forces HTTPS)"],
  ["content-security-policy", "Content-Security-Policy (blocks injected scripts)"],
  ["x-frame-options", "X-Frame-Options (stops clickjacking)"],
  ["x-content-type-options", "X-Content-Type-Options"],
];
const missingHeaders: Rule = (i) => {
  const pages = liveUrls(i).filter((u) => u.status === 200 && u.scheme === "https" && Object.keys(u.headers).length);
  const ev: string[] = [];
  const assets = new Set<string>();
  for (const [h, label] of HEADERS) {
    const miss = pages.filter((u) => !(h in u.headers));
    if (miss.length) {
      ev.push(`${label} missing on ${miss.length} of ${pages.length} pages`);
      miss.forEach((u) => assets.add(u.url));
    }
  }
  if (!ev.length) return [];
  return [
    {
      id: "missing-security-headers",
      severity: "low",
      title: "Browser security settings not switched on",
      summary:
        "Some sites don't send the standard security headers that tell browsers to block common attacks like clickjacking and injected scripts.",
      recommendation: "Add the missing headers in the web server or CDN configuration. It is usually a one-line change per header.",
      assets: [...assets],
      evidence: ev,
    },
  ];
};

// Only cookies that look like sessions/auth matter; analytics cookies are noise.
const SESSION_COOKIE = /sess|^sid$|auth|jwt|login|token|cakephp|laravel|aspxauth|jsessionid|phpsessid/i;
const insecureCookies: Rule = (i) => {
  const ev: string[] = [];
  const assets: string[] = [];
  for (const u of liveUrls(i).filter((x) => x.scheme === "https")) {
    const bad = new Map<string, string>();
    for (const c of u.cookies) {
      if (!SESSION_COOKIE.test(c.name)) continue;
      const csrf = /xsrf|csrf/i.test(c.name); // meant to be readable by scripts
      const issues = [!c.secure && "no Secure", !c.httpOnly && !csrf && "no HttpOnly"].filter(Boolean);
      if (issues.length) bad.set(c.name, `${c.name} (${issues.join(", ")})`);
    }
    if (bad.size) {
      ev.push(`${u.url}: ${[...bad.values()].join(", ")}`);
      assets.push(u.url);
    }
  }
  if (!ev.length) return [];
  return [
    {
      id: "insecure-cookies",
      severity: "low",
      title: "Cookies without protection flags",
      summary:
        "Some cookies can be read by page scripts or sent over plain HTTP. If one of them is a session cookie, it is easier to steal a logged-in user's session.",
      recommendation: "Set the Secure and HttpOnly flags on session and authentication cookies.",
      assets,
      evidence: ev,
    },
  ];
};

// Server-side software and libraries where a visible version maps to known CVEs.
const VERSIONED = /^(microsoft-iis|iis|apache|nginx|php|microsoft asp\.net|asp\.net|jquery|openssl|apache tomcat|tomcat|wordpress|drupal|joomla|express|openresty|lighttpd|jetty)[:/ ]\d/i;
const versionDisclosure: Rule = (i) => {
  const ev = new Map<string, Set<string>>();
  for (const u of liveUrls(i)) {
    const items = [...u.tech, u.headers["server"], u.headers["x-powered-by"], u.headers["x-aspnet-version"] && `ASP.NET ${u.headers["x-aspnet-version"]}`];
    for (const t of items) {
      if (!t || !VERSIONED.test(t)) continue;
      if (!ev.has(t)) ev.set(t, new Set());
      ev.get(t)!.add(u.host);
    }
  }
  if (!ev.size) return [];
  return [
    {
      id: "version-disclosure",
      severity: "low",
      title: "Software versions are visible",
      summary: "Your servers announce exactly which software and version they run, which lets attackers look up known weaknesses straight away.",
      recommendation: "Hide version numbers in server banners and headers, and keep the software itself up to date.",
      assets: [...new Set([...ev.values()].flatMap((s) => [...s]))],
      evidence: [...ev].map(([t, hs]) => `${t} on ${[...hs].join(", ")}`),
    },
  ];
};

// IIS 8.5 ships only with Windows Server 2012 R2, whose extended support ended on 10 Oct 2023.
const endOfLife: Rule = (i) => {
  const hosts = new Set(liveUrls(i).filter((u) => u.tech.some((t) => /^IIS:(8\.5|8\.0|7\.\d|6\.\d)$/.test(t))).map((u) => u.host));
  if (!hosts.size) return [];
  return [
    {
      id: "end-of-life-server",
      severity: "high",
      title: "Servers running unsupported Windows",
      summary:
        "These sites run on IIS 8.5 or older, which means Windows Server 2012 R2 or older. Microsoft stopped releasing security fixes for it in October 2023, so new vulnerabilities will never be patched.",
      recommendation: "Migrate these sites to a supported Windows Server version, or buy Extended Security Updates as a stop-gap.",
      assets: [...hosts],
      evidence: [...hosts].map((h) => `${h}: IIS 8.5 / Windows Server detected`),
    },
  ];
};

const certExpiry: Rule = (i) => {
  const soonest = new Map<string, number>();
  for (const u of liveUrls(i)) {
    if (!u.tls?.validTo) continue;
    const validTo = parseDate(u.tls.validTo);
    if (!validTo) continue;
    const days = Math.floor((validTo.getTime() - i.now.getTime()) / 86_400_000);
    if (days > 30) continue;
    soonest.set(u.host, Math.min(days, soonest.get(u.host) ?? Infinity));
  }
  const ev = [...soonest].sort((a, b) => a[1] - b[1]).map(([h, d]) => `${h}: certificate ${d < 0 ? `expired ${-d} days before the scan` : `expires ${d} days after the scan`}`);
  const assets = [...soonest.keys()];
  if (!ev.length) return [];
  return [
    {
      id: "cert-expiry",
      severity: ev.some((e) => e.includes("expired")) ? "medium" : "low",
      title: "Certificates expired or expiring soon",
      summary: "When a certificate expires, visitors see a full-page security warning and many will leave.",
      recommendation: "Renew these certificates and turn on automatic renewal.",
      assets,
      evidence: ev,
    },
  ];
};

const plainHttp: Rule = (i) => {
  const hits = liveUrls(i).filter((u) => u.scheme === "http" && u.status === 200 && (!u.finalUrl || u.finalUrl.startsWith("http://")));
  if (!hits.length) return [];
  return [
    {
      id: "no-https-redirect",
      severity: "medium",
      title: "Pages served without encryption",
      summary: "These pages load over plain HTTP and don't switch to HTTPS, so anything typed on them can be read on the network.",
      recommendation: "Redirect all HTTP traffic to HTTPS and enable HSTS.",
      assets: [...new Set(hits.map((u) => u.host))],
      evidence: hits.map((u) => `${u.url} returned 200 over HTTP`),
    },
  ];
};

const originExposed: Rule = (i) => {
  const hits = i.ips.filter((x) => x.originCandidate);
  if (!hits.length) return [];
  return [
    {
      id: "origin-exposed",
      severity: "info",
      title: "Servers reachable directly, not through a CDN",
      summary: "These IP addresses look like origin servers. If a site is meant to sit behind a CDN or firewall, a direct address lets attackers go around it.",
      recommendation: "Confirm these servers should be public. If they sit behind a CDN, only allow traffic from the CDN's IP ranges.",
      assets: hits.map((x) => x.ip),
      evidence: hits.map((x) => `${x.ip}${x.ptr ? ` (${x.ptr})` : ""}${x.hosts.length ? ` serves ${x.hosts.join(", ")}` : ""}`),
    },
  ];
};

const RULES: Rule[] = [endOfLife, privateIpLeak, certMismatch, nonProd, plainHttp, certExpiry, loginPages, missingHeaders, insecureCookies, versionDisclosure, originExposed];

const ORDER = { critical: 0, high: 1, medium: 2, low: 3, info: 4 } as const;

export function analyze(input: Input): Finding[] {
  return RULES.flatMap((r) => r(input)).sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
}

import { LOGIN_HINT, STATIC_ASSET } from "../converter/plugins/web";
import { parseUrl } from "../converter/util";
import { USER_AGENT, get, ptrOf, resolvePublic, type NetOptions, type Reply } from "./net";
import { takeScreenshot, type Browser } from "./screenshot";
import { detectTech, mergeTech } from "./tech";
import type { HostResult, PageResult } from "./types";

// Visits one host the way a careful visitor would: the home page over HTTP and HTTPS, plus
// up to three sign-in links found on it. No guessing of paths or passwords, and redirects
// are only followed while they stay on the same host.

const MAX_REDIRECTS = 5;
const MAX_LOGIN_LINKS = 3;
const PASSWORD_FIELD = /<input[^>]+type\s*=\s*["']?password/i;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'", "#039": "'" };
const titleOf = (html: string) =>
  html
    .match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
    .replace(/&(#?\w+);/g, (m, e: string) => ENTITIES[e.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200) || undefined;

interface Visit {
  page: PageResult;
  html: string;
  certName?: string;
}

async function visit(start: URL, ip: string): Promise<Visit | null> {
  let url = start;
  let reply: Reply | undefined;
  let secured: Reply | undefined; // the reply that carried a certificate
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const next: Reply | null = await get(url, ip).catch(() => null);
    if (!next) {
      if (!reply) return null;
      break; // the redirect leads to something that does not answer: keep the redirect itself
    }
    reply = next;
    if (next.tls) secured ??= next;
    const to = next.headers["location"];
    if (next.status < 300 || next.status >= 400 || !to) break;
    const target = URL.canParse(to, url) ? new URL(to, url) : null;
    if (!target || !/^https?:$/.test(target.protocol)) break;
    url = target;
    if (target.hostname !== start.hostname) break; // recorded as the destination, not visited
  }
  if (!reply) return null;
  const onHost = url.hostname === start.hostname;
  const cookies = reply.setCookies.map((c) => {
    const [pair, ...attrs] = c.split(";").map((s) => s.trim());
    const attr = (n: string) => attrs.find((a) => a.toLowerCase().split("=")[0] === n);
    return { name: pair.split("=")[0], domain: attr("domain")?.split("=")[1] ?? start.hostname, httpOnly: !!attr("httponly"), secure: !!attr("secure") };
  });
  return {
    html: reply.body,
    certName: secured?.certName,
    page: {
      url: start.href,
      finalUrl: url.href,
      status: reply.status,
      title: onHost ? titleOf(reply.body) : undefined,
      headers: reply.headers,
      cookies,
      // A certificate seen after an http -> https redirect belongs to the https entry.
      tls: start.protocol === "https:" ? secured?.tls : undefined,
      tech: detectTech(reply.headers, reply.body, cookies.map((c) => c.name)),
      isLogin: reply.status === 200 && PASSWORD_FIELD.test(reply.body),
      consoleErrors: 0,
      requests: 0,
    },
  };
}

function loginLinks(html: string, base: URL): URL[] {
  const out = new Map<string, URL>();
  for (const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"'#]+)/gi)) {
    if (!URL.canParse(m[1], base)) continue;
    const u = new URL(m[1].replace(/&amp;/g, "&"), base);
    // "sign out" style links change something on the site: never follow those.
    if (u.hostname !== base.hostname || !/^https?:$/.test(u.protocol) || /log-?out|sign-?out/i.test(u.href)) continue;
    if (!LOGIN_HINT.test(u.pathname) || STATIC_ASSET.test(u.pathname) || u.pathname === base.pathname) continue;
    u.search = u.hash = "";
    out.set(u.href, u);
  }
  return [...out.values()].slice(0, MAX_LOGIN_LINKS);
}

export interface ProbeDeps extends NetOptions {
  browser?: Browser;
  saveScreenshot?: (file: string, jpeg: Buffer) => Promise<void>;
}

export async function probeHost(host: string, deps: ProbeDeps = {}): Promise<HostResult> {
  const { ip, note } = await resolvePublic(host, deps);
  if (!ip) return { host, pages: [], note };
  const ports = deps.ports ?? { http: 80, https: 443 };
  const [secure, plain, ptr] = await Promise.all([
    visit(new URL(`https://${host}:${ports.https}/`), ip),
    visit(new URL(`http://${host}:${ports.http}/`), ip),
    ptrOf(ip),
  ]);
  const result: HostResult = { host, ip, ptr, certName: secure?.certName, pages: [secure, plain].filter((v) => v !== null).map((v) => v.page) };
  if (!result.pages.length) return { ...result, note: "No website answered" };

  // Continue with the address a visitor ends up on.
  const main = secure && secure.page.status < 500 ? secure : (plain ?? secure)!;
  const at = new URL(main.page.finalUrl);
  if (at.hostname !== host) return result;

  for (const link of loginLinks(main.html, at)) {
    const v = await visit(link, ip);
    if (v?.page.isLogin) result.pages.push(v.page);
  }

  if (deps.browser) {
    const shot = await takeScreenshot(deps.browser, main.page.finalUrl, USER_AGENT, deps).catch((e: unknown) => {
      console.error(`Screenshot of ${host} failed:`, e instanceof Error ? e.message : e);
      return null;
    });
    if (shot) {
      const p = parseUrl(main.page.url)!;
      const file = `${p.scheme}---${p.host}-${p.port}.jpeg`;
      const saved = await deps.saveScreenshot?.(file, shot.jpeg).then(
        () => true,
        (e: unknown) => {
          console.error(`Saving screenshot of ${host} failed:`, e instanceof Error ? e.message : e);
          return false;
        },
      );
      if (saved) main.page.screenshot = file;
      main.page.title ??= shot.title || undefined;
      main.page.isLogin ||= shot.hasPassword;
      main.page.tech = mergeTech(main.page.tech, shot.tech);
      main.page.consoleErrors = shot.consoleErrors;
      main.page.requests = shot.requests;
    }
  }
  return result;
}

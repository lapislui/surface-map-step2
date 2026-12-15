import { nameIs, nameMatches, type ToolPlugin } from "../plugin";
import { isIp, isUrl, lines, normHost, uniqPush } from "../util";

/** tlsx output: "host:443 [cert-name]" */
export const tlsRaw: ToolPlugin = {
  id: "tlsx",
  label: "TLS certificate names (tlsx)",
  match: nameMatches(/^tls(x|_raw).*\.txt$/),
  async parse(f, ctx) {
    for (const l of lines(await ctx.readText(f))) {
      const m = l.match(/^([^\s:]+):(\d+)\s+\[([^\]]+)\]/);
      if (!m) continue;
      const h = ctx.store.host(m[1], "tlsx", { discovered: false });
      uniqPush(h.certNames, normHost(m[3]));
      if (isIp(m[3])) ctx.store.ip(m[3], "tlsx");
      ctx.store.records++;
    }
  },
};

/** httpx output: "https://x.example.com [200] [Title] [1.2.3.4]" (title optional) */
export const httpx: ToolPlugin = {
  id: "httpx",
  label: "Live web services (httpx)",
  match: nameMatches(/^(live_websites|httpx).*\.txt$/),
  async parse(f, ctx) {
    for (const l of lines(await ctx.readText(f))) {
      const [raw] = l.split(/\s+/);
      if (!isUrl(raw)) continue;
      const u = ctx.store.url(raw, "httpx");
      if (!u) continue;
      const groups = [...l.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1].trim());
      const code = groups.find((g) => /^\d{3}$/.test(g));
      const ip = [...groups].reverse().find(isIp);
      const title = groups.find((g) => g !== code && g !== ip && !/^\d{3} [A-Z]/.test(g));
      if (code) u.status = Number(code);
      if (title && !u.title) u.title = title;
      if (ip) {
        u.ip = ip;
        ctx.store.link(u.host, ip, "httpx");
      }
      ctx.store.host(u.host, "httpx", { discovered: false }).live = true;
    }
  },
};

/** Plain lists of responding URLs: httprobe_live.txt, live_urls.txt */
export const liveUrlList: ToolPlugin = {
  id: "httprobe",
  label: "Responding URLs (httprobe)",
  match: nameIs("httprobe_live.txt", "live_urls.txt"),
  async parse(f, ctx) {
    const source = f.name.startsWith("httprobe") ? "httprobe" : "live-urls";
    for (const l of lines(await ctx.readText(f))) {
      if (!isUrl(l)) continue;
      const u = ctx.store.url(l, source);
      if (u) ctx.store.host(u.host, source, { discovered: false }).live = true;
    }
  },
};

export const STATIC_ASSET = /\.(png|jpe?g|gif|svg|ico|css|js|woff2?|ttf|webp|pdf)(\?|$)/i;
export const LOGIN_HINT = /(^|[/_.-])(log[-_]?in|sign[-_]?in|auth|sso|admin|account|wp-login)([/_.-]|$)/i;

/** Login page discovery: login_endpoints.txt */
export const loginEndpoints: ToolPlugin = {
  id: "login-discovery",
  label: "Login page discovery",
  match: nameMatches(/^login.*\.txt$/),
  async parse(f, ctx) {
    for (const l of lines(await ctx.readText(f))) {
      if (!isUrl(l)) continue;
      if (STATIC_ASSET.test(l)) {
        ctx.store.warnings.push(`login-discovery: ignored static asset ${l}`);
        continue;
      }
      if (!LOGIN_HINT.test(new URL(l).pathname)) {
        ctx.store.warnings.push(`login-discovery: ignored non-login page ${l}`);
        continue;
      }
      const u = ctx.store.url(l, "login-discovery");
      if (!u) continue;
      u.isLogin = true;
      uniqPush(ctx.store.host(u.host, "login-discovery", { discovered: false }).tags, "login");
    }
  },
};

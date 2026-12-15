import { existsSync } from "node:fs";
import type { Browser, BrowserContext } from "puppeteer-core";
import { resolvePublic, type NetOptions } from "./net";

export type { Browser };

const LOCAL_BROWSERS = [
  process.env.SURFACE_CHROME,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];

/** A headless browser: the bundled one on Vercel, the installed Chrome or Edge elsewhere. */
export async function openBrowser(): Promise<Browser | undefined> {
  const { default: puppeteer } = await import("puppeteer-core");
  const common = { acceptInsecureCerts: true, defaultViewport: { width: 1280, height: 800 } };
  if (process.env.VERCEL) {
    const { default: chromium } = await import("@sparticuz/chromium");
    return puppeteer.launch({ ...common, args: chromium.args, executablePath: await chromium.executablePath(), headless: "shell" });
  }
  const executablePath = LOCAL_BROWSERS.find((p) => p && existsSync(/*turbopackIgnore: true*/ p));
  return executablePath ? puppeteer.launch({ ...common, executablePath }) : undefined;
}

export interface Shot {
  jpeg: Buffer;
  title: string;
  hasPassword: boolean;
  tech: string[];
  consoleErrors: number;
  requests: number;
}

/** Runs inside the page. Plain text, because bundlers rewrite functions in ways a page cannot run. */
const READ_PAGE = `(() => {
  const w = window, tech = [];
  const add = (name, present, version) => { if (present) tech.push(typeof version === "string" ? name + ":" + version : name); };
  add("jQuery", w.jQuery?.fn, w.jQuery?.fn?.jquery);
  add("Vue.js", w.Vue, w.Vue?.version);
  add("Bootstrap", w.bootstrap, w.bootstrap?.Tooltip?.VERSION);
  add("AngularJS", w.angular, w.angular?.version?.full);
  add("Moment.js", w.moment, w.moment?.version);
  return { title: document.title, hasPassword: !!document.querySelector("input[type=password]"), tech };
})()`;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PAGE_LIMIT = 35_000;

export async function takeScreenshot(browser: Browser, url: string, userAgent: string, net: NetOptions): Promise<Shot> {
  const context = await browser.createBrowserContext({ downloadBehavior: { policy: "deny" } });
  let timer: NodeJS.Timeout | undefined;
  try {
    // Some pages never stop loading and would hold up the whole check.
    return await Promise.race([
      capture(context, url, userAgent, net),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("page took too long")), PAGE_LIMIT);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    void context.close().catch(() => undefined);
  }
}

async function capture(context: BrowserContext, url: string, userAgent: string, net: NetOptions): Promise<Shot> {
  const host = new URL(url).hostname;
  const page = await context.newPage();
  let consoleErrors = 0;
  let requests = 0;
  const allowed = new Map<string, Promise<boolean>>();
  const isAllowed = (h: string) => {
    if (!allowed.has(h)) allowed.set(h, resolvePublic(h, net).then((r) => !!r.ip));
    return allowed.get(h)!;
  };
  await page.setUserAgent({ userAgent });
  await page.setRequestInterception(true);
  page.on("dialog", (d) => void d.dismiss().catch(() => undefined));
  page.on("console", (m) => void (m.type() === "error" && consoleErrors++));
  page.on("request", (r) => {
    requests++;
    void (async () => {
      const u = new URL(r.url());
      const inline = u.protocol === "data:" || u.protocol === "blob:";
      // Nothing on a private network, and scripts may not move the page to another site.
      const leaves = r.isNavigationRequest() && r.frame() === page.mainFrame() && u.hostname !== host;
      // "No content" keeps the current page on screen; aborting would show a browser error.
      if (leaves) return r.respond({ status: 204 });
      const ok = inline || (/^https?:$/.test(u.protocol) && (await isAllowed(u.hostname)));
      await (ok ? r.continue() : r.abort());
    })().catch(() => undefined);
  });
  // A slow page still gets a picture of whatever has loaded by then.
  await page.goto(url, { waitUntil: "load", timeout: 20_000 }).catch((e: Error) => {
    if (e.name !== "TimeoutError") throw e;
  });
  await wait(1200);
  const info = (await page.evaluate(READ_PAGE).catch(() => ({ title: "", hasPassword: false, tech: [] }))) as Pick<Shot, "title" | "hasPassword" | "tech">;
  const jpeg = Buffer.from(await page.screenshot({ type: "jpeg", quality: 65 }));
  return { jpeg, ...info, consoleErrors, requests };
}

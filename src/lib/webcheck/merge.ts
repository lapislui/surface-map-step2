import { finalise } from "../converter/convert";
import { SurfaceStore } from "../converter/store";
import type { SurfaceModel } from "../converter/types";
import { isIp, uniqPush } from "../converter/util";
import type { HostResult } from "./types";

export const WEB_CHECK = "web-check";

/** Adds web check results to a target's scan and works out the findings again. */
export function mergeWebCheck(model: SurfaceModel, results: HostResult[], now: Date): SurfaceModel {
  const store = SurfaceStore.fromModel(model);
  const checked = new Set(results.map((r) => r.host));

  // A newer check replaces what an older one saw on the same hosts.
  for (const u of [...store.urls.values()]) {
    if (!checked.has(u.host) || u.discoveredBy.some((d) => d !== WEB_CHECK)) continue;
    store.urls.delete(u.url);
    const h = store.hosts.get(u.host);
    if (h) h.urls = h.urls.filter((x) => x !== u.url);
  }

  store.records = 0;
  for (const r of results) {
    const h = store.host(r.host, WEB_CHECK, { discovered: false });
    h.live = r.pages.length > 0;
    h.tags = h.tags.filter((t) => t !== "login");
    if (r.ip) {
      store.link(r.host, r.ip, WEB_CHECK);
      const ip = store.ips.get(r.ip);
      if (ip && r.ptr) ip.ptr ??= r.ptr;
    }
    if (r.certName) {
      h.certNames = [r.certName];
      if (isIp(r.certName)) store.ip(r.certName, WEB_CHECK);
    }
    for (const p of r.pages) {
      const u = store.url(p.url, WEB_CHECK);
      if (!u) continue;
      Object.assign(u, {
        finalUrl: p.finalUrl,
        status: p.status,
        title: p.title ?? u.title,
        ip: r.ip,
        screenshot: p.screenshot ?? u.screenshot,
        tech: p.tech.length ? p.tech : u.tech,
        headers: p.headers,
        cookies: p.cookies,
        tls: p.tls ?? u.tls,
        consoleErrors: p.consoleErrors,
        requests: p.requests,
        isLogin: u.isLogin || p.isLogin,
      });
      if (u.isLogin) uniqPush(h.tags, "login");
    }
  }

  store.scannedAt = now;
  return finalise(store, {
    target: model.meta.target,
    now,
    sourceDir: model.meta.sourceDir,
    plugins: [
      ...model.meta.plugins.filter((p) => p.plugin !== WEB_CHECK),
      { plugin: WEB_CHECK, label: "Web check (built in)", files: [], records: store.records },
    ],
    skippedFiles: model.meta.skippedFiles,
  });
}

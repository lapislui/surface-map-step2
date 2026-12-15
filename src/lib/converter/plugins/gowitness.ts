import { existsSync } from "node:fs";
import path from "node:path";
import type { ToolPlugin } from "../plugin";
import { parseDate, uniqPush } from "../util";

interface ResultRow {
  id: number;
  url: string;
  final_url: string | null;
  response_code: number | null;
  title: string | null;
  filename: string | null;
  failed: number;
}

/** gowitness v3 SQLite database: screenshots, tech, headers, cookies, TLS. */
export const gowitness: ToolPlugin = {
  id: "gowitness",
  label: "Screenshots & web fingerprint (gowitness)",
  match: (f) => [".sqlite3", ".sqlite", ".db"].includes(f.ext) && f.name.includes("gowitness"),
  async parse(f, ctx) {
    // node:sqlite ships with Node >= 22.13, so no native module to build on Windows.
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(f.abs, { readOnly: true });
    try {
      const all = <T>(sql: string, ...p: (string | number)[]) => db.prepare(sql).all(...p) as T[];
      const probed = all<{ t: string | null }>("SELECT max(probed_at) t FROM results")[0]?.t;
      ctx.store.scannedAt = parseDate(probed) ?? ctx.store.scannedAt;
      const shotDir = path.join(path.dirname(f.abs), "screenshots");

      for (const r of all<ResultRow>("SELECT id,url,final_url,response_code,title,filename,failed FROM results")) {
        const u = ctx.store.url(r.url, "gowitness");
        if (!u) continue;
        if (r.response_code) u.status ??= r.response_code;
        if (r.title) u.title = r.title;
        if (r.final_url) u.finalUrl = r.final_url;
        if (r.filename && !r.failed && existsSync(path.join(shotDir, r.filename))) u.screenshot = r.filename;
        ctx.store.host(u.host, "gowitness", { discovered: false }).live = true;

        for (const t of all<{ value: string }>("SELECT value FROM technologies WHERE result_id=?", r.id)) uniqPush(u.tech, t.value);
        for (const h of all<{ key: string; value: string }>("SELECT key,value FROM headers WHERE result_id=?", r.id)) {
          u.headers[h.key.toLowerCase()] = h.value;
        }
        for (const c of all<{ name: string; domain: string; http_only: number; secure: number }>(
          "SELECT name,domain,http_only,secure FROM cookies WHERE result_id=?",
          r.id,
        )) {
          u.cookies.push({ name: c.name, domain: c.domain, httpOnly: !!c.http_only, secure: !!c.secure });
        }
        const tls = all<{ id: number; subject_name: string; issuer: string; valid_from: string; valid_to: string; protocol: string; cipher: string }>(
          "SELECT id,subject_name,issuer,valid_from,valid_to,protocol,cipher FROM tls WHERE result_id=? LIMIT 1",
          r.id,
        )[0];
        if (tls) {
          u.tls = {
            subject: tls.subject_name,
            issuer: tls.issuer,
            validFrom: tls.valid_from,
            validTo: tls.valid_to,
            protocol: tls.protocol,
            cipher: tls.cipher,
            sans: all<{ value: string }>("SELECT value FROM tls_san_lists WHERE tls_id=?", tls.id).map((s) => s.value.toLowerCase()),
          };
        }
        u.consoleErrors = all<{ n: number }>("SELECT count(*) n FROM console_logs WHERE result_id=? AND type='console.error'", r.id)[0].n;
        const net = all<{ remote_ip: string | null; n: number }>(
          "SELECT (SELECT remote_ip FROM network_logs WHERE result_id=? ORDER BY id LIMIT 1) remote_ip, count(*) n FROM network_logs WHERE result_id=?",
          r.id,
          r.id,
        )[0];
        u.requests = net.n;
        if (net.remote_ip) {
          u.ip ??= net.remote_ip;
          ctx.store.link(u.host, net.remote_ip, "gowitness");
        }
      }
    } finally {
      db.close();
    }
  },
};

/** Screenshot images are attached by the gowitness plug-in; nothing to parse. */
export const screenshots: ToolPlugin = {
  id: "screenshots",
  label: "Screenshot images",
  match: (f) => /(^|\/)screenshots\//.test(f.rel) && [".jpeg", ".jpg", ".png"].includes(f.ext),
  parse() {},
};

import type { ToolPlugin } from "../plugin";
import { isHostname } from "../util";

interface VtDomain {
  id: string;
  type: string;
  attributes?: {
    last_dns_records?: { type: string; value: string }[];
    last_analysis_stats?: Record<string, number>;
    reputation?: number;
    categories?: Record<string, string>;
    first_seen_date?: number;
    last_https_certificate?: { validity?: { not_before?: string; not_after?: string } };
  };
}

/** VirusTotal API v3 "subdomains" pages: vt_page1.json, vt_page2.json ... */
export const virustotal: ToolPlugin = {
  id: "virustotal",
  label: "VirusTotal subdomain intel",
  match: (f) => f.ext === ".json" && /^vt[_-]?page\d*\.json$|virustotal/.test(f.name),
  async parse(f, ctx) {
    const json = await ctx.readJson<{ data?: VtDomain[] }>(f);
    for (const d of json.data ?? []) {
      if (d.type !== "domain" || !isHostname(d.id)) continue;
      const a = d.attributes ?? {};
      const h = ctx.store.host(d.id, "virustotal");
      for (const r of a.last_dns_records ?? []) {
        if (r.type === "A") ctx.store.link(h.name, r.value, "virustotal");
        if (r.type === "CNAME") ctx.store.cname(h.name, r.value, "virustotal");
      }
      h.vt = {
        reputation: a.reputation,
        stats: a.last_analysis_stats,
        categories: [...new Set(Object.values(a.categories ?? {}))],
        firstSeen: a.first_seen_date ? new Date(a.first_seen_date * 1000).toISOString() : undefined,
        certNotBefore: a.last_https_certificate?.validity?.not_before,
        certNotAfter: a.last_https_certificate?.validity?.not_after,
      };
    }
  },
};

"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import type { Severity } from "@/lib/converter/types";
import { SEVERITIES } from "@/lib/surface/view";
import { EASE, hostHref, sevColor } from "./ui";

export interface HostRow {
  name: string;
  status: "live" | "resolves" | "unresolved";
  inScope: boolean;
  severity: Severity | null;
  hosting: string | null;
  ips: number;
  urls: number;
  tech: number;
  sources: number;
  login: boolean;
}

const FILTERS = [
  ["all", "All", () => true],
  ["live", "Live", (r: HostRow) => r.status === "live"],
  ["resolves", "Resolves, no web", (r: HostRow) => r.status === "resolves"],
  ["unresolved", "Unresolved", (r: HostRow) => r.status === "unresolved"],
  ["issues", "With issues", (r: HostRow) => !!r.severity],
  ["out", "Out of scope", (r: HostRow) => !r.inScope],
] as const;

type SortKey = "severity" | "name" | "urls" | "ips";
const sevRank = (s: Severity | null) => (s ? SEVERITIES.indexOf(s) : 9);
const statusRank = { live: 0, resolves: 1, unresolved: 2 };

export function HostsTable({ id, rows }: { id: string; rows: HostRow[] }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("severity");

  const shown = useMemo(() => {
    const test = FILTERS.find((f) => f[0] === filter)![2] as (r: HostRow) => boolean;
    const query = q.trim().toLowerCase();
    return rows
      .filter((r) => test(r) && (!query || r.name.includes(query) || r.hosting?.toLowerCase().includes(query)))
      .sort((a, b) =>
        sort === "name"
          ? a.name.localeCompare(b.name)
          : sort === "urls"
            ? b.urls - a.urls
            : sort === "ips"
              ? b.ips - a.ips
              : sevRank(a.severity) - sevRank(b.severity) || statusRank[a.status] - statusRank[b.status] || a.name.localeCompare(b.name),
      );
  }, [rows, filter, q, sort]);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1 rounded-full border border-line p-1">
          {FILTERS.map(([key, label, test]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className="relative rounded-full px-3.5 py-1.5 text-sm"
            >
              {filter === key && (
                <motion.span layoutId="host-filter" className="absolute inset-0 rounded-full bg-paper" transition={{ type: "spring", stiffness: 420, damping: 34 }} />
              )}
              <span className={`relative ${filter === key ? "text-ink" : "text-muted"}`}>
                {label} <span className="font-mono text-xs opacity-60">{rows.filter(test as (r: HostRow) => boolean).length}</span>
              </span>
            </button>
          ))}
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Filter by name or provider…"
          aria-label="Filter hosts"
          className="ml-auto w-full rounded-full border border-line bg-panel px-4 py-2 font-mono text-xs placeholder:text-faint focus:border-signal focus:outline-none sm:w-64"
        />
      </div>

      <div className="overflow-x-auto rounded-2xl border border-line">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-line bg-ink-2 text-left font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
              <Th onClick={() => setSort("name")} active={sort === "name"}>Host</Th>
              <Th onClick={() => setSort("severity")} active={sort === "severity"}>Risk</Th>
              <th className="px-4 py-3 font-normal">Status</th>
              <th className="px-4 py-3 font-normal">Hosting</th>
              <Th onClick={() => setSort("ips")} active={sort === "ips"} right>IPs</Th>
              <Th onClick={() => setSort("urls")} active={sort === "urls"} right>URLs</Th>
              <th className="px-4 py-3 text-right font-normal">Tech</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <motion.tr
                key={r.name}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: Math.min(i, 20) * 0.015, ease: EASE }}
                className="group border-b border-line/60 last:border-0 hover:bg-panel/70"
              >
                <td className="px-4 py-2.5">
                  <Link href={hostHref(id, r.name)} className="flex items-center gap-2 font-mono text-xs group-hover:text-signal">
                    {r.name}
                    {r.login && <span className="rounded border border-signal/40 px-1 text-[10px] text-signal">login</span>}
                    {!r.inScope && <span className="rounded border border-line-2 px-1 text-[10px] text-faint">out of scope</span>}
                  </Link>
                </td>
                <td className="px-4 py-2.5">
                  {r.severity ? (
                    <span className="flex items-center gap-2 font-mono text-[11px] uppercase" style={{ color: sevColor(r.severity) }}>
                      <span className="size-2 rounded-full" style={{ background: sevColor(r.severity) }} />
                      {r.severity}
                    </span>
                  ) : (
                    <span className="text-faint">—</span>
                  )}
                </td>
                <td className="px-4 py-2.5">
                  <span className={`text-xs ${r.status === "live" ? "text-signal" : r.status === "resolves" ? "text-paper" : "text-faint"}`}>
                    {r.status}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-xs text-muted">{r.hosting ?? "—"}</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs text-muted">{r.ips || "—"}</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs text-muted">{r.urls || "—"}</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs text-muted">{r.tech || "—"}</td>
              </motion.tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="p-10 text-center text-sm text-muted">No hosts match.</p>}
      </div>
    </>
  );
}

function Th({ children, onClick, active, right }: { children: React.ReactNode; onClick: () => void; active: boolean; right?: boolean }) {
  return (
    <th className={`px-4 py-3 font-normal ${right ? "text-right" : ""}`}>
      <button onClick={onClick} className={`uppercase tracking-[0.14em] hover:text-paper ${active ? "text-signal" : ""}`}>
        {children} {active && "↓"}
      </button>
    </th>
  );
}

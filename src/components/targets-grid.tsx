"use client";

import Link from "next/link";
import { motion } from "motion/react";
import type { TargetSummary } from "@/lib/surface/load";
import { SEVERITIES } from "@/lib/surface/view";
import { CountUp, EASE, SEV_COLOR, fmtDate } from "./ui";

export function TargetsGrid({ targets }: { targets: TargetSummary[] }) {
  return (
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      {targets.map((t, i) => (
        <motion.div
          key={t.id}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.08 * i, ease: EASE }}
        >
          <TargetCard t={t} />
        </motion.div>
      ))}
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.08 * targets.length, ease: EASE }}
      >
        <Link
          href="/targets/new"
          className="group grid h-full min-h-[300px] place-items-center rounded-2xl border border-dashed border-line-2 p-8 text-center transition-colors hover:border-signal"
        >
          <div>
            <span className="mx-auto grid size-14 place-items-center rounded-full border border-line-2 text-2xl text-muted transition-all group-hover:rotate-90 group-hover:border-signal group-hover:text-signal">
              +
            </span>
            <p className="mt-4 font-display text-2xl">Add a target</p>
            <p className="mt-1 text-sm text-muted">Import a folder of scan output</p>
          </div>
        </Link>
      </motion.div>
    </div>
  );
}

function TargetCard({ t }: { t: TargetSummary }) {
  const sev = t.stats.findingsBySeverity;
  const total = SEVERITIES.reduce((a, s) => a + sev[s], 0) || 1;
  return (
    <Link
      href={`/targets/${t.id}`}
      className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-panel/70 p-6 transition-all hover:-translate-y-1 hover:border-line-2 hover:shadow-[0_20px_60px_-20px_rgb(198_243_107/0.15)]"
    >
      <MiniRadar seed={t.target} />
      <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-faint">scanned {fmtDate(t.scannedAt)}</p>
      <h2 className="mt-2 font-display text-3xl leading-tight break-all">{t.target}</h2>

      <dl className="mt-6 grid grid-cols-4 gap-2">
        {[
          ["names", t.stats.subdomainsFound],
          ["live", t.stats.liveHosts],
          ["IPs", t.stats.uniqueIps],
          ["assets", t.assets],
        ].map(([k, v]) => (
          <div key={k as string}>
            <dd className="font-display text-2xl">
              <CountUp value={v as number} />
            </dd>
            <dt className="text-[11px] text-faint">{k}</dt>
          </div>
        ))}
      </dl>

      <div className="mt-6 flex h-1.5 overflow-hidden rounded-full bg-line">
        {SEVERITIES.map((s) =>
          sev[s] ? (
            <motion.span
              key={s}
              initial={{ width: 0 }}
              animate={{ width: `${(sev[s] / total) * 100}%` }}
              transition={{ duration: 1, delay: 0.3, ease: EASE }}
              style={{ background: SEV_COLOR[s] }}
              className="h-full border-r border-panel last:border-0"
            />
          ) : null,
        )}
      </div>
      <ul className="mt-4 flex-1 space-y-1.5">
        {t.topFindings.map((f) => (
          <li key={f.title} className="flex items-center gap-2 text-sm text-muted">
            <span className="size-1.5 shrink-0 rounded-full" style={{ background: SEV_COLOR[f.severity] }} />
            <span className="truncate">{f.title}</span>
          </li>
        ))}
      </ul>
      <span className="mt-6 inline-flex items-center gap-2 text-sm text-signal">
        Open map <span className="transition-transform group-hover:translate-x-1">→</span>
      </span>
    </Link>
  );
}

function MiniRadar({ seed }: { seed: string }) {
  const dots = seededDots(seed);
  return (
    <svg viewBox="0 0 100 100" className="pointer-events-none absolute -top-6 -right-6 size-36 opacity-60 transition-opacity group-hover:opacity-100" aria-hidden>
      <circle cx="50" cy="50" r="44" fill="none" stroke="var(--line-2)" />
      <circle cx="50" cy="50" r="26" fill="none" stroke="var(--line)" strokeDasharray="2 3" />
      <g className="radar-sweep">
        <path d="M50 50 L94 50 A44 44 0 0 0 81 19 Z" fill="var(--signal)" opacity="0.12" />
      </g>
      {dots.map((d, i) => (
        <circle key={i} cx={d.x} cy={d.y} r={d.hot ? 2.4 : 1.6} fill={d.hot ? "var(--sev-high)" : "var(--paper)"} />
      ))}
      <circle cx="50" cy="50" r="3" fill="var(--signal)" />
    </svg>
  );
}

/** Deterministic decoration from the domain name (same on server and client). */
function seededDots(seed: string) {
  let h = 7;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const out: { x: number; y: number; hot: boolean }[] = [];
  for (let i = 0; i < 7; i++) {
    h = (h * 1103515245 + 12345) >>> 0;
    const a = (h % 360) * (Math.PI / 180);
    const r = 14 + (h % 26);
    out.push({ x: Math.round(50 + Math.cos(a) * r), y: Math.round(50 + Math.sin(a) * r), hot: i < 2 });
  }
  return out;
}

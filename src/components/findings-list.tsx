"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import type { Finding, Severity } from "@/lib/converter/types";
import { SEVERITIES } from "@/lib/surface/view";
import { EASE, SEV_COLOR, SeverityBadge, hostHref } from "./ui";

interface Props {
  id: string;
  findings: Finding[];
  counts: Record<Severity, number>;
  hosts: string[];
  mapIds: string[];
}

export function FindingsList({ id, findings, counts, hosts, mapIds }: Props) {
  const total = findings.length || 1;
  const [open, setOpen] = useState<Set<string>>(() => new Set(findings[0] ? [findings[0].id] : []));
  const [filter, setFilter] = useState<Severity | null>(null);
  const hostSet = useMemo(() => new Set(hosts), [hosts]);
  const mapSet = useMemo(() => new Set(mapIds), [mapIds]);

  // Open the finding named in the URL hash (links from the overview and the map).
  useEffect(() => {
    const fromHash = () => {
      const m = window.location.hash.match(/^#finding-(.+)$/);
      if (m) setOpen((o) => new Set(o).add(decodeURIComponent(m[1])));
    };
    const t = setTimeout(fromHash, 0); // after hydration
    window.addEventListener("hashchange", fromHash);
    return () => {
      clearTimeout(t);
      window.removeEventListener("hashchange", fromHash);
    };
  }, []);

  const shown = filter ? findings.filter((f) => f.severity === filter) : findings;

  return (
    <>
      <div className="mb-10">
        <div className="flex h-3 overflow-hidden rounded-full bg-line">
          {SEVERITIES.map((s, i) =>
            counts[s] ? (
              <motion.div
                key={s}
                initial={{ width: 0 }}
                animate={{ width: `${(counts[s] / total) * 100}%` }}
                transition={{ duration: 1.1, delay: 0.15 * i, ease: EASE }}
                className="h-full border-r-2 border-ink last:border-r-0"
                style={{ background: SEV_COLOR[s] }}
              />
            ) : null,
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {SEVERITIES.map((s) => (
            <button
              key={s}
              disabled={!counts[s]}
              onClick={() => setFilter((f) => (f === s ? null : s))}
              aria-pressed={filter === s}
              className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition-colors disabled:opacity-30 ${
                filter === s ? "border-paper bg-paper text-ink" : "border-line hover:border-line-2"
              }`}
            >
              <span className="size-2 rounded-full" style={{ background: SEV_COLOR[s] }} />
              <span className="font-display text-xl leading-none">{counts[s]}</span>
              <span className={`capitalize ${filter === s ? "" : "text-muted"}`}>{s}</span>
            </button>
          ))}
        </div>
      </div>

      <motion.ol layout className="space-y-3">
        <AnimatePresence mode="popLayout">
          {shown.map((f, i) => (
            <FindingCard
              key={f.id}
              f={f}
              index={findings.indexOf(f)}
              delay={i}
              open={open.has(f.id)}
              onToggle={() =>
                setOpen((o) => {
                  const next = new Set(o);
                  if (next.has(f.id)) next.delete(f.id);
                  else next.add(f.id);
                  return next;
                })
              }
              assetHref={(a) => {
                const host = hostSet.has(a) ? a : safeHost(a);
                if (host && hostSet.has(host)) return hostHref(id, host);
                const node = [`ip:${a}`, `u:${a}`, `x:${a}`].find((n) => mapSet.has(n));
                return node ? `/targets/${id}/map?focus=${encodeURIComponent(node)}` : null;
              }}
            />
          ))}
        </AnimatePresence>
      </motion.ol>
    </>
  );
}

function FindingCard({
  f,
  index,
  delay,
  open,
  onToggle,
  assetHref,
}: {
  f: Finding;
  index: number;
  delay: number;
  open: boolean;
  onToggle: () => void;
  assetHref: (a: string) => string | null;
}) {
  const color = SEV_COLOR[f.severity];
  return (
    <motion.li
      layout
      id={`finding-${f.id}`}
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.5, delay: Math.min(delay, 8) * 0.05, ease: EASE }}
      className="group relative scroll-mt-24 overflow-hidden rounded-2xl border border-line bg-panel/60 transition-colors hover:border-line-2"
    >
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: color }} />
      <button onClick={onToggle} aria-expanded={open} className="flex w-full items-start gap-4 px-6 py-5 text-left sm:items-center">
        <span className="hidden w-8 font-mono text-xs text-faint sm:block">{String(index + 1).padStart(2, "0")}</span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
          <SeverityBadge severity={f.severity} />
          <h3 className="text-lg text-pretty">{f.title}</h3>
        </div>
        <span className="hidden shrink-0 font-mono text-xs text-muted sm:inline">
          {f.assets.length} asset{f.assets.length === 1 ? "" : "s"}
        </span>
        <motion.span
          animate={{ rotate: open ? 45 : 0 }}
          transition={{ duration: 0.3, ease: EASE }}
          className="grid size-8 shrink-0 place-items-center rounded-full border border-line text-muted group-hover:text-paper"
        >
          +
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.45, ease: EASE }}
            className="overflow-hidden"
          >
            <div className="grid gap-8 px-6 pt-1 pb-6 sm:pl-[4.5rem] lg:grid-cols-[1.3fr_1fr]">
              <div className="space-y-5">
                <div>
                  <Label>What we saw</Label>
                  <p className="text-pretty text-paper/90">{f.summary}</p>
                </div>
                <div className="rounded-xl border border-signal/25 bg-signal/[0.06] p-4">
                  <Label tone="signal">What to do</Label>
                  <p className="text-pretty">{f.recommendation}</p>
                </div>
              </div>
              <div className="space-y-5">
                <div>
                  <Label>Affected</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {f.assets.map((a) => {
                      const href = assetHref(a);
                      const text = a.replace(/^https?:\/\//, "");
                      return href ? (
                        <Link
                          key={a}
                          href={href}
                          className="rounded-md border border-line-2 px-2 py-1 font-mono text-xs transition-colors hover:border-signal hover:text-signal"
                        >
                          {text} <span className="text-faint">↗</span>
                        </Link>
                      ) : (
                        <span key={a} className="rounded-md border border-line px-2 py-1 font-mono text-xs text-muted">
                          {text}
                        </span>
                      );
                    })}
                  </div>
                </div>
                {f.evidence.length > 0 && (
                  <div>
                    <Label>Evidence</Label>
                    <ul className="thin-scroll max-h-48 space-y-1 overflow-y-auto font-mono text-[11px] text-muted">
                      {f.evidence.map((e) => (
                        <li key={e} className="border-l border-line pl-3">
                          {e}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

const safeHost = (s: string) => {
  try {
    return new URL(s).hostname;
  } catch {
    return null;
  }
};

function Label({ children, tone }: { children: React.ReactNode; tone?: "signal" }) {
  return (
    <p className={`mb-2 font-mono text-[10px] uppercase tracking-[0.18em] ${tone ? "text-signal" : "text-faint"}`}>{children}</p>
  );
}

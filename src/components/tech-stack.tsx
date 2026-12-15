"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import type { TechView } from "@/lib/surface/view";
import { EASE, hostHref } from "./ui";

interface Props {
  id: string;
  tech: TechView[];
  ipRanges: { cidr: string; addresses: number }[];
  totalIps: number;
}

export function TechStack({ id, tech, ipRanges, totalIps }: Props) {
  const [all, setAll] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const list = all ? tech : tech.slice(0, 16);
  const max = tech[0]?.hosts.length ?? 1;
  const current = tech.find((t) => t.name === active);

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_340px]">
      <ul className="space-y-1.5">
        {list.map((t, i) => (
          <motion.li
            key={t.name}
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5, delay: Math.min(i, 16) * 0.03, ease: EASE }}
          >
            <button
              onClick={() => setActive((a) => (a === t.name ? null : t.name))}
              className={`group grid w-full grid-cols-[minmax(0,10rem)_1fr_2rem] items-center gap-4 rounded-lg px-3 py-2 text-left transition-colors sm:grid-cols-[minmax(0,15rem)_1fr_2.5rem] ${
                active === t.name ? "bg-panel" : "hover:bg-panel/60"
              }`}
            >
              <span className="truncate text-sm">
                {t.name}
                {t.versions.length > 0 && <span className="ml-2 font-mono text-[11px] text-faint">{t.versions.join(", ")}</span>}
              </span>
              <span className="h-1.5 overflow-hidden rounded-full bg-line">
                <motion.span
                  className={`block h-full rounded-full ${active === t.name ? "bg-signal" : "bg-paper/70 group-hover:bg-paper"}`}
                  initial={{ width: 0 }}
                  animate={{ width: `${(t.hosts.length / max) * 100}%` }}
                  transition={{ duration: 1, delay: 0.1 + Math.min(i, 16) * 0.03, ease: EASE }}
                />
              </span>
              <span className="text-right font-mono text-xs text-muted">{t.hosts.length}</span>
            </button>
          </motion.li>
        ))}
        {tech.length > 16 && (
          <li className="pt-3">
            <button onClick={() => setAll((a) => !a)} className="px-3 text-sm text-signal hover:underline">
              {all ? "Show fewer" : `Show all ${tech.length}`}
            </button>
          </li>
        )}
      </ul>

      <div className="lg:sticky lg:top-24 lg:self-start">
        <div className="rounded-2xl border border-line bg-panel/60 p-5">
          <AnimatePresence mode="wait">
            {current ? (
              <motion.div key={current.name} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Runs on {current.hosts.length} hosts</p>
                <h3 className="mt-1 font-display text-3xl">{current.name}</h3>
                <ul className="mt-4 space-y-0.5">
                  {current.hosts.map((h) => (
                    <li key={h}>
                      <Link href={hostHref(id, h)} className="block truncate rounded-md px-2 py-1 font-mono text-xs text-muted transition-colors hover:bg-ink hover:text-signal">
                        {h}
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link
                  href={`/targets/${id}/map?focus=${encodeURIComponent(`tech:${current.name}`)}`}
                  className="mt-4 inline-block text-xs text-signal hover:underline"
                >
                  Trace on the map →
                </Link>
              </motion.div>
            ) : (
              <motion.div key="ranges" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
                <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Address space</p>
                <p className="mt-1 font-display text-3xl">{totalIps} IPs</p>
                <p className="mt-2 text-sm text-muted">
                  plus {ipRanges.length} network ranges found for this target. Select a technology to list its hosts.
                </p>
                <ul className="mt-4 space-y-1 font-mono text-xs text-faint">
                  {ipRanges.map((r) => (
                    <li key={r.cidr} className="flex justify-between">
                      <span>{r.cidr}</span>
                      <span>{r.addresses.toLocaleString("en-US")}</span>
                    </li>
                  ))}
                </ul>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

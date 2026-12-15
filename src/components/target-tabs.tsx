"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";

const TABS = [
  ["", "Overview"],
  ["/map", "Map"],
  ["/findings", "Findings"],
  ["/hosts", "Hosts"],
  ["/screens", "Screens"],
  ["/stack", "Stack"],
  ["/check", "Web check"],
] as const;

export function TargetTabs({ id, counts }: { id: string; counts: Partial<Record<string, number>> }) {
  const pathname = usePathname();
  const base = `/targets/${id}`;
  const active = [...TABS].reverse().find(([p]) => (p ? pathname.startsWith(base + p) : pathname === base))?.[0] ?? "";

  return (
    <nav className="thin-scroll -mb-px flex gap-1 overflow-x-auto">
      {TABS.map(([p, label]) => {
        const on = p === active;
        return (
          <Link
            key={p}
            href={base + p}
            className={`relative shrink-0 px-3.5 py-3 text-sm transition-colors ${on ? "text-paper" : "text-muted hover:text-paper"}`}
          >
            {label}
            {counts[p] !== undefined && <span className="ml-1.5 font-mono text-[11px] text-faint">{counts[p]}</span>}
            {on && (
              <motion.span
                layoutId="target-tab"
                className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-signal"
                transition={{ type: "spring", stiffness: 420, damping: 36 }}
              />
            )}
          </Link>
        );
      })}
    </nav>
  );
}

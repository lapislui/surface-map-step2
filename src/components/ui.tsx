"use client";

import { animate, motion, MotionConfig, useInView, useMotionValue, useTransform } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";
import type { Severity } from "@/lib/converter/types";

export const SEV_COLOR: Record<Severity, string> = {
  critical: "var(--sev-critical)",
  high: "var(--sev-high)",
  medium: "var(--sev-medium)",
  low: "var(--sev-low)",
  info: "var(--sev-info)",
};

export const sevColor = (s: Severity | null) => (s ? SEV_COLOR[s] : "var(--faint)");

export const EASE = [0.22, 1, 0.36, 1] as const;

export { fmtDate, hostHref, shotUrl } from "@/lib/format";

export function Providers({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

export function SeverityBadge({ severity, className = "" }: { severity: Severity; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider ${className}`}
      style={{ color: SEV_COLOR[severity], borderColor: `color-mix(in oklab, ${SEV_COLOR[severity]} 40%, transparent)` }}
    >
      <span className="size-1.5 rounded-full" style={{ background: SEV_COLOR[severity] }} />
      {severity}
    </span>
  );
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-signal">{children}</p>;
}

export function PageHead({ eyebrow, title, children }: { eyebrow: string; title: ReactNode; children?: ReactNode }) {
  return (
    <motion.header
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease: EASE }}
      className="mb-10 max-w-3xl"
    >
      <Eyebrow>{eyebrow}</Eyebrow>
      <h1 className="mt-3 font-display text-4xl leading-[1.05] tracking-tight text-balance sm:text-6xl">{title}</h1>
      {children && <p className="mt-4 max-w-2xl text-pretty text-muted">{children}</p>}
    </motion.header>
  );
}

/** Number that counts up when it scrolls into view. */
export function CountUp({ value, delay = 0, className = "" }: { value: number; delay?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => Math.round(v).toLocaleString("en-US"));

  useEffect(() => {
    if (!inView) return;
    const controls = animate(mv, value, { duration: 1.6, delay, ease: EASE });
    return () => controls.stop();
  }, [inView, mv, value, delay]);

  return (
    <motion.span ref={ref} className={`tabular-nums ${className}`}>
      {text}
    </motion.span>
  );
}

/** Grows from 0 to `pct` when scrolled into view. */
export function Bar({ pct, color = "var(--signal)", delay = 0 }: { pct: number; color?: string; delay?: number }) {
  return (
    <div className="h-1 overflow-hidden rounded-full bg-line">
      <motion.div
        className="h-full rounded-full"
        style={{ background: color }}
        initial={{ width: 0 }}
        whileInView={{ width: `${Math.max(pct, 0)}%` }}
        viewport={{ once: true }}
        transition={{ duration: 1.2, delay, ease: EASE }}
      />
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="grid min-h-[50vh] place-items-center">
      <div className="flex items-center gap-3 font-mono text-sm text-muted">
        <span className="relative flex size-2.5">
          <span className="ping-ring absolute inset-0 rounded-full bg-signal" />
          <span className="relative size-2.5 rounded-full bg-signal" />
        </span>
        {label}
      </div>
    </div>
  );
}

export function Logo({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx="12" cy="12" r="10.5" fill="none" stroke="var(--line-2)" />
      <circle cx="12" cy="12" r="6" fill="none" stroke="var(--line-2)" />
      <path d="M12 12 L21 7" stroke="var(--signal)" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="12" cy="12" r="1.8" fill="var(--signal)" />
      <circle cx="17.5" cy="15.5" r="1.3" fill="var(--sev-high)" />
    </svg>
  );
}

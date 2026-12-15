"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import type { Severity, SurfaceModel } from "@/lib/converter/types";
import type { NodeKind } from "@/lib/surface/graph";
import { SEVERITIES, type GroupKind } from "@/lib/surface/view";
import { KIND_META } from "./graph/kinds";
import { Bar, CountUp, EASE, Eyebrow, SEV_COLOR, SeverityBadge, fmtDate, hostHref, sevColor } from "./ui";

interface Props {
  id: string;
  target: string;
  scannedAt: string;
  stats: SurfaceModel["stats"];
  /** False when the scan has no web-probing phase yet: zero then means "not tested". */
  webProbed: boolean;
  findings: { id: string; title: string; severity: Severity; assets: number }[];
  radar: { name: string; severity: Severity | null; live: boolean }[];
  inventory: Record<NodeKind, number>;
  groups: { label: string; kind: GroupKind; count: number }[];
  sources: {
    plugins: { label: string; records: number }[];
    skipped: { file: string; reason: string }[];
    warnings: string[];
  };
}

export function Overview(p: Props) {
  const { stats } = p;
  const sev = stats.findingsBySeverity;
  const worstLine = SEVERITIES.filter((s) => sev[s] > 0)
    .slice(0, 2)
    .map((s) => `${sev[s]} ${s}`)
    .join(", ");
  const funnel = [
    { label: "names found", sub: "subdomains seen by any source", value: stats.subdomainsFound },
    { label: "resolve", sub: "point at a real server", value: stats.subdomainsResolved },
    ...(p.webProbed
      ? [
          { label: "answer on the web", sub: "respond over HTTP(S)", value: stats.liveHosts },
          { label: "live URLs", sub: "pages and ports probed", value: stats.liveUrls },
        ]
      : [{ label: "addresses", sub: "different servers (IPs) behind them", value: stats.uniqueIps }]),
  ];
  const max = Math.max(...funnel.map((f) => f.value), 1);
  const base = `/targets/${p.id}`;

  return (
    <main>
      {/* Hero */}
      <section className="mx-auto grid max-w-7xl gap-12 px-4 pt-12 pb-14 sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
        <div>
          <Eyebrow>External attack surface · scanned {fmtDate(p.scannedAt)}</Eyebrow>
          <h1 className="mt-5 font-display text-[clamp(2.6rem,6.5vw,5.4rem)] leading-[0.95] tracking-tight">
            <Reveal text={p.target} className="break-all" />
            <br />
            <Reveal text="seen from the outside." className="text-muted italic" delay={0.2} />
          </h1>
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.5, ease: EASE }}
            className="mt-6 max-w-xl text-lg text-pretty text-muted"
          >
            We found <b className="font-medium text-paper">{stats.subdomainsFound} names</b> under this domain.{" "}
            {p.webProbed ? (
              <>
                {stats.subdomainsResolved} point at a real server and{" "}
                <b className="font-medium text-paper">{stats.liveHosts} answer on the web</b>.
              </>
            ) : (
              <>
                {stats.subdomainsResolved} point at a real server. The websites themselves have not been checked yet:{" "}
                <Link href={`${base}/check`} className="text-signal underline underline-offset-4">run the web check</Link>.
              </>
            )}{" "}
            Reviewing them turned up{" "}
            {p.findings.length} issue{p.findings.length === 1 ? "" : "s"}{worstLine && <> ({worstLine})</>}.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.65, ease: EASE }}
            className="mt-8 flex flex-wrap gap-3"
          >
            <Link
              href={`${base}/map`}
              className="group inline-flex items-center gap-2 rounded-full bg-signal px-5 py-2.5 text-sm font-medium text-ink transition-transform hover:-translate-y-0.5"
            >
              Open the full map <span className="transition-transform group-hover:translate-x-0.5">→</span>
            </Link>
            <Link
              href={`${base}/findings`}
              className="inline-flex items-center gap-2 rounded-full border border-line-2 px-5 py-2.5 text-sm transition-colors hover:border-paper"
            >
              Read the findings
            </Link>
          </motion.div>
        </div>
        <Radar id={p.id} hosts={p.radar} />
      </section>

      {/* Funnel */}
      <section className="border-y border-line bg-ink-2/60">
        <div className={`mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 ${p.webProbed ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
          {funnel.map((f, i) => (
            <div key={f.label} className={`py-7 pr-4 ${i % 2 ? "border-l border-line pl-4 lg:pl-6" : ""} ${i === 2 ? "lg:border-l lg:pl-6" : ""}`}>
              <div className="flex items-baseline gap-2">
                <CountUp value={f.value} delay={i * 0.12} className="font-display text-5xl" />
                <span className="text-sm">{f.label}</span>
              </div>
              <p className="mt-1 mb-4 text-xs text-faint">{f.sub}</p>
              <Bar pct={(f.value / max) * 100} delay={0.2 + i * 0.12} />
            </div>
          ))}
        </div>
      </section>

      <div className="mx-auto grid max-w-7xl gap-14 px-4 py-16 sm:px-6 lg:grid-cols-[1.2fr_1fr]">
        {/* Findings */}
        <section>
          <SectionTitle eyebrow="Top findings" title="What to fix first" href={`${base}/findings`} cta="All findings" />
          <ol className="space-y-2">
            {p.findings.slice(0, 6).map((f, i) => (
              <motion.li
                key={f.id}
                initial={{ opacity: 0, x: -16 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, delay: i * 0.05, ease: EASE }}
              >
                <Link
                  href={`${base}/findings#finding-${f.id}`}
                  className="group flex items-center gap-4 rounded-xl border border-line bg-panel/50 px-4 py-3.5 transition-colors hover:border-line-2 hover:bg-panel"
                >
                  <span className="h-8 w-1 rounded-full" style={{ background: SEV_COLOR[f.severity] }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{f.title}</span>
                    <span className="text-xs text-faint">
                      {f.assets} asset{f.assets === 1 ? "" : "s"}
                    </span>
                  </span>
                  <SeverityBadge severity={f.severity} />
                </Link>
              </motion.li>
            ))}
          </ol>
        </section>

        {/* Inventory */}
        <section>
          <SectionTitle eyebrow="Inventory" title="Everything on the map" href={`${base}/map`} cta="Open map" />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {(Object.keys(KIND_META) as NodeKind[])
              .filter((k) => k !== "target" && p.inventory[k] > 0)
              .map((k, i) => (
                <motion.div
                  key={k}
                  initial={{ opacity: 0, scale: 0.94 }}
                  whileInView={{ opacity: 1, scale: 1 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.5, delay: i * 0.04, ease: EASE }}
                >
                  <Link
                    href={`${base}/map?layer=${k}`}
                    className="group block rounded-xl border border-line bg-panel/50 p-4 transition-colors hover:border-line-2"
                  >
                    <span className="flex items-center gap-2 text-xs text-muted">
                      <span className="size-2 rounded-full" style={{ background: KIND_META[k].color }} />
                      {KIND_META[k].plural}
                    </span>
                    <span className="mt-1 block font-display text-3xl">
                      <CountUp value={p.inventory[k]} delay={i * 0.05} />
                    </span>
                  </Link>
                </motion.div>
              ))}
          </div>

          <h3 className="mt-10 mb-3 font-mono text-[11px] uppercase tracking-[0.18em] text-faint">Where sites are hosted</h3>
          <ul className="space-y-3">
            {p.groups.map((g, i) => (
              <li key={g.label}>
                <div className="mb-1.5 flex justify-between text-sm">
                  <span>{g.label}</span>
                  <span className="font-mono text-xs text-muted">{g.count}</span>
                </div>
                <Bar pct={(g.count / (p.groups[0]?.count || 1)) * 100} color="var(--paper)" delay={i * 0.06} />
              </li>
            ))}
          </ul>
        </section>
      </div>

      <Sources {...p.sources} />
    </main>
  );
}

function SectionTitle({ eyebrow, title, href, cta }: { eyebrow: string; title: string; href: string; cta: string }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-4">
      <div>
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2 className="mt-2 font-display text-3xl">{title}</h2>
      </div>
      <Link href={href} className="shrink-0 text-sm text-signal hover:underline">
        {cta} →
      </Link>
    </div>
  );
}

function Sources({ plugins, skipped, warnings }: Props["sources"]) {
  const [open, setOpen] = useState(false);
  return (
    <section className="border-t border-line">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-faint">Data sources</p>
            <p className="mt-1 text-sm text-muted">
              {plugins.length} tool outputs read · {skipped.length} files skipped · {warnings.length} warnings
            </p>
          </div>
          <button onClick={() => setOpen((o) => !o)} className="rounded-full border border-line-2 px-4 py-1.5 text-sm hover:border-paper">
            {open ? "Hide details" : "Show details"}
          </button>
        </div>
        <ul className="mt-5 flex flex-wrap gap-2">
          {plugins.map((pl) => (
            <li key={pl.label} className="rounded-full border border-line px-3 py-1 text-xs text-muted">
              {pl.label} <span className="font-mono text-faint">{pl.records}</span>
            </li>
          ))}
        </ul>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.4, ease: EASE }}
              className="overflow-hidden"
            >
              <div className="grid gap-8 pt-8 md:grid-cols-2">
                <div>
                  <h4 className="mb-2 font-mono text-[11px] uppercase tracking-wider text-faint">Skipped files</h4>
                  <ul className="space-y-1 font-mono text-xs text-muted">
                    {skipped.map((s) => (
                      <li key={s.file}>
                        {s.file} <span className="text-faint">— {s.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="mb-2 font-mono text-[11px] uppercase tracking-wider text-faint">Warnings</h4>
                  <ul className="space-y-1 font-mono text-xs break-all text-muted">
                    {warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}

function Reveal({ text, className = "", delay = 0 }: { text: string; className?: string; delay?: number }) {
  return (
    <span className={`inline-block overflow-hidden pb-[0.08em] align-bottom ${className}`}>
      <motion.span className="inline-block" initial={{ y: "105%" }} animate={{ y: 0 }} transition={{ duration: 1, delay, ease: EASE }}>
        {text}
      </motion.span>
    </span>
  );
}

/** Stable 0..1 from a string, so blip positions match on server and client. */
function hash(s: string, salt = 0) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}
const r2 = (n: number) => Math.round(n * 100) / 100;

function Radar({ id, hosts }: { id: string; hosts: Props["radar"] }) {
  const router = useRouter();
  const blips = useMemo(
    () =>
      hosts.map((h) => {
        const a = hash(h.name) * Math.PI * 2;
        const base = h.severity ? 0.28 : h.live ? 0.55 : 0.8;
        const r = (base + hash(h.name, 7) * 0.18) * 140;
        // Rounded: server and browser Math.cos can differ in the last digit (hydration mismatch).
        return { h, x: r2(160 + Math.cos(a) * r), y: r2(160 + Math.sin(a) * r) };
      }),
    [hosts],
  );

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 1.2, ease: EASE }}
      className="relative mx-auto w-full max-w-[440px]"
    >
      <svg viewBox="0 0 320 320" className="w-full" role="img" aria-label="Radar of resolved hosts">
        <defs>
          <linearGradient id="sweep-grad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="var(--signal)" stopOpacity="0" />
            <stop offset="1" stopColor="var(--signal)" stopOpacity="0.28" />
          </linearGradient>
        </defs>
        {[140, 105, 70, 35].map((r, i) => (
          <motion.circle
            key={r}
            cx="160"
            cy="160"
            r={r}
            fill="none"
            stroke="var(--line-2)"
            strokeDasharray={i === 0 ? "0" : "2 4"}
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.6, delay: 0.1 * i, ease: EASE }}
          />
        ))}
        <line x1="20" y1="160" x2="300" y2="160" stroke="var(--line)" />
        <line x1="160" y1="20" x2="160" y2="300" stroke="var(--line)" />
        <g className="radar-sweep">
          <path d="M160 160 L300 160 A140 140 0 0 0 259 61 Z" fill="url(#sweep-grad)" />
          <line x1="160" y1="160" x2="300" y2="160" stroke="var(--signal)" strokeOpacity="0.7" />
        </g>
        {blips.map(({ h, x, y }, i) => (
          <motion.g
            key={h.name}
            initial={{ opacity: 0, scale: 0 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.6 + i * 0.025, type: "spring", stiffness: 300, damping: 18 }}
            style={{ transformOrigin: `${x}px ${y}px`, cursor: "pointer" }}
            onClick={() => router.push(hostHref(id, h.name))}
          >
            <title>{h.name}</title>
            {(h.severity === "high" || h.severity === "critical") && (
              <circle cx={x} cy={y} r="4" fill={sevColor(h.severity)} className="ping-ring" style={{ transformOrigin: `${x}px ${y}px` }} />
            )}
            <circle cx={x} cy={y} r="9" fill="transparent" />
            <circle cx={x} cy={y} r={h.severity ? 3.6 : 2.4} fill={h.severity ? sevColor(h.severity) : h.live ? "var(--paper)" : "var(--faint)"} />
          </motion.g>
        ))}
        <circle cx="160" cy="160" r="5" fill="var(--signal)" />
        <circle cx="160" cy="160" r="5" fill="var(--signal)" className="ping-ring" style={{ transformOrigin: "160px 160px" }} />
      </svg>
      <div className="mt-2 flex justify-center gap-4 font-mono text-[10px] uppercase tracking-wider text-faint">
        <span className="flex items-center gap-1.5"><i className="size-1.5 rounded-full bg-high" /> has issues</span>
        <span className="flex items-center gap-1.5"><i className="size-1.5 rounded-full bg-paper" /> live</span>
        <span className="flex items-center gap-1.5"><i className="size-1.5 rounded-full bg-faint" /> resolves only</span>
      </div>
    </motion.div>
  );
}

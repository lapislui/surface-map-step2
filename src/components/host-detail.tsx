"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useState, type ReactNode } from "react";
import type { Finding } from "@/lib/converter/types";
import type { EdgeRel, NodeKind } from "@/lib/surface/graph";
import type { HostView, UrlView } from "@/lib/surface/view";
import { EASE, Eyebrow, SEV_COLOR, SeverityBadge, fmtDate, hostHref, shotUrl } from "./ui";

interface Props {
  id: string;
  host: HostView;
  mapNode: string;
  findings: Finding[];
  related: { rel: EdgeRel; label: string; kind: NodeKind; host?: string }[];
  prev?: string;
  next?: string;
}

const REL_LABEL: Partial<Record<EdgeRel, string>> = { cname: "CNAME target", cert: "Certificate name", ptr: "Reverse DNS" };

const item = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: EASE } },
};

export function HostDetail({ id, host, mapNode, findings, related, prev, next }: Props) {
  const [urlIdx, setUrlIdx] = useState(0);
  const url = host.urls[urlIdx];
  const status = host.live ? "live" : host.resolved ? "resolves, no web server" : "does not resolve";

  return (
    <motion.main
      variants={{ show: { transition: { staggerChildren: 0.06 } } }}
      initial="hidden"
      animate="show"
      className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6"
    >
      <motion.div variants={item} className="mb-6 flex items-center justify-between gap-4 text-xs">
        <Link href={`/targets/${id}/hosts`} className="text-muted hover:text-paper">
          ← All hosts
        </Link>
        <div className="flex gap-2">
          {prev && (
            <Link href={hostHref(id, prev)} className="max-w-48 truncate rounded-full border border-line px-3 py-1 font-mono text-muted hover:border-line-2 hover:text-paper">
              ← {prev}
            </Link>
          )}
          {next && (
            <Link href={hostHref(id, next)} className="max-w-48 truncate rounded-full border border-line px-3 py-1 font-mono text-muted hover:border-line-2 hover:text-paper">
              {next} →
            </Link>
          )}
        </div>
      </motion.div>

      <motion.header variants={item} className="flex flex-wrap items-end justify-between gap-6 border-b border-line pb-8">
        <div className="min-w-0">
          <Eyebrow>{host.isRoot ? "Root domain" : host.inScope ? "Host" : "Related infrastructure (out of scope)"}</Eyebrow>
          <h1 className="mt-3 font-mono text-3xl break-all sm:text-4xl">{host.name}</h1>
          <div className="mt-4 flex flex-wrap gap-2">
            {host.severity && <SeverityBadge severity={host.severity} />}
            <Pill tone={host.live ? "signal" : "muted"}>{status}</Pill>
            {host.tags.filter((t) => t !== "out-of-scope").map((t) => (
              <Pill key={t}>{t}</Pill>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          <Link
            href={`/targets/${id}/map?focus=${encodeURIComponent(mapNode)}`}
            className="rounded-full bg-signal px-5 py-2.5 text-sm font-medium text-ink transition-transform hover:-translate-y-0.5"
          >
            View on map →
          </Link>
          {host.live && (
            <a href={`https://${host.name}`} target="_blank" rel="noopener noreferrer" className="rounded-full border border-line-2 px-5 py-2.5 text-sm hover:border-paper">
              Visit ↗
            </a>
          )}
        </div>
      </motion.header>

      <div className="grid gap-10 pt-10 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-10">
          {host.urls.length > 0 ? (
            <motion.section variants={item}>
              <H>Web endpoints · {host.urls.length}</H>
              <div className="flex flex-wrap gap-1.5">
                {host.urls.map((u, i) => (
                  <button
                    key={u.url}
                    onClick={() => setUrlIdx(i)}
                    className={`relative rounded-full px-3 py-1.5 font-mono text-xs ${i === urlIdx ? "text-ink" : "text-muted hover:text-paper"}`}
                  >
                    {i === urlIdx && <motion.span layoutId="url-tab" className="absolute inset-0 rounded-full bg-paper" />}
                    <span className="relative">
                      {u.url.replace(`//${host.name}`, "//…")} {u.status && <span className="opacity-60">{u.status}</span>}
                    </span>
                  </button>
                ))}
              </div>
              <AnimatePresence mode="wait">{url && <UrlPanel key={url.url} id={id} url={url} />}</AnimatePresence>
            </motion.section>
          ) : (
            <motion.p variants={item} className="rounded-2xl border border-dashed border-line-2 p-8 text-center text-muted">
              No web server answered on this host during the scan.
            </motion.p>
          )}
        </div>

        <aside className="space-y-8">
          {findings.length > 0 && (
            <motion.section variants={item}>
              <H>Issues · {findings.length}</H>
              <ul className="space-y-2">
                {findings.map((f) => (
                  <li key={f.id}>
                    <Link
                      href={`/targets/${id}/findings#finding-${f.id}`}
                      className="flex items-start gap-3 rounded-xl border border-line bg-panel/50 p-3.5 transition-colors hover:border-line-2"
                    >
                      <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: SEV_COLOR[f.severity] }} />
                      <span>
                        <span className="block text-sm">{f.title}</span>
                        <span className="mt-1 block text-xs text-muted">{f.recommendation}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </motion.section>
          )}

          <motion.section variants={item}>
            <H>Network</H>
            <dl className="space-y-3 rounded-2xl border border-line bg-panel/40 p-4 text-sm">
              <Row k="IP addresses">
                {host.ips.length ? (
                  host.ips.map((ip) => (
                    <Link key={ip.ip} href={`/targets/${id}/map?focus=${encodeURIComponent(`ip:${ip.ip}`)}`} className="block font-mono text-xs hover:text-signal">
                      {ip.ip}
                      <span className="text-faint">
                        {ip.provider && ` · ${ip.provider}${ip.kind ? ` ${ip.kind}` : ""}`}
                        {ip.ptr && ` · ${ip.ptr}`}
                      </span>
                      {ip.private && <span className="text-medium"> · private</span>}
                    </Link>
                  ))
                ) : (
                  <span className="text-faint">none</span>
                )}
              </Row>
              {host.cnames.length > 0 && <Row k="CNAME">{host.cnames.map((c) => <span key={c} className="block font-mono text-xs">{c}</span>)}</Row>}
              {related.length > 0 && (
                <Row k="Linked names">
                  {related.map((r) => (
                    <span key={r.rel + r.label} className="block font-mono text-xs">
                      {r.host ? (
                        <Link href={hostHref(id, r.host)} className="hover:text-signal">{r.label}</Link>
                      ) : (
                        r.label
                      )}
                      <span className="text-faint"> · {REL_LABEL[r.rel]}</span>
                    </span>
                  ))}
                </Row>
              )}
              <Row k="Found by">
                <span className="text-xs text-muted">{host.discoveredBy.join(", ") || "—"}</span>
              </Row>
            </dl>
          </motion.section>

          {host.vt && (
            <motion.section variants={item}>
              <H>VirusTotal reputation</H>
              <div className="grid grid-cols-3 gap-2">
                <Stat label="malicious" value={host.vt.malicious} warn={host.vt.malicious > 0} />
                <Stat label="suspicious" value={host.vt.suspicious} warn={host.vt.suspicious > 0} />
                <Stat label="harmless" value={host.vt.harmless} />
              </div>
              {host.vt.categories.length > 0 && <p className="mt-2 text-xs text-faint">{host.vt.categories.join(" · ")}</p>}
            </motion.section>
          )}
        </aside>
      </div>
    </motion.main>
  );
}

function UrlPanel({ id, url }: { id: string; url: UrlView }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.35, ease: EASE }}
      className="mt-4 overflow-hidden rounded-2xl border border-line bg-panel/40"
    >
      {url.screenshot ? (
        <a href={url.url} target="_blank" rel="noopener noreferrer" className="group block overflow-hidden border-b border-line">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={shotUrl(id, url.screenshot)}
            alt={`Screenshot of ${url.url}`}
            className="aspect-[16/9] w-full object-cover object-top transition-transform duration-700 group-hover:scale-[1.02]"
          />
        </a>
      ) : (
        <div className="grid aspect-[16/6] place-items-center border-b border-line text-sm text-faint">No screenshot captured</div>
      )}
      <div className="grid gap-6 p-5 sm:grid-cols-2">
        <div className="space-y-4">
          <div>
            <p className="font-mono text-xs break-all">{url.url}</p>
            {url.title && <p className="mt-1 text-sm text-muted">“{url.title}”</p>}
          </div>
          {url.server && <p className="text-xs text-muted">Server header: <span className="font-mono text-paper">{url.server}</span></p>}
          {url.tls && (
            <p className="text-xs text-muted">
              TLS {url.tls.protocol} · issued by {url.tls.issuer ?? "unknown"}
              {url.tls.validTo && <> · expires {Number.isNaN(Date.parse(url.tls.validTo)) ? url.tls.validTo : fmtDate(url.tls.validTo)}</>}
            </p>
          )}
          {url.cookies.length > 0 && (
            <p className="text-xs text-muted">
              {url.cookies.length} cookies · {url.cookies.filter((c) => !c.secure || !c.httpOnly).length} missing Secure/HttpOnly
            </p>
          )}
          {url.tech.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {url.tech.map((t) => (
                <span key={t} className="rounded-md bg-ink px-2 py-0.5 font-mono text-[11px] text-muted">{t}</span>
              ))}
            </div>
          )}
        </div>
        <div>
          <p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-faint">Security headers</p>
          <ul className="space-y-1.5">
            {url.headers.map((h, i) => (
              <motion.li
                key={h.label}
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.1 + i * 0.04 }}
                className="flex items-center gap-2 text-sm"
              >
                <span className={`grid size-5 place-items-center rounded-full text-[10px] ${h.present ? "bg-signal/15 text-signal" : "bg-high/15 text-high"}`}>
                  {h.present ? "✓" : "✕"}
                </span>
                <span className={h.present ? "" : "text-muted"}>{h.label}</span>
              </motion.li>
            ))}
          </ul>
        </div>
      </div>
    </motion.div>
  );
}

function H({ children }: { children: ReactNode }) {
  return <h2 className="mb-3 font-mono text-[11px] uppercase tracking-[0.18em] text-faint">{children}</h2>;
}

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-3">
      <dt className="text-xs text-faint">{k}</dt>
      <dd className="min-w-0 break-all">{children}</dd>
    </div>
  );
}

function Pill({ tone = "muted", children }: { tone?: "signal" | "muted"; children: ReactNode }) {
  return (
    <span className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] ${tone === "signal" ? "border-signal/40 text-signal" : "border-line-2 text-muted"}`}>
      {children}
    </span>
  );
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <div className="rounded-xl border border-line px-3 py-2">
      <p className={`font-display text-2xl ${warn ? "text-critical" : ""}`}>{value}</p>
      <p className="text-[11px] text-faint">{label}</p>
    </div>
  );
}

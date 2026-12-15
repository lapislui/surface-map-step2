"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { startWebCheck, stopWebCheck } from "@/app/targets/[id]/check/actions";
import type { CheckProgress } from "@/lib/webcheck/types";

interface Props {
  id: string;
  target: string;
  own: number;
  outside: string[];
  initial: CheckProgress | null;
}

const open = (c: CheckProgress | null) => c?.status === "running" || c?.status === "finishing";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function WebCheck({ id, target, own, outside, initial }: Props) {
  const router = useRouter();
  const [check, setCheck] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const running = open(check);
  const checkId = check?.id;
  const stopped = useRef(false);

  // Keeps asking the server to check the next few hosts until it says the check is over.
  useEffect(() => {
    if (!running || !checkId) return;
    let alive = true;
    stopped.current = false;
    void (async () => {
      let failures = 0;
      while (alive) {
        try {
          const res = await fetch("/api/web-check", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ checkId }),
          });
          const body = (await res.json()) as CheckProgress | { error: string };
          if ("error" in body) throw new Error(body.error);
          if (!alive || stopped.current) return;
          failures = 0;
          setProblem(null);
          setCheck(body);
          if (!open(body)) {
            router.refresh();
            return;
          }
          await wait(800);
        } catch {
          if (!alive) return;
          if (++failures >= 6) {
            setProblem("The check keeps failing. What it found so far is saved: reload this page to continue.");
            return;
          }
          await wait(2000 * failures);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [running, checkId, router]);

  if (running && check)
    return (
      <section className="max-w-2xl rounded-2xl border border-line bg-panel/50 p-6" aria-live="polite">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-3xl">{check.status === "finishing" || check.finished === check.total ? "Adding the results…" : "Checking sites…"}</h2>
          <span className="font-mono text-sm text-muted">
            {check.finished} / {check.total}
          </span>
        </div>
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-signal transition-[width] duration-700" style={{ width: `${Math.max(2, (check.finished / Math.max(1, check.total)) * 100)}%` }} />
        </div>
        <p className="mt-3 text-sm text-muted">
          {check.live} answered · {check.screenshots} screenshots. Keep this page open. If you close it the check pauses, and continues when you come back.
        </p>
        <ul className="mt-5 space-y-1.5 font-mono text-xs">
          {check.recent.map((r) => (
            <li key={r.host} className="flex justify-between gap-4">
              <span className="truncate">{r.host}</span>
              <span className={`shrink-0 ${r.live ? "text-signal" : "text-faint"}`}>{r.live ? "answers" : (r.note ?? "no answer")}</span>
            </li>
          ))}
        </ul>
        {problem && <Problem>{problem}</Problem>}
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              stopped.current = true;
              await stopWebCheck(id);
              setCheck({ ...check, status: "stopped" });
              router.refresh();
            })
          }
          className="mt-6 rounded-full border border-line-2 px-4 py-1.5 text-sm hover:border-paper disabled:opacity-60"
        >
          Stop the check
        </button>
      </section>
    );

  return (
    <div className="max-w-2xl space-y-8">
      {check?.status === "done" && (
        <section className="rounded-2xl border border-signal/40 bg-signal/5 p-6">
          <h2 className="font-display text-3xl">Check complete</h2>
          <p className="mt-2 text-sm text-muted">
            {check.total} names checked, {check.live} answered, {check.screenshots} screenshots taken. Everything is on the map.
          </p>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-signal">
            <Link href={`/targets/${id}/findings`} className="hover:underline">Findings →</Link>
            <Link href={`/targets/${id}/screens`} className="hover:underline">Screens →</Link>
            <Link href={`/targets/${id}/map`} className="hover:underline">Map →</Link>
          </div>
        </section>
      )}
      {check?.status === "stopped" && <p className="text-sm text-muted">The last check was stopped after {check.finished} of {check.total} names, and its results were not added.</p>}
      <StartForm id={id} target={target} own={own} outside={outside} again={!!check} />
    </div>
  );
}

function StartForm({ id, target, own, outside, again }: { id: string; target: string; own: number; outside: string[]; again: boolean }) {
  const router = useRouter();
  const [confirmed, setConfirmed] = useState(false);
  const [includeOutside, setIncludeOutside] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const count = own + (includeOutside ? outside.length : 0);

  return (
    <form
      className="space-y-5 rounded-2xl border border-line bg-panel/50 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await startWebCheck(id, { confirmed, includeOutside });
          setError(res.error ?? null);
          if (!res.error) router.refresh();
        });
      }}
    >
      <div>
        <h2 className="font-display text-3xl">{again ? "Run it again" : "Start the web check"}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          This contacts {count} real server name{count === 1 ? "" : "s"} under <b className="font-medium text-paper">{target}</b>. It opens
          public pages the way a visitor would. It never guesses passwords or hidden pages, and never tries to break in.
        </p>
      </div>
      {outside.length > 0 && (
        <label className="flex gap-3 text-sm">
          <input type="checkbox" checked={includeOutside} onChange={(e) => setIncludeOutside(e.target.checked)} className="mt-0.5 size-4 accent-[var(--signal)]" />
          <span>
            Also check {outside.length} name{outside.length === 1 ? "" : "s"} run by other companies
            <span className="mt-1 block font-mono text-xs break-all text-faint">{outside.slice(0, 5).join(", ")}{outside.length > 5 ? `, +${outside.length - 5} more` : ""}</span>
          </span>
        </label>
      )}
      <label className="flex gap-3 text-sm">
        <input type="checkbox" required checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-0.5 size-4 accent-[var(--signal)]" />
        <span>I have permission from the owner of {target} to check these sites.</span>
      </label>
      {error && <Problem>{error}</Problem>}
      <button
        type="submit"
        disabled={pending || !confirmed || count === 0}
        className="rounded-full bg-signal px-6 py-3 text-sm font-medium text-ink transition-transform hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-50"
      >
        {pending ? "Starting…" : `Check ${count} site${count === 1 ? "" : "s"} →`}
      </button>
    </form>
  );
}

const Problem = ({ children }: { children: React.ReactNode }) => (
  <p role="alert" className="mt-4 rounded-xl border border-critical/40 bg-critical/10 px-4 py-3 text-sm text-critical">
    {children}
  </p>
);

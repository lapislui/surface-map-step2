"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import type { Severity } from "@/lib/converter/types";
import { EASE, hostHref, sevColor, shotUrl } from "./ui";

export interface Shot {
  url: string;
  host: string;
  title?: string;
  status?: number;
  screenshot: string;
  isLogin: boolean;
  severity: Severity | null;
}

type Tab = "all" | "issues" | "login";

export function Gallery({ id, shots }: { id: string; shots: Shot[] }) {
  const [tab, setTab] = useState<Tab>("all");
  const [limit, setLimit] = useState(18);

  const filtered = shots.filter((u) => (tab === "issues" ? !!u.severity : tab === "login" ? u.isLogin : true));
  const visible = filtered.slice(0, limit);
  const tabs = (
    [
      ["all", "All", shots.length],
      ["issues", "With issues", shots.filter((u) => u.severity).length],
      ["login", "Login pages", shots.filter((u) => u.isLogin).length],
    ] satisfies [Tab, string, number][]
  ).filter(([key, , n]) => key === "all" || n > 0);

  return (
    <>
      <div className="mb-6 inline-flex rounded-full border border-line p-1">
        {tabs.map(([key, label, n]) => (
          <button
            key={key}
            onClick={() => {
              setTab(key);
              setLimit(18);
            }}
            className="relative rounded-full px-4 py-1.5 text-sm"
          >
            {tab === key && (
              <motion.span layoutId="gallery-tab" className="absolute inset-0 rounded-full bg-paper" transition={{ type: "spring", stiffness: 400, damping: 34 }} />
            )}
            <span className={`relative ${tab === key ? "text-ink" : "text-muted"}`}>
              {label} <span className="font-mono text-xs opacity-60">{n}</span>
            </span>
          </button>
        ))}
      </div>

      <motion.ul layout className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <AnimatePresence mode="popLayout">
          {visible.map((u, i) => (
            <motion.li
              key={u.url}
              layout
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.45, delay: (i % 18) * 0.03, ease: EASE }}
            >
              <Link
                href={hostHref(id, u.host)}
                className="group block overflow-hidden rounded-xl border border-line bg-panel transition-colors hover:border-line-2"
              >
                <div className="relative aspect-[16/10] overflow-hidden bg-ink-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={shotUrl(id, u.screenshot)}
                    alt={`Screenshot of ${u.url}`}
                    loading="lazy"
                    className="size-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.06]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-transparent to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
                  <span className="absolute right-3 bottom-3 translate-y-2 rounded-full bg-signal px-3 py-1 text-xs text-ink opacity-0 transition-all group-hover:translate-y-0 group-hover:opacity-100">
                    Open host →
                  </span>
                  {u.severity && (
                    <span className="absolute top-3 left-3 size-2.5 rounded-full ring-4 ring-ink/60" style={{ background: sevColor(u.severity) }} />
                  )}
                </div>
                <div className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-xs">{u.url.replace(/^https?:\/\//, "")}</p>
                    <p className="mt-0.5 truncate text-xs text-faint">{u.title || "untitled"}</p>
                  </div>
                  {u.isLogin && <span className="rounded-md border border-signal/40 px-1.5 py-0.5 text-[10px] text-signal">login</span>}
                  <span className="font-mono text-xs text-muted">{u.status ?? ""}</span>
                </div>
              </Link>
            </motion.li>
          ))}
        </AnimatePresence>
      </motion.ul>

      {filtered.length > limit && (
        <div className="mt-8 text-center">
          <button
            onClick={() => setLimit((l) => l + 18)}
            className="rounded-full border border-line-2 px-5 py-2.5 text-sm transition-colors hover:border-paper"
          >
            Show more <span className="font-mono text-xs text-faint">{filtered.length - limit} left</span>
          </button>
        </div>
      )}
    </>
  );
}

"use client";

import { AnimatePresence, motion } from "motion/react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  clearStoredApiKeys,
  isApiKeysConfigured,
  loadStoredApiKeys,
  saveStoredApiKeys,
  type UserApiKeys,
} from "@/lib/api-keys";

export const API_KEYS_UPDATED_EVENT = "surface-map:api-keys-updated";
export const OPEN_API_KEYS_EVENT = "surface-map:open-api-keys";

export function ApiKeysNav() {
  const pathname = usePathname();
  const containerRef = useRef<HTMLDivElement>(null);

  const [configured, setConfigured] = useState(false);
  const [hasKeys, setHasKeys] = useState(false);
  const [open, setOpen] = useState(false);
  const [apiKeys, setApiKeys] = useState<UserApiKeys>({ VT_API_KEY: "", GITHUB_TOKEN: "" });
  const [showApiKeys, setShowApiKeys] = useState({ VT_API_KEY: false, GITHUB_TOKEN: false });

  const syncFromStorage = () => {
    const isConf = isApiKeysConfigured();
    setConfigured(isConf);
    const k = loadStoredApiKeys();
    setApiKeys(k);
    setHasKeys(Boolean(k.VT_API_KEY || k.GITHUB_TOKEN));
  };

  useEffect(() => {
    syncFromStorage();
  }, [pathname]);

  useEffect(() => {
    const onUpdated = () => syncFromStorage();
    const onOpen = () => {
      syncFromStorage();
      setOpen(true);
    };
    window.addEventListener(API_KEYS_UPDATED_EVENT, onUpdated);
    window.addEventListener(OPEN_API_KEYS_EVENT, onOpen);
    return () => {
      window.removeEventListener(API_KEYS_UPDATED_EVENT, onUpdated);
      window.removeEventListener(OPEN_API_KEYS_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  if (!configured) return null;

  const handleToggle = () => {
    if (!open) syncFromStorage();
    setOpen((prev) => !prev);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = {
      VT_API_KEY: apiKeys.VT_API_KEY.trim(),
      GITHUB_TOKEN: apiKeys.GITHUB_TOKEN.trim(),
    };
    saveStoredApiKeys(cleaned);
    setHasKeys(Boolean(cleaned.VT_API_KEY || cleaned.GITHUB_TOKEN));
    window.dispatchEvent(new Event(API_KEYS_UPDATED_EVENT));
    setOpen(false);
  };

  const handleClear = () => {
    setApiKeys({ VT_API_KEY: "", GITHUB_TOKEN: "" });
    clearStoredApiKeys();
    setHasKeys(false);
    window.dispatchEvent(new Event(API_KEYS_UPDATED_EVENT));
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        title="API keys"
        aria-label="API keys"
        aria-expanded={open}
        className={`relative inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors cursor-pointer ${
          open
            ? "border-signal bg-panel text-signal"
            : "border-line bg-panel/60 text-muted hover:border-line-2 hover:text-paper"
        }`}
      >
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
          key
        </span>
        {hasKeys && (
          <span
            aria-hidden="true"
            className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-signal ring-2 ring-ink"
          />
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8, scaleY: 0.92 }}
            animate={{ opacity: 1, y: 0, scaleY: 1 }}
            exit={{ opacity: 0, y: -8, scaleY: 0.92 }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            style={{ transformOrigin: "top right" }}
            className="absolute right-0 mt-2 w-80 sm:w-96 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-md shadow-2xl z-50"
          >
            <form onSubmit={handleSave} className="flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-light-outline-variant">
                <div className="flex items-center gap-gutter-xs">
                  <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                    key
                  </span>
                  <h2 className="font-headline text-headline-sm text-light-on-surface">Default API keys</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close API keys"
                  className="p-gutter-xs rounded text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>

              {(
                [
                  {
                    key: "VT_API_KEY",
                    label: "VirusTotal API Key",
                    placeholder: "Enter VT_API_KEY (optional)",
                  },
                  {
                    key: "GITHUB_TOKEN",
                    label: "GitHub Token",
                    placeholder: "Enter GITHUB_TOKEN (optional)",
                  },
                ] as const
              ).map((field) => {
                const visible = showApiKeys[field.key];
                return (
                  <div key={field.key} className="flex flex-col gap-gutter-xs">
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <label
                        htmlFor={`topbar-api-key-${field.key}`}
                        className="font-label text-label-md text-light-on-surface"
                      >
                        {field.label}
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setShowApiKeys((prev) => ({ ...prev, [field.key]: !prev[field.key] }))
                        }
                        className="font-label text-label-sm text-light-on-surface-variant hover:text-light-primary cursor-pointer"
                      >
                        {visible ? "Hide" : "Show"}
                      </button>
                    </div>
                    <input
                      id={`topbar-api-key-${field.key}`}
                      type={visible ? "text" : "password"}
                      value={apiKeys[field.key]}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={field.placeholder}
                      onChange={(e) => setApiKeys((prev) => ({ ...prev, [field.key]: e.target.value }))}
                      className="w-full px-gutter-sm py-gutter-xs rounded border border-light-outline-variant bg-light-surface font-mono text-mono-sm text-light-on-surface focus:border-light-primary focus:ring-light-primary"
                    />
                  </div>
                );
              })}

              <div className="flex items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
                <div>
                  {(apiKeys.VT_API_KEY || apiKeys.GITHUB_TOKEN) && (
                    <button
                      type="button"
                      onClick={handleClear}
                      className="font-label text-label-md text-light-on-surface-variant hover:text-light-error cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-gutter-xs">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="px-gutter-sm py-gutter-xs rounded bg-light-surface-container text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high font-label text-label-md transition-colors cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    className="px-gutter-md py-gutter-xs rounded bg-light-primary text-light-on-primary border border-light-primary hover:opacity-90 font-label text-label-md transition-colors cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

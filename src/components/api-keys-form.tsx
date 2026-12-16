"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  clearStoredApiKeys,
  isApiKeysConfigured,
  loadStoredApiKeys,
  saveStoredApiKeys,
  type UserApiKeys,
} from "@/lib/api-keys";

export function ApiKeysForm() {
  const router = useRouter();
  const [apiKeys, setApiKeys] = useState<UserApiKeys>({ VT_API_KEY: "", GITHUB_TOKEN: "" });
  const [showApiKeys, setShowApiKeys] = useState({ VT_API_KEY: false, GITHUB_TOKEN: false });
  const [alreadyConfigured, setAlreadyConfigured] = useState(false);

  useEffect(() => {
    setApiKeys(loadStoredApiKeys());
    setAlreadyConfigured(isApiKeysConfigured());
  }, []);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveStoredApiKeys({
      VT_API_KEY: apiKeys.VT_API_KEY.trim(),
      GITHUB_TOKEN: apiKeys.GITHUB_TOKEN.trim(),
    });
    router.push("/");
  };

  const handleSkip = () => {
    saveStoredApiKeys({
      VT_API_KEY: apiKeys.VT_API_KEY.trim(),
      GITHUB_TOKEN: apiKeys.GITHUB_TOKEN.trim(),
    });
    router.push("/");
  };

  const handleClear = () => {
    setApiKeys({ VT_API_KEY: "", GITHUB_TOKEN: "" });
    clearStoredApiKeys();
  };

  return (
    <div className="bg-light-surface text-light-on-surface font-body flex-1 flex items-center justify-center p-gutter-lg sm:p-gutter-xl">
      <form
        onSubmit={handleSave}
        className="w-full max-w-2xl bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-xl flex flex-col gap-gutter-lg"
      >
        <header className="flex flex-wrap items-start justify-between gap-gutter-md pb-gutter-md border-b border-light-outline-variant">
          <div className="flex items-start gap-gutter-md">
            <span className="w-10 h-10 rounded-md bg-light-primary/15 border border-light-primary/40 flex items-center justify-center text-light-primary shrink-0">
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                key
              </span>
            </span>
            <div className="flex flex-col gap-gutter-xs">
              <h1 className="font-headline text-headline-lg text-light-on-surface">
                {alreadyConfigured ? "Update default API keys" : "Configure default API keys"}
              </h1>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Saved per user in this browser so you don&apos;t have to re-enter them before each scan.
              </p>
            </div>
          </div>

          {(apiKeys.VT_API_KEY || apiKeys.GITHUB_TOKEN) && (
            <button
              type="button"
              onClick={handleClear}
              className="px-gutter-sm py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container text-light-on-surface-variant hover:text-light-error hover:border-light-error font-label text-label-md transition-colors cursor-pointer"
            >
              Clear saved keys
            </button>
          )}
        </header>

        <div className="flex flex-col gap-gutter-md">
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
                    htmlFor={`default-api-key-${field.key}`}
                    className="font-label text-label-lg text-light-on-surface"
                  >
                    {field.label}{" "}
                    <span className="font-mono text-mono-sm text-light-on-surface-variant">({field.key})</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setShowApiKeys((prev) => ({ ...prev, [field.key]: !prev[field.key] }))
                    }
                    className="font-label text-label-md text-light-on-surface-variant hover:text-light-primary cursor-pointer"
                  >
                    {visible ? "Hide" : "Show"}
                  </button>
                </div>
                <input
                  id={`default-api-key-${field.key}`}
                  type={visible ? "text" : "password"}
                  value={apiKeys[field.key]}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={field.placeholder}
                  onChange={(e) => setApiKeys((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  className="w-full px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface font-mono text-mono-md text-light-on-surface focus:border-light-primary focus:ring-light-primary"
                />
              </div>
            );
          })}
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
          <button
            type="button"
            onClick={handleSkip}
            className="inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-surface-container text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high font-label text-label-lg transition-colors cursor-pointer"
          >
            <span>{alreadyConfigured ? "Back to setup" : "Skip for now"}</span>
          </button>

          <button
            type="submit"
            className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary border border-light-primary hover:opacity-90 font-label text-label-lg transition-colors cursor-pointer"
          >
            <span>Save &amp; continue</span>
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              arrow_forward
            </span>
          </button>
        </footer>
      </form>
    </div>
  );
}

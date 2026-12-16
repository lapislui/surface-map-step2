"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

const API_KEYS_STORAGE_KEY = "surface-map:api-keys";

const DOMAIN_REGEX = /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;
const RUN_NAME_REGEX = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

interface OverviewStage {
  id?: string;
  name?: string;
  status?: string;
  summary?: string;
}

interface OverviewData {
  domain?: string;
  root_domain?: string;
  run_name?: string;
  run?: string;
  status?: string;
  strict_checking?: boolean;
  allowlist?: string[];
  counts?: {
    discovered?: number;
    accepted?: number;
    resolved?: number;
    ips?: number;
  };
  stages?: OverviewStage[];
}

interface HostRecord {
  hostname?: string;
  scope?: string;
  sources?: string[] | string;
  dns_state?: string;
  tls?: string;
}

interface InfraRecord {
  ip?: string;
  provider?: string;
  cname_targets?: string[] | string;
  hosts?: string[] | string;
}

type HostFilter = "all" | "accepted" | "excluded" | "resolved";
type SortCol = "hostname" | "scope" | "dns_state";

function parseLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
}

function StatusPill({ text, tone }: { text: string; tone: "success" | "info" | "warning" | "error" | "neutral" }) {
  let cls = "bg-light-surface-container text-light-on-surface-variant";
  if (tone === "success") cls = "bg-success-container text-on-success-container";
  else if (tone === "info") cls = "bg-info-container text-on-info-container";
  else if (tone === "warning") cls = "bg-warning-container text-on-warning-container";
  else if (tone === "error") cls = "bg-light-error-container text-light-on-error-container";

  return (
    <span className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-sm font-label text-label-md ${cls}`}>
      {text}
    </span>
  );
}

export function SetupWizard({ availableTargets }: { availableTargets: string[] }) {
  const router = useRouter();
  const savedRunInputRef = useRef<HTMLInputElement>(null);

  const [view, setView] = useState<"setup" | "results">("setup");
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [domain, setDomain] = useState("");
  const [scopeDisplay, setScopeDisplay] = useState("No scope loaded yet.");
  const [scopeStatus, setScopeStatus] = useState<"none" | "invalid" | "valid">("none");
  const [scopeError, setScopeError] = useState("");

  const [strictChecking, setStrictChecking] = useState(false);
  const [allowlist, setAllowlist] = useState<string[]>([]);
  const [allowlistError, setAllowlistError] = useState("");

  const [runName, setRunName] = useState("demo-01");
  const [runNameError, setRunNameError] = useState("");

  const [apiKeys, setApiKeys] = useState({
    VT_API_KEY: "",
    GITHUB_TOKEN: "",
  });
  const [showApiKeys, setShowApiKeys] = useState({
    VT_API_KEY: false,
    GITHUB_TOKEN: false,
  });
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState("");

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(API_KEYS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<typeof apiKeys>;
      setApiKeys({
        VT_API_KEY: typeof parsed.VT_API_KEY === "string" ? parsed.VT_API_KEY : "",
        GITHUB_TOKEN: typeof parsed.GITHUB_TOKEN === "string" ? parsed.GITHUB_TOKEN : "",
      });
    } catch {
      // Ignore malformed localStorage entries
    }
  }, []);

  const updateApiKey = (key: "VT_API_KEY" | "GITHUB_TOKEN", value: string) => {
    setApiKeys((prev) => {
      const next = { ...prev, [key]: value };
      try {
        window.localStorage.setItem(API_KEYS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const clearSavedApiKeys = () => {
    const empty = { VT_API_KEY: "", GITHUB_TOKEN: "" };
    setApiKeys(empty);
    try {
      window.localStorage.removeItem(API_KEYS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const [runOrigin, setRunOrigin] = useState<"simulated" | "saved">("simulated");
  const [savedFolderLabel, setSavedFolderLabel] = useState("");
  const [savedRunError, setSavedRunError] = useState("");

  const [activeTab, setActiveTab] = useState<0 | 1 | 2>(0);
  const [hostsSearch, setHostsSearch] = useState("");
  const [hostFilter, setHostFilter] = useState<HostFilter>("all");
  const [hostSort, setHostSort] = useState<{ col: SortCol; dir: "asc" | "desc" }>({ col: "hostname", dir: "asc" });
  const [infraSearch, setInfraSearch] = useState("");

  const [results, setResults] = useState<{
    overview: OverviewData | null;
    hosts: HostRecord[];
    infrastructure: InfraRecord[];
  }>({ overview: null, hosts: [], infrastructure: [] });

  const handleScopeFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const lines = parseLines(String(reader.result || ""));
      const raw = lines.length === 0 ? "" : lines[0];
      const cleaned = raw.trim().toLowerCase();
      if (!DOMAIN_REGEX.test(cleaned)) {
        setDomain("");
        setScopeDisplay(raw ? `${raw} (invalid domain format)` : "No valid domain found in file.");
        setScopeStatus("invalid");
        setScopeError("Provide a scope.txt with one valid root domain (for example, example.test).");
        return;
      }
      setDomain(cleaned);
      setScopeDisplay(cleaned);
      setScopeStatus("valid");
      setScopeError("");
    };
    reader.readAsText(file);
  };

  const handleSavedRunFolder = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setSavedRunError("");
    if (files.length === 0) return;

    const required = ["overview.json", "hosts.json", "infrastructure.json"];
    const found: Record<string, File> = {};
    for (const f of files) {
      if (required.includes(f.name) && !found[f.name]) found[f.name] = f;
    }
    const missing = required.filter((name) => !found[name]);
    if (missing.length > 0) {
      setSavedRunError(
        `Missing required file(s): ${missing.join(", ")}. Select a results/<run-name>/screen/ folder containing overview.json, hosts.json, and infrastructure.json.`
      );
      if (savedRunInputRef.current) savedRunInputRef.current.value = "";
      return;
    }

    try {
      const [overviewRaw, hostsRaw, infraRaw] = await Promise.all([
        found["overview.json"].text(),
        found["hosts.json"].text(),
        found["infrastructure.json"].text(),
      ]);
      const overview = JSON.parse(overviewRaw) as OverviewData;
      const hostsJson = JSON.parse(hostsRaw);
      const infraJson = JSON.parse(infraRaw);
      const hostsArr: HostRecord[] = Array.isArray(hostsJson) ? hostsJson : hostsJson.hosts || [];
      const infraArr: InfraRecord[] = Array.isArray(infraJson)
        ? infraJson
        : infraJson.records || infraJson.infrastructure || [];
      const relPath = (found["overview.json"] as File & { webkitRelativePath?: string }).webkitRelativePath || "";
      const folderLabel = relPath ? `${relPath.replace(/\/overview\.json$/, "")}/` : "local-screen/";

      setRunOrigin("saved");
      setDomain(overview.domain || overview.root_domain || "Unknown domain");
      setRunName(overview.run_name || overview.run || folderLabel.replace(/\/$/, ""));
      setStrictChecking(Boolean(overview.strict_checking));
      setAllowlist(Array.isArray(overview.allowlist) ? overview.allowlist : []);
      setSavedFolderLabel(folderLabel);
      setResults({ overview, hosts: hostsArr, infrastructure: infraArr });
      setHostsSearch("");
      setInfraSearch("");
      setHostFilter("all");
      setActiveTab(0);
      setView("results");
    } catch (err) {
      setSavedRunError(
        `Failed to parse JSON from the selected folder: ${err instanceof Error ? err.message : "Invalid JSON"}`
      );
    } finally {
      if (savedRunInputRef.current) savedRunInputRef.current.value = "";
    }
  };

  const handleInscopeFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const lines = parseLines(String(reader.result || ""))
        .map((h) => h.toLowerCase())
        .filter((h) => DOMAIN_REGEX.test(h));
      if (lines.length === 0) {
        setAllowlist([]);
        setAllowlistError("No valid hostnames found in inscope.txt.");
      } else {
        setAllowlist(Array.from(new Set(lines)));
        setAllowlistError("");
      }
    };
    reader.readAsText(file);
  };

  const handleRunNameChange = (val: string) => {
    setRunName(val);
    if (!RUN_NAME_REGEX.test(val)) {
      setRunNameError(
        "Run name must be 1–64 characters, start with a letter or digit, and contain only letters, digits, dots, underscores, or hyphens."
      );
    } else {
      setRunNameError("");
    }
  };

  const handleStartDemoRun = async () => {
    setIsStarting(true);
    setStartError("");
    try {
      const res = await fetch("/api/run-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          domain,
          strictChecking,
          allowlist,
          runName,
          apiKeys,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Failed to save config.json");
      }
      const targetId = availableTargets.includes(domain)
        ? domain
        : availableTargets[0] ?? "gujaratuniversity.ac.in";
      router.push(`/targets/${encodeURIComponent(targetId)}`);
    } catch (err) {
      setStartError(err instanceof Error ? err.message : "Failed to save config.json");
      setIsStarting(false);
    }
  };

  const resetToSetup = () => {
    setStep(1);
    setRunOrigin("simulated");
    setSavedRunError("");
    setView("setup");
  };

  const filteredHosts = useMemo(() => {
    const query = hostsSearch.trim().toLowerCase();
    const list = results.hosts.filter((h) => {
      const scopeLow = (h.scope || "").toLowerCase();
      const dnsLow = (h.dns_state || "").toLowerCase();
      if (hostFilter === "accepted" && scopeLow !== "accepted") return false;
      if (hostFilter === "excluded" && scopeLow !== "excluded") return false;
      if (hostFilter === "resolved" && dnsLow !== "resolved") return false;
      if (!query) return true;
      return [
        h.hostname || "",
        h.scope || "",
        Array.isArray(h.sources) ? h.sources.join(" ") : h.sources || "",
        h.dns_state || "",
        h.tls || "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(query);
    });

    const { col, dir } = hostSort;
    return [...list].sort((a, b) => {
      const va = String(a[col] || "").toLowerCase();
      const vb = String(b[col] || "").toLowerCase();
      if (va < vb) return dir === "asc" ? -1 : 1;
      if (va > vb) return dir === "asc" ? 1 : -1;
      return 0;
    });
  }, [results.hosts, hostsSearch, hostFilter, hostSort]);

  const filteredInfra = useMemo(() => {
    const query = infraSearch.trim().toLowerCase();
    return results.infrastructure.filter((r) => {
      if (!query) return true;
      return [
        r.ip || "",
        r.provider || "",
        Array.isArray(r.cname_targets) ? r.cname_targets.join(" ") : r.cname_targets || "",
        Array.isArray(r.hosts) ? r.hosts.join(" ") : r.hosts || "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
  }, [results.infrastructure, infraSearch]);

  const ov = results.overview || {};
  const counts = ov.counts || {
    discovered: results.hosts.length,
    accepted: results.hosts.filter((h) => (h.scope || "").toLowerCase() === "accepted").length,
    resolved: results.hosts.filter((h) => (h.dns_state || "").toLowerCase() === "resolved").length,
    ips: results.infrastructure.length,
  };

  const stepLabels = ["Select scope", "Strict checking", "Output folder", "API keys", "Review & start"];

  return (
    <div className="bg-light-surface text-light-on-surface font-body flex-1 flex flex-col lg:flex-row">
      {/* Left Persistent Command Rail */}
      <aside className="lg:w-80 shrink-0 bg-light-surface-container-lowest border-b lg:border-b-0 lg:border-r border-light-outline-variant flex flex-col justify-between p-gutter-lg gap-gutter-lg">
        <div className="flex flex-col gap-gutter-lg">
          {/* Brand Header */}
          <header className="flex flex-col gap-gutter-sm pb-gutter-md border-b border-light-outline-variant">
            <div className="flex items-center justify-between gap-gutter-sm">
              <div className="flex items-center gap-gutter-sm">
                <span className="w-9 h-9 rounded-md bg-light-primary/15 border border-light-primary/40 flex items-center justify-center text-light-primary shrink-0">
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                    radar
                  </span>
                </span>
                <span className="font-headline text-headline-sm text-light-on-surface">Project Vision</span>
              </div>
              <span className="font-label text-label-md px-gutter-sm py-gutter-xs rounded-sm bg-light-primary-container text-light-on-primary-container border border-light-primary/30">
                {view === "setup" ? "Interactive setup" : runOrigin === "saved" ? "Saved run" : "Simulated demo"}
              </span>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Scope &amp; infrastructure reconnaissance console
            </p>
          </header>

          {/* Vertical Step Timeline */}
          <nav aria-label="Setup steps" className="flex flex-col gap-gutter-sm">
            <ol className="flex flex-col gap-gutter-sm">
              {stepLabels.map((label, idx) => {
                const num = (idx + 1) as 1 | 2 | 3 | 4 | 5;
                const isCurrent = num === step;
                const isDone = num < step;
                return (
                  <li
                    key={num}
                    className={
                      isCurrent
                        ? "flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-md bg-light-primary/15 border border-light-primary/40 text-light-on-surface"
                        : isDone
                          ? "flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-md border border-light-outline-variant text-light-on-surface"
                          : "flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-md border border-transparent text-light-on-surface-variant"
                    }
                  >
                    <span
                      className={
                        isCurrent
                          ? "w-6 h-6 rounded-full bg-light-primary text-light-on-primary font-label text-label-md inline-flex items-center justify-center shrink-0 tabular-nums"
                          : isDone
                            ? "w-6 h-6 rounded-full bg-success text-on-success font-label text-label-md inline-flex items-center justify-center shrink-0 tabular-nums"
                            : "w-6 h-6 rounded-full bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant font-label text-label-md inline-flex items-center justify-center shrink-0 tabular-nums"
                      }
                    >
                      {num}
                    </span>
                    <span className="font-label text-label-md">{label}</span>
                  </li>
                );
              })}
            </ol>
          </nav>
        </div>

        {/* Rail Footer Action */}
        <div className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-sm">
          {view === "results" && (
            <button
              type="button"
              onClick={resetToSetup}
              className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md hover:opacity-90 transition-colors cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                add
              </span>
              <span>New run</span>
            </button>
          )}
        </div>
      </aside>

      {/* Right Main Workspace */}
      <main className="flex-1 w-full p-gutter-lg sm:p-gutter-xl flex flex-col gap-gutter-lg overflow-x-hidden">
        {/* Compact Run Summary Bar */}
        {view === "results" && (
          <section
            aria-label="Active run configuration"
            className="bg-light-surface-container-low border border-light-outline-variant rounded-md px-gutter-md py-gutter-sm flex flex-wrap items-center justify-between gap-gutter-md"
          >
            <div className="flex flex-wrap items-center gap-x-gutter-lg gap-y-gutter-xs">
              <div className="flex items-center gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">Scope:</span>
                <span className="font-mono text-mono-sm text-light-on-surface">{domain || "—"}</span>
              </div>
              <div className="flex items-center gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">Strict allowlist:</span>
                <span className="font-mono text-mono-sm text-light-on-surface">
                  {strictChecking
                    ? `${allowlist.length} entries (${allowlist.slice(0, 2).join(", ")}${allowlist.length > 2 ? ", ..." : ""})`
                    : "Disabled"}
                </span>
              </div>
              <div className="flex items-center gap-gutter-xs">
                <span className="font-label text-label-md text-light-on-surface-variant">Run:</span>
                <span className="font-mono text-mono-sm text-light-on-surface">{runName || "—"}</span>
              </div>
            </div>
            <span
              className={
                runOrigin === "saved"
                  ? "font-label text-label-md px-gutter-sm py-gutter-xs rounded-sm bg-light-secondary-container text-light-on-secondary-container"
                  : "font-label text-label-md px-gutter-sm py-gutter-xs rounded-sm bg-info-container text-on-info-container"
              }
            >
              {runOrigin === "saved" ? "Saved run (local)" : "Simulated demo"}
            </span>
          </section>
        )}

        {/* VIEW 1: RUN SETUP WIZARD (Steps 1-4) */}
        {view === "setup" && (
          <section className="flex-1 flex flex-col gap-gutter-lg">
            {/* STEP 1 */}
            {step === 1 && (
              <article className="flex-1 flex flex-col justify-between gap-gutter-lg">
                <header className="flex flex-col gap-gutter-xs pb-gutter-md border-b border-light-outline-variant">
                  <h1 className="font-headline text-headline-lg text-light-on-surface">1. Select scope</h1>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    Choose a <span className="font-mono text-mono-sm text-light-primary">scope.txt</span> file containing
                    one root domain.
                  </p>
                </header>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg flex-1">
                  {/* Left 7 cols */}
                  <div className="lg:col-span-7 bg-light-surface-container-lowest border-2 border-dashed border-light-outline hover:border-light-primary rounded-lg p-gutter-xl flex flex-col items-start justify-between gap-gutter-lg transition-colors">
                    <div className="flex flex-col gap-gutter-sm">
                      <span className="w-12 h-12 rounded-md bg-light-surface-container flex items-center justify-center text-light-primary border border-light-outline-variant">
                        <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                          upload_file
                        </span>
                      </span>
                      <span className="font-headline text-headline-sm text-light-on-surface">Load scope.txt</span>
                      <p className="font-body text-body-sm text-light-on-surface-variant max-w-md">
                        Reads the first non-comment domain from your local text file.
                      </p>
                    </div>
                    <div>
                      <input
                        id="scope-file-input"
                        type="file"
                        accept=".txt,text/plain"
                        className="sr-only"
                        onChange={handleScopeFile}
                      />
                      <label
                        htmlFor="scope-file-input"
                        className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-surface-container text-light-on-surface border border-light-outline hover:border-light-primary hover:text-light-primary cursor-pointer font-label text-label-lg transition-colors"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                          upload_file
                        </span>
                        <span>Choose scope.txt</span>
                      </label>
                    </div>
                  </div>

                  {/* Right 5 cols */}
                  <div className="lg:col-span-5 flex flex-col gap-gutter-md">
                    <div className="flex-1 bg-light-surface-container-low border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col justify-between gap-gutter-md">
                      <div className="flex items-center justify-between gap-gutter-sm">
                        <span className="font-label text-label-md text-light-on-surface-variant">
                          Root domain read from scope
                        </span>
                        <span
                          className={
                            scopeStatus === "valid"
                              ? "font-label text-label-md px-gutter-sm py-gutter-xs rounded-sm bg-success-container text-on-success-container"
                              : scopeStatus === "invalid"
                                ? "font-label text-label-md px-gutter-sm py-gutter-xs rounded-sm bg-light-error-container text-light-on-error-container"
                                : "font-label text-label-md px-gutter-sm py-gutter-xs rounded-sm bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant"
                          }
                        >
                          {scopeStatus === "valid"
                            ? "Confirmed from file"
                            : scopeStatus === "invalid"
                              ? "Invalid"
                              : "Not selected"}
                        </span>
                      </div>
                      <p className="font-mono text-mono-md text-light-primary bg-light-surface p-gutter-md rounded border border-light-outline-variant">
                        {scopeDisplay}
                      </p>
                      {scopeError && (
                        <p className="font-body text-body-sm text-light-error" role="alert">
                          {scopeError}
                        </p>
                      )}
                    </div>

                    <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-sm">
                      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                        <input
                          ref={savedRunInputRef}
                          id="saved-run-input"
                          type="file"
                          webkitdirectory=""
                          multiple
                          className="sr-only"
                          onChange={handleSavedRunFolder}
                        />
                        <label
                          htmlFor="saved-run-input"
                          className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-surface-container text-light-on-surface border border-light-outline-variant hover:border-light-secondary cursor-pointer font-label text-label-lg transition-colors"
                        >
                          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                            folder_open
                          </span>
                          <span>Open saved run</span>
                        </label>
                      </div>
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        Select <span className="font-mono text-mono-sm text-info">results/&lt;run-name&gt;/screen/</span>
                      </span>
                    </div>
                  </div>
                </div>

                {savedRunError && (
                  <div
                    role="alert"
                    className="bg-light-error-container text-light-on-error-container border border-light-error rounded p-gutter-md flex items-start justify-between gap-gutter-md"
                  >
                    <div className="flex items-start gap-gutter-sm">
                      <span className="material-symbols-outlined text-[20px] shrink-0" aria-hidden="true">
                        error
                      </span>
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-lg">Could not open saved run</span>
                        <p className="font-body text-body-sm">{savedRunError}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Dismiss error"
                      onClick={() => setSavedRunError("")}
                      className="p-gutter-xs rounded hover:bg-light-surface-container-lowest cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        close
                      </span>
                    </button>
                  </div>
                )}

                <footer className="flex items-center justify-end gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
                  <button
                    type="button"
                    disabled={!domain}
                    onClick={() => domain && setStep(2)}
                    className="inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-gutter-sm rounded bg-light-primary text-light-on-primary border border-light-primary hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed font-label text-label-lg transition-colors cursor-pointer"
                  >
                    <span>Continue</span>
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      arrow_forward
                    </span>
                  </button>
                </footer>
              </article>
            )}

            {/* STEP 2 */}
            {step === 2 && (
              <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-lg">
                <header className="flex flex-col gap-gutter-xs">
                  <h1 className="font-headline text-headline-lg text-light-on-surface">
                    2. Set strict hostname checking
                  </h1>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    When enabled, only hostnames listed in <span className="font-mono text-mono-sm">inscope.txt</span> are
                    accepted into DNS validation and infrastructure mapping.
                  </p>
                </header>

                <fieldset className="flex flex-col gap-gutter-sm">
                  <legend className="font-headline text-headline-sm text-light-on-surface mb-gutter-xs">
                    Enable strict hostname checking?
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                    <label className="flex items-start gap-gutter-sm p-gutter-md rounded-md border border-light-outline-variant bg-light-surface-container-low cursor-pointer hover:border-light-primary transition-colors">
                      <input
                        type="radio"
                        name="strict-checking"
                        value="no"
                        checked={!strictChecking}
                        onChange={() => setStrictChecking(false)}
                        className="mt-1 text-light-primary focus:ring-light-primary bg-light-surface border-light-outline"
                      />
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-lg text-light-on-surface">No (Default)</span>
                        <span className="font-body text-body-sm text-light-on-surface-variant">
                          Accept all discovered hostnames under the root domain.
                        </span>
                      </div>
                    </label>

                    <label className="flex items-start gap-gutter-sm p-gutter-md rounded-md border border-light-outline-variant bg-light-surface-container-low cursor-pointer hover:border-light-primary transition-colors">
                      <input
                        type="radio"
                        name="strict-checking"
                        value="yes"
                        checked={strictChecking}
                        onChange={() => setStrictChecking(true)}
                        className="mt-1 text-light-primary focus:ring-light-primary bg-light-surface border-light-outline"
                      />
                      <div className="flex flex-col gap-gutter-xs">
                        <span className="font-label text-label-lg text-light-on-surface">Yes — use allowlist</span>
                        <span className="font-body text-body-sm text-light-on-surface-variant">
                          Restrict accepted hostnames to exact entries in inscope.txt.
                        </span>
                      </div>
                    </label>
                  </div>
                </fieldset>

                {strictChecking && (
                  <div className="border border-light-outline-variant rounded-md p-gutter-md bg-light-surface-container-low flex flex-col gap-gutter-md">
                    <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                      <span className="font-headline text-headline-sm text-light-on-surface">
                        Allowlist entries (<span className="font-mono text-mono-sm">inscope.txt</span>)
                      </span>
                      <div className="flex flex-wrap items-center gap-gutter-sm">
                        <input
                          id="inscope-file-input"
                          type="file"
                          accept=".txt,text/plain"
                          className="sr-only"
                          onChange={handleInscopeFile}
                        />
                        <label
                          htmlFor="inscope-file-input"
                          className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded bg-light-surface-container text-light-on-surface border border-light-outline-variant hover:border-light-primary cursor-pointer font-label text-label-md transition-colors"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                            upload_file
                          </span>
                          <span>Choose inscope.txt</span>
                        </label>
                      </div>
                    </div>

                    <div className="bg-light-surface border border-light-outline-variant rounded p-gutter-md">
                      {allowlist.length === 0 ? (
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          No allowlist entries loaded. Choose <span className="font-mono text-mono-sm">inscope.txt</span>.
                        </p>
                      ) : (
                        <ul className="flex flex-col gap-gutter-xs font-mono text-mono-sm text-light-on-surface">
                          {allowlist.map((entry) => (
                            <li
                              key={entry}
                              className="px-gutter-sm py-gutter-xs bg-light-surface-container-low rounded-sm border border-light-outline-variant"
                            >
                              {entry}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    {allowlistError && (
                      <p role="alert" className="font-body text-body-sm text-light-error">
                        {allowlistError}
                      </p>
                    )}
                  </div>
                )}

                <footer className="flex items-center justify-between gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-surface-container text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high font-label text-label-lg transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      arrow_back
                    </span>
                    <span>Back</span>
                  </button>

                  <button
                    type="button"
                    disabled={strictChecking && allowlist.length === 0}
                    onClick={() => setStep(3)}
                    className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary border border-light-primary hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed font-label text-label-lg transition-colors cursor-pointer"
                  >
                    <span>Continue</span>
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      arrow_forward
                    </span>
                  </button>
                </footer>
              </article>
            )}

            {/* STEP 3 */}
            {step === 3 && (
              <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-lg">
                <header className="flex flex-col gap-gutter-xs">
                  <h1 className="font-headline text-headline-lg text-light-on-surface">3. Name the output folder</h1>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    Specify a run name to store stage artifacts and JSON outputs.
                  </p>
                </header>

                <div className="flex flex-col gap-gutter-md max-w-lg">
                  <div className="flex flex-col gap-gutter-xs">
                    <label htmlFor="run-name-input" className="font-label text-label-lg text-light-on-surface">
                      Run name
                    </label>
                    <input
                      id="run-name-input"
                      type="text"
                      value={runName}
                      maxLength={64}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(e) => handleRunNameChange(e.target.value)}
                      className="w-full px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface font-mono text-mono-md text-light-on-surface focus:border-light-primary focus:ring-light-primary"
                    />
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Up to 64 characters. Must start with a letter or digit, followed by letters, digits, dots,
                      underscores, or hyphens.
                    </p>
                    {runNameError && (
                      <p role="alert" className="font-body text-body-sm text-light-error">
                        {runNameError}
                      </p>
                    )}
                  </div>

                  <div className="bg-light-surface-container-low border border-light-outline-variant rounded p-gutter-md flex flex-col gap-gutter-xs">
                    <span className="font-label text-label-md text-light-on-surface-variant">Resulting output path</span>
                    <code className="font-mono text-mono-md text-light-primary">
                      results/{runName || "<run-name>"}/
                    </code>
                  </div>
                </div>

                <footer className="flex items-center justify-between gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-surface-container text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high font-label text-label-lg transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      arrow_back
                    </span>
                    <span>Back</span>
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(runNameError) || !RUN_NAME_REGEX.test(runName)}
                    onClick={() => setStep(4)}
                    className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary border border-light-primary hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed font-label text-label-lg transition-colors cursor-pointer"
                  >
                    <span>Continue</span>
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      arrow_forward
                    </span>
                  </button>
                </footer>
              </article>
            )}

            {/* STEP 4: API KEYS */}
            {step === 4 && (
              <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-lg">
                <header className="flex flex-wrap items-start justify-between gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <h1 className="font-headline text-headline-lg text-light-on-surface">4. Default API keys</h1>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      Saved per user in this browser so you don&apos;t have to re-enter them for future runs, and applied to{" "}
                      <span className="font-mono text-mono-sm text-light-primary">results/{runName}/config.json</span>.
                    </p>
                  </div>
                  {(apiKeys.VT_API_KEY || apiKeys.GITHUB_TOKEN) && (
                    <button
                      type="button"
                      onClick={clearSavedApiKeys}
                      className="px-gutter-sm py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container text-light-on-surface-variant hover:text-light-error hover:border-light-error font-label text-label-md transition-colors cursor-pointer"
                    >
                      Clear saved keys
                    </button>
                  )}
                </header>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
                  <div className="lg:col-span-7 flex flex-col gap-gutter-md">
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
                              htmlFor={`api-key-${field.key}`}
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
                            id={`api-key-${field.key}`}
                            type={visible ? "text" : "password"}
                            value={apiKeys[field.key]}
                            autoComplete="off"
                            spellCheck={false}
                            placeholder={field.placeholder}
                            onChange={(e) => updateApiKey(field.key, e.target.value)}
                            className="w-full px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface font-mono text-mono-md text-light-on-surface focus:border-light-primary focus:ring-light-primary"
                          />
                        </div>
                      );
                    })}
                  </div>

                  <aside className="lg:col-span-5 bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-sm">
                    <div className="flex items-center justify-between gap-gutter-xs">
                      <span className="font-headline text-headline-sm text-light-on-surface">config.json preview</span>
                      <span className="font-mono text-mono-sm text-light-primary">
                        results/{runName}/config.json
                      </span>
                    </div>
                    <pre className="bg-light-surface border border-light-outline-variant rounded p-gutter-md font-mono text-mono-sm text-light-on-surface-variant overflow-x-auto">
                      {JSON.stringify(
                        {
                          api_keys: {
                            VT_API_KEY: apiKeys.VT_API_KEY ? "••••••••" : "",
                            GITHUB_TOKEN: apiKeys.GITHUB_TOKEN ? "••••••••" : "",
                          },
                        },
                        null,
                        2
                      )}
                    </pre>
                  </aside>
                </div>

                <footer className="flex items-center justify-between gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-surface-container text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high font-label text-label-lg transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      arrow_back
                    </span>
                    <span>Back</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setStep(5)}
                    className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary border border-light-primary hover:opacity-90 font-label text-label-lg transition-colors cursor-pointer"
                  >
                    <span>Continue</span>
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      arrow_forward
                    </span>
                  </button>
                </footer>
              </article>
            )}

            {/* STEP 5 */}
            {step === 5 && (
              <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-gutter-lg flex flex-col gap-gutter-lg">
                <header className="flex flex-col gap-gutter-xs">
                  <h1 className="font-headline text-headline-lg text-light-on-surface">5. Review and start</h1>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    Confirm your run configuration before writing{" "}
                    <span className="font-mono text-mono-sm text-light-primary">config.json</span> and starting the
                    simulated execution.
                  </p>
                </header>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-md">
                  <div className="lg:col-span-2 bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-md">
                    <h2 className="font-headline text-headline-sm text-light-on-surface">Run configuration</h2>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                      <div className="flex flex-col gap-gutter-xs">
                        <dt className="font-label text-label-md text-light-on-surface-variant">Root domain</dt>
                        <dd className="font-mono text-mono-md text-light-on-surface">{domain}</dd>
                      </div>
                      <div className="flex flex-col gap-gutter-xs">
                        <dt className="font-label text-label-md text-light-on-surface-variant">
                          Strict hostname checking
                        </dt>
                        <dd className="font-body text-body-md text-light-on-surface">
                          {strictChecking ? "Yes (allowlist enforced)" : "No (all subdomains accepted)"}
                        </dd>
                      </div>
                      <div className="flex flex-col gap-gutter-xs">
                        <dt className="font-label text-label-md text-light-on-surface-variant">Destination folder</dt>
                        <dd className="font-mono text-mono-md text-light-on-surface">results/{runName}/</dd>
                      </div>
                      <div className="flex flex-col gap-gutter-xs">
                        <dt className="font-label text-label-md text-light-on-surface-variant">API keys</dt>
                        <dd className="font-mono text-mono-sm text-light-on-surface">
                          {(["VT_API_KEY", "GITHUB_TOKEN"] as const)
                            .filter((k) => apiKeys[k].trim().length > 0)
                            .join(", ") || "None configured"}
                        </dd>
                      </div>
                      {strictChecking && (
                        <div className="flex flex-col gap-gutter-xs sm:col-span-2">
                          <dt className="font-label text-label-md text-light-on-surface-variant">Allowlist entries</dt>
                          <dd className="font-mono text-mono-sm text-light-on-surface">{allowlist.join(", ")}</dd>
                        </div>
                      )}
                    </dl>
                  </div>

                  <aside className="bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-sm">
                    <div className="flex items-center justify-between gap-gutter-xs">
                      <h2 className="font-headline text-headline-sm text-light-on-surface">Preflight</h2>
                      <span className="font-label text-label-md px-gutter-sm py-gutter-xs rounded-sm bg-info-container text-on-info-container">
                        Simulated checks
                      </span>
                    </div>
                    <ul className="flex flex-col gap-gutter-sm text-body-sm">
                      {["Scope configuration", "Passive discovery", "DNS resolver", "TLS & IP mapper"].map((item) => (
                        <li key={item} className="flex items-center justify-between gap-gutter-sm">
                          <span className="text-light-on-surface">{item}</span>
                          <span className="font-label text-label-md text-success">Ready</span>
                        </li>
                      ))}
                    </ul>
                  </aside>
                </div>

                {startError && (
                  <p role="alert" className="font-body text-body-sm text-light-error">
                    {startError}
                  </p>
                )}

                <footer className="flex items-center justify-between gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
                  <button
                    type="button"
                    disabled={isStarting}
                    onClick={() => setStep(4)}
                    className="inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-surface-container text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-high disabled:opacity-40 font-label text-label-lg transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      arrow_back
                    </span>
                    <span>Back</span>
                  </button>

                  <button
                    type="button"
                    disabled={isStarting}
                    onClick={handleStartDemoRun}
                    className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary border border-light-primary hover:opacity-90 disabled:opacity-60 font-label text-label-lg transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      play_arrow
                    </span>
                    <span>{isStarting ? "Saving config..." : "Start demo run"}</span>
                  </button>
                </footer>
              </article>
            )}
          </section>
        )}

        {/* VIEW 2: RESULTS EXPLORER (Saved Run) */}
        {view === "results" && (
          <section className="flex flex-col gap-gutter-lg">
            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  <h1 className="font-headline text-headline-lg text-light-on-surface">Run results</h1>
                  <span
                    className={
                      runOrigin === "saved"
                        ? "font-label text-label-md px-gutter-sm py-gutter-xs rounded-sm bg-light-secondary-container text-light-on-secondary-container"
                        : "font-label text-label-md px-gutter-sm py-gutter-xs rounded-sm bg-info-container text-on-info-container"
                    }
                  >
                    {runOrigin === "saved" ? "Saved run (local files)" : "Simulated demo"}
                  </span>
                </div>
                <p className="font-mono text-mono-sm text-light-on-surface-variant">
                  {runOrigin === "saved" ? savedFolderLabel || `results/${runName}/screen/` : `results/${runName}/screen/`}
                </p>
              </div>

              <button
                type="button"
                onClick={resetToSetup}
                className="inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary border border-light-primary hover:opacity-90 font-label text-label-lg transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  add
                </span>
                <span>New run</span>
              </button>
            </div>

            <div className="flex flex-col gap-gutter-md">
              <div
                role="tablist"
                aria-label="Results sections"
                className="flex items-center gap-gutter-sm border-b border-light-outline-variant overflow-x-auto"
              >
                {(["Overview", "Hosts", "Infrastructure"] as const).map((tabLabel, idx) => {
                  const active = activeTab === idx;
                  return (
                    <button
                      key={tabLabel}
                      role="tab"
                      aria-selected={active}
                      tabIndex={active ? 0 : -1}
                      onClick={() => setActiveTab(idx as 0 | 1 | 2)}
                      className={
                        active
                          ? "px-gutter-md py-gutter-sm border-b-2 border-light-primary text-light-primary font-label text-label-lg whitespace-nowrap transition-colors cursor-pointer"
                          : "px-gutter-md py-gutter-sm border-b-2 border-transparent text-light-on-surface-variant hover:text-light-on-surface font-label text-label-lg whitespace-nowrap transition-colors cursor-pointer"
                      }
                    >
                      <span>{tabLabel}</span>
                    </button>
                  );
                })}
              </div>

              {/* Overview Tab */}
              {activeTab === 0 && (
                <div role="tabpanel" className="flex flex-col gap-gutter-md">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
                    {[
                      { label: "Discovered hosts", value: counts.discovered ?? results.hosts.length },
                      { label: "Accepted in scope", value: counts.accepted ?? 0 },
                      { label: "Resolved via DNS", value: counts.resolved ?? 0 },
                      { label: "Mapped IP addresses", value: counts.ips ?? results.infrastructure.length },
                    ].map((m) => (
                      <div
                        key={m.label}
                        className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-xs"
                      >
                        <span className="font-label text-label-md text-light-on-surface-variant">{m.label}</span>
                        <span className="font-headline text-headline-lg text-light-primary tabular-nums">{m.value}</span>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-md">
                    <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
                      <h2 className="font-headline text-headline-sm text-light-on-surface">Run metadata</h2>
                      <dl className="flex flex-col gap-gutter-sm">
                        {[
                          { k: "Root domain", v: ov.domain || domain, mono: true },
                          { k: "Run status", v: ov.status || "Completed", mono: false },
                          { k: "Strict checking", v: ov.strict_checking ? "Enabled" : "Disabled", mono: false },
                          { k: "Run name", v: ov.run_name || runName, mono: true },
                        ].map((r) => (
                          <div
                            key={r.k}
                            className="flex items-center justify-between gap-gutter-sm py-gutter-xs border-b border-light-outline-variant last:border-b-0"
                          >
                            <dt className="font-label text-label-md text-light-on-surface-variant">{r.k}</dt>
                            <dd
                              className={`${r.mono ? "font-mono text-mono-sm" : "font-body text-body-md"} text-light-on-surface`}
                            >
                              {r.v}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </article>

                    <article className="lg:col-span-2 bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md">
                      <div className="flex items-center justify-between gap-gutter-sm">
                        <h2 className="font-headline text-headline-sm text-light-on-surface">Stage summaries</h2>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant">overview.json</span>
                      </div>
                      <div className="flex flex-col gap-gutter-sm">
                        {Array.isArray(ov.stages) && ov.stages.length > 0 ? (
                          ov.stages.map((s, idx) => {
                            const st = s.status || "Completed";
                            const tone = st === "Completed" ? "success" : st === "Skipped" ? "warning" : "info";
                            return (
                              <div
                                key={`${s.id || idx}-${s.name || "stage"}`}
                                className="bg-light-surface-container-low border border-light-outline-variant rounded p-gutter-md flex flex-col gap-gutter-xs"
                              >
                                <div className="flex items-center justify-between gap-gutter-sm">
                                  <span className="font-headline text-headline-sm text-light-on-surface">
                                    {(s.id ? `${s.id} — ` : "") + (s.name || "Stage")}
                                  </span>
                                  <StatusPill text={st} tone={tone} />
                                </div>
                                <p className="font-body text-body-sm text-light-on-surface-variant">{s.summary || ""}</p>
                              </div>
                            );
                          })
                        ) : (
                          <p className="font-body text-body-sm text-light-on-surface-variant">
                            No stage summary entries in overview.json.
                          </p>
                        )}
                      </div>
                    </article>
                  </div>
                </div>
              )}

              {/* Hosts Tab */}
              {activeTab === 1 && (
                <div role="tabpanel" className="flex flex-col gap-gutter-md">
                  <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
                    <div className="p-gutter-md border-b border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-gutter-md">
                      <div className="flex flex-wrap items-center gap-gutter-sm flex-1 min-w-[220px]">
                        <label htmlFor="hosts-search" className="sr-only">
                          Search hostnames
                        </label>
                        <input
                          id="hosts-search"
                          type="search"
                          value={hostsSearch}
                          onChange={(e) => setHostsSearch(e.target.value)}
                          placeholder="Search hostname, source, or TLS..."
                          className="w-full max-w-xs px-gutter-md py-gutter-xs rounded border border-light-outline-variant bg-light-surface font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-light-primary"
                        />
                        <div role="group" aria-label="Filter hosts by state" className="flex flex-wrap items-center gap-gutter-xs">
                          {(["all", "accepted", "excluded", "resolved"] as const).map((fk) => {
                            const active = hostFilter === fk;
                            return (
                              <button
                                key={fk}
                                type="button"
                                aria-pressed={active}
                                onClick={() => setHostFilter(fk)}
                                className={
                                  active
                                    ? "px-gutter-sm py-gutter-xs rounded-sm font-label text-label-md bg-light-primary text-light-on-primary transition-colors cursor-pointer capitalize"
                                    : "px-gutter-sm py-gutter-xs rounded-sm font-label text-label-md bg-light-surface-container text-light-on-surface-variant border border-light-outline-variant hover:text-light-on-surface transition-colors cursor-pointer capitalize"
                                }
                              >
                                {fk}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                        {filteredHosts.length} of {results.hosts.length} hosts
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                          <tr>
                            <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  setHostSort((prev) =>
                                    prev.col === "hostname"
                                      ? { col: "hostname", dir: prev.dir === "asc" ? "desc" : "asc" }
                                      : { col: "hostname", dir: "asc" }
                                  )
                                }
                                className="inline-flex items-center gap-gutter-xs hover:text-light-on-surface cursor-pointer"
                              >
                                <span>Hostname</span>
                                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                  unfold_more
                                </span>
                              </button>
                            </th>
                            <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  setHostSort((prev) =>
                                    prev.col === "scope"
                                      ? { col: "scope", dir: prev.dir === "asc" ? "desc" : "asc" }
                                      : { col: "scope", dir: "asc" }
                                  )
                                }
                                className="inline-flex items-center gap-gutter-xs hover:text-light-on-surface cursor-pointer"
                              >
                                <span>Scope</span>
                                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                  unfold_more
                                </span>
                              </button>
                            </th>
                            <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                              Discovery sources
                            </th>
                            <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  setHostSort((prev) =>
                                    prev.col === "dns_state"
                                      ? { col: "dns_state", dir: prev.dir === "asc" ? "desc" : "asc" }
                                      : { col: "dns_state", dir: "asc" }
                                  )
                                }
                                className="inline-flex items-center gap-gutter-xs hover:text-light-on-surface cursor-pointer"
                              >
                                <span>DNS state</span>
                                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                  unfold_more
                                </span>
                              </button>
                            </th>
                            <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                              TLS observation
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-light-outline-variant">
                          {filteredHosts.length === 0 ? (
                            <tr>
                              <td
                                colSpan={5}
                                className="px-gutter-md py-gutter-lg text-center font-body text-body-md text-light-on-surface-variant"
                              >
                                No matching hostnames found.
                              </td>
                            </tr>
                          ) : (
                            filteredHosts.map((h, idx) => {
                              const scopeVal = h.scope || "Accepted";
                              const scopeTone = scopeVal.toLowerCase() === "accepted" ? "success" : "warning";
                              const dnsVal = h.dns_state || "Unresolved";
                              const dnsTone =
                                dnsVal.toLowerCase() === "resolved"
                                  ? "info"
                                  : dnsVal.toLowerCase() === "skipped"
                                    ? "neutral"
                                    : "error";
                              const sourcesText = Array.isArray(h.sources) ? h.sources.join(", ") : h.sources || "—";
                              return (
                                <tr key={`${h.hostname || idx}-${idx}`} className="hover:bg-light-surface-container-low transition-colors">
                                  <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface whitespace-nowrap">
                                    {h.hostname || "—"}
                                  </td>
                                  <td className="px-gutter-md py-gutter-sm whitespace-nowrap">
                                    <StatusPill text={scopeVal} tone={scopeTone} />
                                  </td>
                                  <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                                    {sourcesText}
                                  </td>
                                  <td className="px-gutter-md py-gutter-sm whitespace-nowrap">
                                    <StatusPill text={dnsVal} tone={dnsTone} />
                                  </td>
                                  <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                                    {h.tls || "—"}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* Infrastructure Tab */}
              {activeTab === 2 && (
                <div role="tabpanel" className="flex flex-col gap-gutter-md">
                  <div className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden">
                    <div className="p-gutter-md border-b border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-gutter-md">
                      <div className="flex flex-wrap items-center gap-gutter-sm flex-1 min-w-[220px]">
                        <label htmlFor="infra-search" className="sr-only">
                          Filter infrastructure records
                        </label>
                        <input
                          id="infra-search"
                          type="search"
                          value={infraSearch}
                          onChange={(e) => setInfraSearch(e.target.value)}
                          placeholder="Filter by IP, provider, CNAME, or host..."
                          className="w-full max-w-xs px-gutter-md py-gutter-xs rounded border border-light-outline-variant bg-light-surface font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-light-primary"
                        />
                      </div>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                        {filteredInfra.length} of {results.infrastructure.length} record
                        {results.infrastructure.length === 1 ? "" : "s"}
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                          <tr>
                            <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                              IP address
                            </th>
                            <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                              Provider
                            </th>
                            <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                              CNAME targets
                            </th>
                            <th scope="col" className="px-gutter-md py-gutter-sm font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                              Associated hosts
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-light-outline-variant">
                          {filteredInfra.length === 0 ? (
                            <tr>
                              <td
                                colSpan={4}
                                className="px-gutter-md py-gutter-lg text-center font-body text-body-md text-light-on-surface-variant"
                              >
                                No infrastructure records matched.
                              </td>
                            </tr>
                          ) : (
                            filteredInfra.map((r, idx) => {
                              const cnames = Array.isArray(r.cname_targets)
                                ? r.cname_targets.length
                                  ? r.cname_targets.join(", ")
                                  : "—"
                                : r.cname_targets || "—";
                              const hostList = Array.isArray(r.hosts) ? r.hosts : r.hosts ? [r.hosts] : [];
                              return (
                                <tr key={`${r.ip || idx}-${idx}`} className="hover:bg-light-surface-container-low transition-colors">
                                  <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums whitespace-nowrap">
                                    {r.ip || "—"}
                                  </td>
                                  <td className="px-gutter-md py-gutter-sm font-body text-body-md text-light-on-surface whitespace-nowrap">
                                    {r.provider || "—"}
                                  </td>
                                  <td className="px-gutter-md py-gutter-sm font-mono text-mono-sm text-light-on-surface-variant whitespace-nowrap">
                                    {cnames}
                                  </td>
                                  <td className="px-gutter-md py-gutter-sm whitespace-nowrap">
                                    {hostList.length > 0
                                      ? hostList.map((hn) => (
                                          <button
                                            key={hn}
                                            type="button"
                                            onClick={() => {
                                              setHostsSearch(hn);
                                              setHostFilter("all");
                                              setActiveTab(1);
                                            }}
                                            className="font-mono text-mono-sm text-light-primary underline hover:opacity-80 mr-gutter-sm cursor-pointer"
                                          >
                                            {hn}
                                          </button>
                                        ))
                                      : "—"}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

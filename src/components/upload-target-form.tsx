"use client";

import { upload } from "@vercel/blob/client";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { convertUploadedTarget } from "@/app/targets/new/actions";
import { EASE } from "./ui";

interface Picked {
  file: File;
  rel: string;
}

type Phase = "idle" | "uploading" | "converting";

const SKIP = /(^|\/)(\.[^/]*|Thumbs\.db|desktop\.ini)$/i;

const fmtSize = (b: number) =>
  b >= 1024 * 1024 * 1024 ? `${(b / 1024 ** 3).toFixed(1)} GB` : b >= 1024 * 1024 ? `${(b / 1024 ** 2).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`;

/** Path inside the picked folder: "WEB-PEN/phase1/x.txt" -> "phase1/x.txt". */
function relPath(f: File) {
  const parts = (f.webkitRelativePath || f.name).split("/");
  return (parts.length > 1 ? parts.slice(1) : parts).join("/");
}

/**
 * Picks a whole scan folder in the browser and uploads it straight to the
 * private Blob store, then asks the server to convert it into a new target.
 */
export function UploadTargetForm({ canCheck }: { canCheck: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const zipInput = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [folder, setFolder] = useState("");
  const [target, setTarget] = useState("");
  const [name, setName] = useState("");
  const [webCheck, setWebCheck] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [sent, setSent] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const total = picked.reduce((a, p) => a + p.file.size, 0);
  const phases = [...new Set(picked.map((p) => (p.rel.includes("/") ? p.rel.split("/")[0] : "(top level)")))].sort();
  const isZip = picked.length === 1 && /\.zip$/i.test(picked[0].rel);
  const busy = phase !== "idle";

  const onPick = (files: FileList | null) => {
    const list = [...(files ?? [])].map((file) => ({ file, rel: relPath(file) })).filter((p) => !SKIP.test(p.rel));
    setPicked(list);
    setFolder(files?.[0]?.webkitRelativePath.split("/")[0] ?? "");
    setError(null);
  };

  const onPickZip = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setPicked([{ file, rel: file.name }]);
    setFolder(file.name);
    setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!picked.length) {
      setError("Pick the scan folder or .zip file first.");
      return;
    }
    setError(null);
    setPhase("uploading");
    setSent(0);
    const uploadId = crypto.randomUUID();
    const done = new Map<string, number>();
    const report = () => setSent([...done.values()].reduce((a, b) => a + b, 0));

    try {
      let next = 0;
      const worker = async () => {
        while (next < picked.length) {
          const { file, rel } = picked[next++];
          await upload(`uploads/${uploadId}/${rel}`, file, {
            access: "private",
            handleUploadUrl: "/api/blob-upload",
            multipart: file.size > 8 * 1024 * 1024,
            onUploadProgress: ({ loaded }) => {
              done.set(rel, loaded);
              report();
            },
          });
          done.set(rel, file.size);
          report();
        }
      };
      await Promise.all(Array.from({ length: Math.min(4, picked.length) }, worker));
    } catch (err) {
      setPhase("idle");
      setError(`Upload failed: ${err instanceof Error ? err.message : "unknown error"}. Try again.`);
      return;
    }

    setPhase("converting");
    // Redirects to the new target on success.
    const res = await convertUploadedTarget({ uploadId, target, name, webCheck });
    if (res?.error) {
      setPhase("idle");
      setError(res.error);
    }
  };

  return (
    <form onSubmit={submit} className="relative max-w-2xl space-y-5">
      <div>
        <span className="text-sm">Scan folder</span>
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy}
          className="mt-2 flex w-full flex-col items-center gap-2 rounded-2xl border border-dashed border-line-2 bg-panel/50 px-6 py-8 text-center transition-colors hover:border-signal disabled:opacity-60"
        >
          {picked.length ? (
            <>
              <span className="font-mono text-sm text-paper">{folder || "Selected files"}</span>
              <span className="text-xs text-muted">
                {isZip ? `Zip file · ${fmtSize(total)}` : `${picked.length} files · ${fmtSize(total)} · ${phases.slice(0, 6).join(", ")}${phases.length > 6 ? ", …" : ""}`}
              </span>
              <span className="text-xs text-faint">Click to pick a different folder</span>
            </>
          ) : (
            <>
              <span className="text-sm text-paper">Choose the scan folder</span>
              <span className="text-xs text-muted">The one that holds phase1, phase2, … Everything inside is uploaded.</span>
            </>
          )}
        </button>
        <input
          ref={input}
          type="file"
          multiple
          className="hidden"
          aria-label="Scan folder"
          {...{ webkitdirectory: "", directory: "" }}
          onChange={(e) => onPick(e.target.files)}
        />
        <p className="mt-2 text-xs text-muted">
          Got it as a zip?{" "}
          <button
            type="button"
            onClick={() => zipInput.current?.click()}
            disabled={busy}
            className="text-signal underline underline-offset-4 disabled:opacity-60"
          >
            Choose a .zip file
          </button>
        </p>
        <input ref={zipInput} type="file" accept=".zip" className="hidden" aria-label="Scan zip file" onChange={(e) => onPickZip(e.target.files)} />
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <TextField label="Root domain (optional)" hint="Worked out from the data when left empty" placeholder="example.com" value={target} onChange={setTarget} disabled={busy} />
        <TextField label="Name (optional)" hint="Name for this target; defaults to the domain" placeholder="client-a" value={name} onChange={setName} disabled={busy} />
      </div>

      {canCheck && (
        <label className="flex gap-3 text-sm">
          <input type="checkbox" checked={webCheck} disabled={busy} onChange={(e) => setWebCheck(e.target.checked)} className="mt-0.5 size-4 accent-[var(--signal)]" />
          <span>
            Then visit the websites automatically. I have permission from their owner to check them.
            <span className="mt-1 block text-xs text-faint">
              Adds live sites, certificates, software, sign-in pages and screenshots. Use it when the scan does not include them yet.
            </span>
          </span>
        </label>
      )}

      <AnimatePresence>
        {error && !busy && (
          <motion.p
            role="alert"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="rounded-xl border border-critical/40 bg-critical/10 px-4 py-3 text-sm text-critical"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>

      <div className="space-y-3 pt-2">
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-full bg-signal px-6 py-3 text-sm font-medium text-ink transition-all hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-70"
        >
          {phase === "uploading" ? "Uploading…" : phase === "converting" ? "Converting…" : "Upload and map it →"}
        </button>
        <AnimatePresence>
          {busy && (
            <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ ease: EASE }} className="max-w-md">
              <div className="h-1.5 overflow-hidden rounded-full bg-line">
                <motion.div
                  className="h-full rounded-full bg-signal"
                  animate={{ width: phase === "converting" ? "100%" : `${total ? Math.round((sent / total) * 100) : 0}%` }}
                  transition={{ ease: "linear", duration: 0.2 }}
                />
              </div>
              <p className="mt-2 font-mono text-xs text-muted" aria-live="polite">
                {phase === "uploading"
                  ? `Uploading ${fmtSize(sent)} of ${fmtSize(total)} to private storage…`
                  : "Reading tool outputs and laying out the map…"}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </form>
  );
}

function TextField({
  label,
  hint,
  placeholder,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
}) {
  return (
    <label className="block">
      <span className="text-sm">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        spellCheck={false}
        autoComplete="off"
        className="mt-2 w-full rounded-xl border border-line bg-panel px-4 py-3 font-mono text-sm placeholder:text-faint focus:border-signal focus:outline-none disabled:opacity-60"
      />
      <span className="mt-1.5 block text-xs text-faint">{hint}</span>
    </label>
  );
}

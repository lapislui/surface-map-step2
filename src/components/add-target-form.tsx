"use client";

import { AnimatePresence, motion } from "motion/react";
import { useActionState } from "react";
import { importTarget, type ImportState } from "@/app/targets/new/actions";
import { EASE } from "./ui";

export function AddTargetForm() {
  const [state, action, pending] = useActionState<ImportState, FormData>(importTarget, {});

  return (
    <form action={action} className="relative max-w-2xl space-y-5">
      <Field
        name="folder"
        label="Scan folder or .zip"
        hint="Full path on this machine, e.g. C:\Users\you\Downloads\scans\example"
        placeholder="C:\path\to\scan-folder"
        defaultValue={state.values?.folder}
        required
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          name="target"
          label="Root domain (optional)"
          hint="Worked out from the data when left empty"
          placeholder="example.com"
          defaultValue={state.values?.target}
        />
        <Field
          name="name"
          label="Name (optional)"
          hint="Folder name for this target; defaults to the domain"
          placeholder="client-a"
          defaultValue={state.values?.name}
        />
      </div>

      <AnimatePresence>
        {state.error && !pending && (
          <motion.p
            role="alert"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="rounded-xl border border-critical/40 bg-critical/10 px-4 py-3 text-sm text-critical"
          >
            {state.error}
          </motion.p>
        )}
      </AnimatePresence>

      <div className="flex items-center gap-4 pt-2">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-full bg-signal px-6 py-3 text-sm font-medium text-ink transition-all hover:-translate-y-0.5 disabled:translate-y-0 disabled:opacity-70"
        >
          {pending ? "Converting…" : "Import and map it →"}
        </button>
        <AnimatePresence>
          {pending && (
            <motion.span
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              transition={{ ease: EASE }}
              className="flex items-center gap-3 text-sm text-muted"
            >
              <svg viewBox="0 0 40 40" className="size-8" aria-hidden>
                <circle cx="20" cy="20" r="17" fill="none" stroke="var(--line-2)" />
                <circle cx="20" cy="20" r="9" fill="none" stroke="var(--line)" />
                <g className="radar-sweep" style={{ animationDuration: "1.4s" }}>
                  <path d="M20 20 L37 20 A17 17 0 0 0 32 8 Z" fill="var(--signal)" opacity="0.35" />
                </g>
                <circle cx="20" cy="20" r="2" fill="var(--signal)" />
              </svg>
              Reading tool outputs and laying out the map…
            </motion.span>
          )}
        </AnimatePresence>
      </div>
    </form>
  );
}

function Field({
  name,
  label,
  hint,
  placeholder,
  defaultValue,
  required,
}: {
  name: string;
  label: string;
  hint: string;
  placeholder: string;
  defaultValue?: string;
  required?: boolean;
}) {
  return (
    <label className="block">
      <span className="text-sm">{label}</span>
      <input
        name={name}
        placeholder={placeholder}
        defaultValue={defaultValue}
        required={required}
        spellCheck={false}
        autoComplete="off"
        className="mt-2 w-full rounded-xl border border-line bg-panel px-4 py-3 font-mono text-sm placeholder:text-faint focus:border-signal focus:outline-none"
      />
      <span className="mt-1.5 block text-xs text-faint">{hint}</span>
    </label>
  );
}

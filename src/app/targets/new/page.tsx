import { AddTargetForm } from "@/components/add-target-form";
import { PageHead } from "@/components/ui";
import { importEnabled } from "@/lib/import-guard";
import { blobEnabled } from "@/lib/surface/blob";
import { dbEnabled } from "@/lib/surface/db";
import { UploadTargetForm } from "@/components/upload-target-form";

export const metadata = { title: "Add target" };

// Converting an uploaded scan downloads and parses ~50 MB: give it room.
export const maxDuration = 300;

export default function NewTargetPage() {
  return (
    <main className="mx-auto grid w-full max-w-7xl gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_380px]">
      <div>
        <PageHead
          eyebrow="Add target"
          title={
            <>
              Map a new domain <em className="text-muted">from its scan output.</em>
            </>
          }
        >
          Run your recon phases for the new domain, then upload the folder that holds them (the one with phase1, phase2,
          …) or a .zip of it. It is stored privately and converted on the server. Every file is matched by name to a tool plug-in, so phase folders can be arranged however
          you like.
        </PageHead>
        {blobEnabled() && <UploadTargetForm canCheck={dbEnabled()} />}
        {importEnabled() && (
          <div className={blobEnabled() ? "mt-14 border-t border-line pt-10" : ""}>
            {blobEnabled() && (
              <h2 className="mb-5 font-mono text-[11px] uppercase tracking-[0.18em] text-faint">
                Or import from a folder or .zip on this machine
              </h2>
            )}
            <AddTargetForm />
          </div>
        )}
        {!blobEnabled() && !importEnabled() && (
          <div role="note" className="max-w-2xl rounded-2xl border border-line bg-panel/50 p-6 text-sm leading-relaxed text-muted">
            <p className="font-medium text-paper">This copy of Surface Map is view-only.</p>
            <p className="mt-2">
              Scans are imported on the machine that holds them: run <code className="font-mono text-paper">npm run convert</code>{" "}
              there (or use this page on a local copy), then publish the updated app.
            </p>
          </div>
        )}
      </div>

      <aside className="space-y-6 lg:pt-24">
        <div className="rounded-2xl border border-line bg-panel/50 p-5">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">What gets read</h2>
          <ul className="mt-3 space-y-2 text-sm text-muted">
            <li>Passive subdomains (subfinder, GitHub, crt.sh, VirusTotal)</li>
            <li>DNS resolution and brute force (dnsx)</li>
            <li>IPs, CDN / cloud, ASN ranges, reverse DNS, TLS names</li>
            <li>Live probes (httpx, httprobe) and login discovery</li>
            <li>JSON pipeline output (discoveries, dnsx, infrastructure)</li>
            <li>gowitness database and screenshots</li>
            <li>Any other .txt or .jsonl with URLs, IPs or hostnames, via the catch-all</li>
          </ul>
        </div>
        <div className="rounded-2xl border border-line bg-panel/50 p-5">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">Prefer the terminal?</h2>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-ink p-3 font-mono text-xs text-muted">
            npm run convert -- &quot;C:\scans\example&quot;
          </pre>
          <p className="mt-2 text-xs text-faint">Re-running it on the same target updates the map on the next page load.</p>
        </div>
      </aside>
    </main>
  );
}

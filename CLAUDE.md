# CLAUDE.md

Guidance for Claude Code working in this repository.

@AGENTS.md

## What this project is

**Surface Map** is a customer-facing web app, sold to clients, that turns the output of
a recon/pentest tool chain into an interactive, animated **attack-surface map** of the
client's web presence. The client is usually non-technical, so every screen must answer
"what do you have exposed, and why should you care?" in plain language.

- The recon tools are run by a **separate team**. We do not control which tools they
  use, what the files are called, or which phase folder they end up in. The importer
  must keep working when that changes. This is the most important design constraint.
- Sample data: one real scan of `ganpatuniversity.ac.in` (folder `WEB-PEN/phase1..phase4`,
  phase5 empty). It is **client data**: never commit it, never send it to external
  services, never paste it into public issues.

## Plan and status

| Step | What | Status |
| --- | --- | --- |
| 1 | Plug-in converter: scan folder → one normalised `surface.json` | **done** |
| 2 | Next.js backend: API routes serving scans + screenshots, upload a new scan folder | next |
| 3 | UI: animated React Flow surface map, summary dashboard, drill-down side panels, plain-language notes | planned |
| 4 | Client polish: risk highlighting, PDF export, branding | planned |

Work one step at a time. Finish, verify, and get the owner's confirmation before
starting the next step.

## Stack

- Next.js 16 (App Router, `src/` dir, TypeScript strict), React 19, Tailwind CSS 4
- React Flow: `@xyflow/react` v12 (not the old `reactflow` package) — step 3
- Node.js **>= 22.13**: the gowitness importer uses the built-in `node:sqlite`
  (no native modules, so it installs cleanly on Windows). Node 22 prints an
  `ExperimentalWarning` for it; that is harmless.
- `tsx` runs TypeScript scripts directly.
- Next.js 16 differs from older versions. Before writing Next.js code, read the
  relevant guide in `node_modules/next/dist/docs/` (see AGENTS.md).

## Commands

```bash
npm install
npm run convert -- "<scan folder>"                 # writes data/scans/<id>/surface.json
npm run convert -- "<scan folder>" --target example.com --id client-a
npm run convert -- --list-plugins
npx tsc --noEmit -p .                              # type check
npm run lint                                       # eslint
npm run dev                                        # Next.js dev server
npm run build
```

There is no test suite yet. After any converter change, run the converter on the sample
scan and read the console summary (plug-ins used, skipped files, warnings) and the
findings in the JSON.

## Layout

```
scripts/convert.ts                 CLI wrapper around convertScan()
src/lib/converter/
  types.ts                         SurfaceModel: the ONLY contract between importer and UI
  plugin.ts                        ToolPlugin / ScanFile / PluginContext interfaces
  store.ts                         SurfaceStore: upsert builder plug-ins write into
  util.ts                          line splitting, ANSI strip, IP/host/URL helpers, PTR→IP, dates
  convert.ts                       walks the folder, dispatches files, finalises, runs analyzers
  analyzers.ts                     rule-based findings in plain language
  plugins/
    index.ts                       registry (ORDER MATTERS: first match wins)
    subdomains.ts                  passive lists, dnsx resolved, dnsx brute force
    virustotal.ts                  VT API v3 subdomain pages
    infra.ts                       cdncheck, host IPs, origin candidates, CNAME providers,
                                   ASN ranges, expanded IP list, reverse DNS, infra hostnames
    web.ts                         tlsx, httpx, httprobe / URL lists, login discovery
    gowitness.ts                   gowitness v3 SQLite + screenshots folder
    fallback.ts                    tool-state/log files, generic catch-all for unknown .txt
src/lib/converter/archive.ts       safe unzip (a scan may arrive as a .zip)
src/lib/surface/db.ts              Postgres: targets + scans (model as jsonb), used when DATABASE_URL is set
src/lib/surface/save.ts            stores a converted scan (database, screenshots in Blob)
src/lib/webcheck/                  built-in website phase: net.ts (pinned, public-only requests), probe.ts (one host),
                                   screenshot.ts, tech.ts, merge.ts (results -> model), run.ts (job in Postgres)
data/scans/<id>/                   converter output (git-ignored, client data)
  surface.json
  screenshots/*.jpeg
```

## Converter architecture

```
scan folder → walk all files (sorted) → first plug-in whose match() is true parses it
           → SurfaceStore (hosts / ips / urls maps, all upsert)
           → finalise: infer target, inScope, live/resolved, sort
           → analyzers.ts → findings
           → SurfaceModel (types.ts) → surface.json
```

Rules:

- Plug-ins match on **file name**, never on phase folder. The other team moves files
  between phases.
- Everything is **upsert**. The same host in five files gathers five `discoveredBy`
  sources. Never create duplicates.
- `store.host(name, source, { discovered: false })` touches a host without counting the
  plug-in as a discovery source. Use it when a tool only adds detail (tlsx, httpx...).
- `store.records` must increase when a plug-in imports something. A file that adds zero
  records is reported as skipped ("no entries"), so a plug-in that forgets to count
  looks broken in the summary.
- Out-of-scope = anything that is not the target or a subdomain of it. Keep it in the
  model (tagged `out-of-scope`), and let the UI decide whether to show it.
- Time-based rules (cert expiry) are judged against `meta.scannedAt` (latest gowitness
  `probed_at`), not the conversion time.
- Never throw out a whole scan because one file is bad: plug-in errors are caught per
  file and turned into warnings.
- Unknown `.txt` files go to the catch-all, which imports any URL/IP/hostname it finds
  and warns. Unknown other formats are listed as skipped.

### Adding a tool plug-in

1. Create `src/lib/converter/plugins/<tool>.ts` exporting a `ToolPlugin`
   (`id`, `label`, `match(file)`, `parse(file, ctx)`).
2. Register it in `plugins/index.ts` **above** the catch-alls (`toolState`, `genericList`).
3. If it brings a new kind of data (ports, vulnerabilities...), extend `types.ts` first,
   then the store, then the UI. Keep `schemaVersion` in step if the change breaks readers.
4. Run the converter on the sample scan and check the summary.

### Adding a finding rule

Add a `Rule` function to `analyzers.ts` and append it to `RULES`. Every finding needs:
`severity`, a short client-friendly `title`, a plain-language `summary` (no jargon, say
why it matters), a concrete `recommendation`, the `assets` involved, and `evidence`
lines. Avoid noise: e.g. the cookie rule only looks at session/auth cookies, and the
version rule only at server software with known CVE history.

## Data model (summary of `types.ts`)

- `hosts[]`: name, inScope, isRoot, discoveredBy, resolved, live, ips, cnames,
  certNames (names on the TLS cert this host serves), urls, vt (VirusTotal info), tags
  (`infra`, `login`, `origin-candidate`, `out-of-scope`)
- `ips[]`: ip, private, provider (aws/azure/google...), kind (cloud/cdn/waf), ptr, hosts,
  originCandidate
- `urls[]`: url, host, scheme, port, path, status, title, ip, finalUrl, screenshot (file
  name in `screenshots/`), tech, headers (lower-case keys), cookies, tls (subject, issuer,
  validity, protocol, cipher, sans), consoleErrors, requests, isLogin
- `providers[]`: CNAME targets (third-party services) with the hosts pointing at them
- `ipRanges[]`: ASN CIDR blocks
- `findings[]`: severity, title, summary, recommendation, assets, evidence
- `stats`: headline counts for the dashboard
- `meta`: target, generatedAt, scannedAt, plugins used, skippedFiles, warnings

Suggested graph for step 3: root domain → subdomain → IP (grouped by provider/CDN) →
URL/service → (screenshot, tech, TLS). Findings highlight the nodes in `assets`.

## Known tool outputs (sample scan)

| File | Tool / meaning | Format |
| --- | --- | --- |
| `phase1/*_subs.txt`, `vt_all.txt`, `passive_all.txt` | subfinder, crt.sh, certspotter, github-subdomains, VirusTotal, merged list | one hostname per line (some empty) |
| `phase1/vt_page*.json` | VirusTotal API v3 subdomains | `data[].id`, `attributes.last_dns_records`, `last_analysis_stats`, `last_https_certificate` |
| `active_master.txt`, `resolved_passive.txt` | dnsx resolved hosts | hostname per line (copied into several phases) |
| `dnsx_brute*.txt` | dnsx brute force | hostname per line |
| `resume.cfg` | dnsx resume state | ignored |
| `phase3/cdn_map.txt` | cdncheck | `ip [kind] [provider]` **with ANSI colour codes** |
| `host_ips.txt` | IPs of in-scope hosts | IP per line |
| `host_origin_candidates.txt`, `infra_ips.txt` | non-CDN IPs (possible origin) | IP per line |
| `cname_providers.txt` | `uniq -c` of CNAME targets | `  count name` |
| `asn_ranges.txt` | asnmap | CIDR per line |
| `all_ips.txt` | ASN ranges expanded (~27k IPs) | counted only, not mapped |
| `reverse_dns.txt` | PTR names | provider PTRs map back to IPs via `ipFromPtr` |
| `infra_hostnames*.txt`, `tls_names.txt` | names from PTR + TLS | mixed hostnames / IPs |
| `tls_raw.txt` | tlsx | `host:port [cert-name]` |
| `live_websites.txt` | httpx | `url [code] [title] [ip]`, title optional |
| `httprobe_live.txt`, `live_urls.txt` | httprobe | URL per line |
| `login_endpoints.txt` | login discovery | URLs; static assets and non-login pages filtered out |
| `phase4/gowitness.sqlite3` | gowitness v3 | tables `results, technologies, headers, cookies, tls, tls_san_lists, network_logs, console_logs`; times like `2026-11-07 12:31:38.253810643+05:30` |
| `phase4/screenshots/*.jpeg` | gowitness screenshots | file name = `results.filename` |

JSON pipeline layout (second sample, `gujaratuniversity.ac.in`, phase 1 only; also client
data). Parsed by `plugins/pipeline.ts`:

| File | Tool / meaning | Format |
| --- | --- | --- |
| `1a/discoveries.jsonl` | passive names with their sources | `{host, sources[]}` |
| `1a/raw/crtsh.json`, `certspotter.json` | certificate logs | rows; certspotter is pages of rows |
| `1a/raw/virustotal_N.json` | VirusTotal API v3 | same as `vt_page*.json`; its old DNS answers are dropped when this scan has its own |
| `1b/raw/dnsx.jsonl`, `1b/resolved.jsonl`, `phase1_master.jsonl` | dnsx | `{host, a[], cname[], timestamp}`; the master nests it under `dns` |
| `1c/infrastructure.json` | IPs, CNAMEs, cdncheck, TLS names | per host |
| `1c/tls_discovered_hosts.txt` | tlsx names | some carry a broken colour code (`36mwww...`), folded into the real host |
| `*/summary.json` | phase summary | states the target domain and run time |

Not present yet: port scans (nmap/naabu) and vulnerability scanners (nuclei). Expect
them and add plug-ins when they appear.

## Web check rules

The web check contacts real servers that belong to clients.

- Never start one, or tick its permission box, without the owner's explicit OK for that
  target. Test against a fake site on `*.localhost` (allowed only in development).
- Keep it gentle and in scope: no path or password guessing, no following other hosts, no
  private addresses. All requests go through `resolvePublic()` in `net.ts`.

## Conventions

- TypeScript strict. No `any`. Relative imports inside `src/lib/converter` (the script
  runs outside Next.js).
- Keep the converter free of Next.js imports so it works from both the CLI and API routes.
- Client-facing text: short, plain English, no jargon without explanation, says why it
  matters and what to do.
- Before calling something done: `npx tsc --noEmit -p .`, `npm run lint`, and a converter
  run on the sample scan.

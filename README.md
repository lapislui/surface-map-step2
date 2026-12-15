# Surface Map

Turns recon tool output into an interactive attack-surface map for clients.
Built with Next.js (App Router) + React Flow.

## Requirements

- Node.js 22.13 or newer (the converter reads the gowitness database with the
  built-in `node:sqlite`, so nothing native has to compile on Windows)

## Setup

```bash
npm install
```

## Step 1: convert a scan

Point the converter at the scan folder (the one holding `phase1`, `phase2`, ...):

```bash
npm run convert -- "C:\Users\Keval\Downloads\phase 1 to 4 output files\WEB-PEN"
```

Options:

| flag | what it does |
| --- | --- |
| `--target example.com` | set the root domain instead of guessing it |
| `--id client-a` | name of the output folder (default: the target domain) |
| `--list-plugins` | print every supported tool output |

Output goes to `data/scans/<id>/surface.json`, with screenshots copied to
`data/scans/<id>/screenshots/`. The `data/` folder is git-ignored because it is
client data.

The console summary lists which plug-in read each file, which files were
skipped and why, and any warnings. Read it after every new scan.

## Step 2: explore it

```bash
npm run dev
```

Open http://localhost:3000. Every folder in `data/scans/` is one target.

| page | what it shows |
| --- | --- |
| `/` | all targets, with a card per scanned domain |
| `/targets/new` | import a scan folder from the browser (same as `npm run convert`; local use only, see below) |
| `/targets/<id>` | overview: discovery funnel, radar, top findings, inventory, data sources |
| `/targets/<id>/map` | the full surface graph: every host, IP, URL/port, provider, CNAME target, network range, PTR/cert name, technology and finding, with all the links between them |
| `/targets/<id>/findings` | plain-language findings with evidence and fixes |
| `/targets/<id>/hosts` | every name found, filterable; each opens `/hosts/<name>` |
| `/targets/<id>/screens` | screenshot gallery |
| `/targets/<id>/stack` | detected technology and where it runs |

The map layout is computed on the server (`src/lib/surface/graph.ts`) and cached
until `surface.json` changes, so re-running the converter updates the map on
the next page load. Deep link to an asset with `/map?focus=h:www.example.com`
(or `ip:1.2.3.4`, `tech:nginx`, ...).

The import page reads folders on the machine running the server, so it only
works in development, or in a production build started with
`SURFACE_ALLOW_IMPORT=1` that only you can reach.

## Hosting on Vercel

New scans can be added on the hosted site: **+ Add target** uploads the scan
folder (or a .zip of it) straight from the browser to a **private Vercel Blob store**
(`surface-scans`), converts it on the server, and saves the result to the database
(see below; without one, `surface.json` is kept in Blob):

```
uploads/<uploadId>/<files>        raw scan folder, deleted after conversion
scans/<id>/surface.json           converted model (only without a database)
scans/<id>/screenshots/<file>     gowitness screenshots
```

Targets bundled in `data/scans/` still work; an uploaded target with the same id
wins. `src/lib/surface/blob.ts` holds the Blob helpers, `src/lib/surface/upload.ts`
the conversion, `src/app/api/blob-upload/route.ts` issues the browser's upload
tokens. Blob is used whenever `BLOB_READ_WRITE_TOKEN` is set (`npx vercel env pull`
puts it in `.env.local` for local development; without it the page falls back
to importing a local folder by path).

```bash
npx vercel login
npx vercel deploy --prod
```

- `next.config.ts` bundles `data/scans/**` into the server functions
  (`outputFileTracingIncludes`), so whatever is in `data/scans/` when you deploy is
  what the site shows. **That is client data:** keep the deployment behind
  Vercel Deployment Protection (or a password) and never on a public URL.
- The whole app is password protected (`src/proxy.ts`, HTTP Basic auth). Set
  `SURFACE_PASSWORD` (and optionally `SURFACE_USER`, default `surface`) before
  deploying: `npx vercel env add SURFACE_PASSWORD production`. A production build
  with no password configured refuses every request (503) rather than serving
  the scans. Local `npm run dev` without a password stays open.
- Vercel's default protection does **not** cover the main `<project>.vercel.app`
  address, so do not rely on it alone.
- `.vercelignore` keeps local-only files out of the upload.
- Importing a folder by path (`src/lib/import-guard.ts`) is local-only; on Vercel the page uses the Blob upload instead.

## Database

With `DATABASE_URL` set (any Postgres; Neon on Vercel), every import is stored there:
uploads on the site, the local import page, and `npm run convert`, which reads
`.env.local`. Tables are created on first use (`src/lib/surface/db.ts`):

- `targets`: one row per target
- `scans`: one row per import, with the whole converted model as JSON. Older scans are
  kept; the site shows the newest.
- `latest_hosts`, `latest_ips`, `latest_findings`: views for querying by hand, e.g.
  `select host, ips from latest_hosts where target_id = 'example.com' and resolved;`

The database wins over Blob, and both win over the copies bundled in `data/scans/`.
Screenshots stay in Blob. The database holds client data: treat its URL like a password.

```bash
npm run convert -- "C:\scans\example.zip"
```

## Web check (built in)

A target's **Web check** tab runs the website phases without any outside tool: it visits each
in-scope name that resolves over HTTP and HTTPS, records status, headers, cookies, certificate
and software, finds sign-in pages linked from the home page, and takes a screenshot. The
results are merged into the target and the findings are worked out again.

- **Only check sites you have permission to check.** The page asks for confirmation each time
  and stores when it was given (`web_checks.confirmed_at`).
- It loads normal pages only: no password guessing, path guessing, port scan or DNS brute force.
- It never follows a site to another host and refuses private addresses. Names that are an
  alias for another company's server are skipped unless ticked.
- Work happens in steps of 4 names (`src/lib/webcheck/run.ts`), saved in the database, so a
  closed tab only pauses it. Needs `DATABASE_URL`.
- Screenshots use the bundled Chromium on Vercel, and the installed Chrome or Edge locally
  (`SURFACE_CHROME` overrides the path).
- Importing a scan again replaces the target, so run the web check again afterwards.

## How the converter works

```
scan folder ──► walk every file ──► first matching plug-in parses it ──► SurfaceStore (upsert)
                                                                            │
                                    findings rules (analyzers.ts) ◄─────────┤
                                                                            ▼
                                                               surface.json (types.ts)
```

- `src/lib/converter/types.ts`: the one data model the UI reads
- `src/lib/converter/plugins/`: one plug-in per tool output
- `src/lib/converter/analyzers.ts`: plain-language findings for the client
- Files are matched by **file name**, not by phase folder, so the other team can
  move a tool to a different phase without breaking anything.

## Adding a new tool

1. Create `src/lib/converter/plugins/<tool>.ts`:

   ```ts
   import { nameMatches, type ToolPlugin } from "../plugin";
   import { lines } from "../util";

   export const naabu: ToolPlugin = {
     id: "naabu",
     label: "Open ports (naabu)",
     match: nameMatches(/^naabu.*\.txt$/),
     async parse(f, ctx) {
       for (const l of lines(await ctx.readText(f))) {
         const [host] = l.split(":");
         ctx.store.host(host, "naabu", { resolved: true });
       }
     },
   };
   ```

2. Register it in `src/lib/converter/plugins/index.ts`, above the catch-alls.
3. Run `npm run convert` again.

Until a plug-in exists, the catch-all still imports any URL / IP / hostname it
finds in an unknown `.txt` file and warns that it did so, so new tools show up
on the map from day one.

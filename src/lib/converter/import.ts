// Converts a scan folder and stores it as data/scans/<id>/ (surface.json +
// screenshots). Shared by `npm run convert` and the "Add target" page.

import { cp, mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { withScanFolder } from "./archive";
import { convertScan } from "./convert";
import type { SurfaceModel } from "./types";

export const DATA_DIR = path.join(process.cwd(), "data", "scans");

export const scanIdFrom = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.-]/g, "-")
    .replace(/^[.-]+/, "");

export interface ImportResult {
  id: string;
  outDir: string;
  model: SurfaceModel;
  screenshotsCopied: boolean;
  /** Also stored in the database, so the hosted site shows it. */
  savedToDb: boolean;
}

/** Converts a scan folder, or a .zip of one. */
export const importScan = (source: string, opts: { target?: string; id?: string } = {}): Promise<ImportResult> =>
  withScanFolder(source, async (dir) => {
    const result = await importFolder(dir, opts);
    // Dynamic: the converter itself stays usable without a database.
    const [{ dbEnabled }, { saveScan }] = await Promise.all([import("../surface/db"), import("../surface/save")]);
    if (!dbEnabled()) return { ...result, savedToDb: false };
    await saveScan(result.id, result.model, screenshotDirs(dir, result.model));
    return { ...result, savedToDb: true };
  });

async function importFolder(dir: string, opts: { target?: string; id?: string }): Promise<Omit<ImportResult, "savedToDb">> {
  const model = await convertScan(dir, { target: opts.target || undefined });
  const id = scanIdFrom(opts.id || model.meta.target);
  if (!id) throw new Error("Could not derive a name for this target");
  const outDir = path.join(DATA_DIR, id);
  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, "surface.json"), JSON.stringify(model, null, 2));

  let screenshotsCopied = false;
  for (const src of screenshotDirs(dir, model)) {
    await cp(src, path.join(outDir, "screenshots"), { recursive: true });
    screenshotsCopied = true;
  }

  return { id, outDir, model, screenshotsCopied };
}

/** gowitness keeps screenshots in a "screenshots" folder next to its database. */
export function screenshotDirs(scanDir: string, model: SurfaceModel): string[] {
  const dirs = new Set<string>();
  for (const run of model.meta.plugins.filter((p) => p.plugin === "gowitness"))
    for (const f of run.files) {
      const src = path.join(scanDir, path.dirname(f), "screenshots");
      if (existsSync(src)) dirs.add(src);
    }
  return [...dirs];
}

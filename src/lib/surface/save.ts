import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { SurfaceModel } from "../converter/types";
import { SCANS_PREFIX, blobEnabled, eachLimit, writeBlob } from "./blob";
import { dbEnabled, saveDbScan } from "./db";
import { SAFE_NAME } from "./names";

const SHOT_TYPES: Record<string, string> = { ".jpeg": "image/jpeg", ".jpg": "image/jpeg", ".png": "image/png" };

/**
 * Stores a converted scan where the hosted site reads it: the model in the database
 * (or in Blob when no database is linked), screenshots in Blob.
 */
export async function saveScan(id: string, model: SurfaceModel, shotDirs: string[]) {
  // Screenshots first, so the new scan never points at missing files.
  let screenshots = 0;
  if (blobEnabled()) {
    const shots: { file: string; abs: string; type: string }[] = [];
    for (const d of shotDirs)
      for (const file of await readdir(d)) {
        const type = SHOT_TYPES[path.extname(file).toLowerCase()];
        if (type && SAFE_NAME.test(file)) shots.push({ file, abs: path.join(d, file), type });
      }
    await eachLimit(shots, 8, async (s) => writeBlob(`${SCANS_PREFIX}${id}/screenshots/${s.file}`, await readFile(s.abs), s.type));
    screenshots = shots.length;
  }
  if (dbEnabled()) await saveDbScan(id, model);
  else await writeBlob(`${SCANS_PREFIX}${id}/surface.json`, JSON.stringify(model), "application/json");
  return { screenshots };
}

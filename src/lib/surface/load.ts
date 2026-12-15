import "server-only";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import type { Severity, SurfaceModel } from "@/lib/converter/types";
import { DATA_DIR } from "@/lib/converter/import";
import { GRAPH_VERSION, buildGraph, type SurfaceGraph } from "./graph";
import { buildView, type SurfaceView } from "./view";
import { dbEnabled, dbLatestScan, dbScanIds, readDbScan } from "./db";
import { SAFE_NAME } from "./names";
import { SCANS_PREFIX, blobEnabled, blobScanIds, blobScanStamp, readBlobText } from "./blob";

/** Converted scans live here (see `npm run convert` or /targets/new). Git-ignored client data. */
export const SCANS_DIR = DATA_DIR;

export { SAFE_NAME };

/** A storage that is down must not hide the targets held elsewhere, but it must be visible in the logs. */
const orElse = <T,>(what: string, fallback: T) => (e: unknown) => {
  console.error(`${what}:`, e instanceof Error ? e.message : e);
  return fallback;
};

export interface Target {
  id: string;
  model: SurfaceModel;
  view: SurfaceView;
  graph: SurfaceGraph;
}

export interface TargetSummary {
  id: string;
  target: string;
  scannedAt: string;
  generatedAt: string;
  stats: SurfaceModel["stats"];
  topFindings: { title: string; severity: Severity }[];
  assets: number;
}

/** Targets in the database and in Blob, plus those bundled with the app (data/scans). */
export async function listScanIds(): Promise<string[]> {
  const local = await readdir(SCANS_DIR, { withFileTypes: true })
    .then((entries) => entries.filter((e) => e.isDirectory()).map((e) => e.name))
    .catch(() => [] as string[]);
  // Stored scans change at any time (and the SDKs read the clock): request time only.
  if (dbEnabled() || blobEnabled()) await connection();
  const [stored, remote] = await Promise.all([
    dbScanIds().catch(orElse("Database list failed", [] as string[])),
    blobScanIds().catch(orElse("Blob list failed", [] as string[])),
  ]);
  return [...new Set([...local, ...stored, ...remote])].filter((id) => SAFE_NAME.test(id)).sort();
}

/**
 * Loads a target. The expensive part (parse + view + force layout) is cached
 * and keyed on where the scan lives and when it was last written, so a
 * re-converted or re-uploaded scan is picked up on the next request without any
 * manual invalidation. The database wins over Blob, and both win
 * over the bundled copy.
 */
export const getTarget = cache(async (id: string): Promise<Target | null> => {
  if (!SAFE_NAME.test(id)) return null;
  // Outside the try: during prerendering this signals "wait for the request".
  if (dbEnabled() || blobEnabled()) await connection();
  try {
    const scan = await dbLatestScan(id).catch(orElse("Database read failed", null));
    if (scan) return await computeTarget(id, "db", scan, GRAPH_VERSION);
    const uploaded = await blobScanStamp(id).catch(orElse("Blob read failed", null));
    if (uploaded) return await computeTarget(id, "blob", uploaded, GRAPH_VERSION);
    const { mtimeMs } = await stat(path.join(SCANS_DIR, id, "surface.json"));
    return await computeTarget(id, "local", String(mtimeMs), GRAPH_VERSION);
  } catch {
    return null;
  }
});

async function computeTarget(id: string, source: "local" | "blob" | "db", stamp: string, version: number): Promise<Target> {
  "use cache";
  cacheLife("max");
  void stamp; // cache key: a re-converted scan gets a new entry
  void version; // cache key: changed graph/layout code gets a new entry
  if (source === "db") {
    const model = await readDbScan(stamp);
    if (!model) throw new Error(`Scan ${stamp} is not in the database`);
    return { id, model, view: buildView(model), graph: buildGraph(model) };
  }
  const raw =
    source === "blob"
      ? await readBlobText(`${SCANS_PREFIX}${id}/surface.json`)
      : await readFile(path.join(SCANS_DIR, id, "surface.json"), "utf8");
  if (!raw) throw new Error(`Scan ${id} has no surface.json`);
  const model = JSON.parse(raw) as SurfaceModel;
  return { id, model, view: buildView(model), graph: buildGraph(model) };
}

export async function listTargets(): Promise<TargetSummary[]> {
  const ids = await listScanIds();
  const targets = await Promise.all(ids.map((id) => getTarget(id)));
  return targets
    .filter((t): t is Target => t !== null)
    .map((t) => ({
      id: t.id,
      target: t.model.meta.target,
      scannedAt: t.model.meta.scannedAt,
      generatedAt: t.model.meta.generatedAt,
      stats: t.model.stats,
      topFindings: t.view.findings.slice(0, 3).map((f) => ({ title: f.title, severity: f.severity })),
      assets: t.graph.nodes.length,
    }))
    .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
}

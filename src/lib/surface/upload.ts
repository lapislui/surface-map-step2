import "server-only";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { convertScan } from "@/lib/converter/convert";
import { unzipInside } from "@/lib/converter/archive";
import { scanIdFrom, screenshotDirs } from "@/lib/converter/import";
import { UPLOADS_PREFIX, deleteBlobs, downloadBlob, eachLimit, listAll } from "./blob";
import { SAFE_NAME } from "./names";
import { saveScan } from "./save";

// Hosted import: the browser uploads a scan folder (or a zip of one) straight to Blob
// under uploads/<uploadId>/, then this converts it on the server and saves the result
// (see save.ts).

export const UPLOAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Relative paths inside an upload: plain segments only. */
export const safeRelPath = (rel: string) =>
  rel.length > 0 && rel.length < 400 && rel.split("/").every((seg) => seg !== "" && seg !== "." && seg !== ".." && !seg.includes("\\"));

export async function convertUpload(uploadId: string, opts: { target?: string; id?: string }) {
  if (!UPLOAD_ID.test(uploadId)) throw new Error("Unknown upload.");
  const prefix = `${UPLOADS_PREFIX}${uploadId}/`;
  const blobs = await listAll(prefix);
  if (blobs.length === 0) throw new Error("Nothing was uploaded. Pick the scan folder and try again.");

  const dir = await mkdtemp(path.join(os.tmpdir(), "surface-"));
  try {
    await eachLimit(blobs, 6, async (b) => {
      const rel = b.pathname.slice(prefix.length);
      if (!safeRelPath(rel)) return;
      await downloadBlob(b.pathname, path.join(dir, ...rel.split("/")));
    });

    await unzipInside(dir);
    const model = await convertScan(dir, { target: opts.target || undefined });
    const id = scanIdFrom(opts.id || model.meta.target);
    if (!id || !SAFE_NAME.test(id)) throw new Error("Could not derive a name for this target.");
    if (model.hosts.length === 0 && model.urls.length === 0)
      throw new Error("No recon output was recognised in that folder. Pick the folder that holds phase1, phase2, …");

    const { screenshots } = await saveScan(id, model, screenshotDirs(dir, model));
    return { id, hosts: model.hosts.length, screenshots };
  } finally {
    await rm(dir, { recursive: true, force: true });
    // The raw scan is not kept: only the converted result is.
    await deleteBlobs(blobs.map((b) => b.url)).catch(() => undefined);
  }
}

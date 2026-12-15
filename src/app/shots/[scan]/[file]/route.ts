import { readFile } from "node:fs/promises";
import path from "node:path";
import { SAFE_NAME, SCANS_DIR } from "@/lib/surface/load";
import { SCANS_PREFIX, blobEnabled, openBlob } from "@/lib/surface/blob";

const TYPES: Record<string, string> = {
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
};

const headers = (type: string) => ({ "content-type": type, "cache-control": "private, max-age=3600" });

/**
 * Serves a gowitness screenshot. An uploaded copy (Blob) wins over the one
 * bundled in data/scans/<scan>/screenshots, the same rule as for surface.json.
 */
export async function GET(_req: Request, ctx: RouteContext<"/shots/[scan]/[file]">) {
  const { scan, file } = await ctx.params;
  const type = TYPES[path.extname(file).toLowerCase()];
  if (!SAFE_NAME.test(scan) || !SAFE_NAME.test(file) || !type) {
    return new Response("Not found", { status: 404 });
  }
  if (blobEnabled()) {
    const res = await openBlob(`${SCANS_PREFIX}${scan}/screenshots/${file}`).catch(() => null);
    if (res) return new Response(res.stream, { headers: headers(type) });
  }
  try {
    return new Response(await readFile(path.join(SCANS_DIR, scan, "screenshots", file)), { headers: headers(type) });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

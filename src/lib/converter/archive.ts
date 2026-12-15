import { createWriteStream } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import yauzl from "yauzl";

// Scan folders often arrive zipped. Archives come from outside, so limits apply to
// what they may unpack to; Vercel functions also have only 512 MB of temp space.
const MAX_BYTES = 400 * 1024 * 1024;
const MAX_FILES = 20_000;

export const isZip = (name: string) => /\.zip$/i.test(name);

/** Unpacks a zip. yauzl rejects absolute paths and "..", and checks the stated sizes. */
export async function unzip(file: string, dest: string) {
  const zip = await yauzl.openPromise(file);
  let bytes = 0;
  let files = 0;
  try {
    for await (const e of zip.eachEntry()) {
      if (e.fileName.endsWith("/")) continue;
      bytes += e.uncompressedSize;
      if (++files > MAX_FILES || bytes > MAX_BYTES) throw new Error("This zip unpacks to more than 400 MB. Upload the scan folder instead.");
      const out = path.join(dest, ...e.fileName.split("/"));
      if (!out.startsWith(path.resolve(dest) + path.sep)) throw new Error("This zip contains an unsafe file path.");
      await mkdir(path.dirname(out), { recursive: true });
      await pipeline(await zip.openReadStreamPromise(e), createWriteStream(out));
    }
  } finally {
    zip.close();
  }
}

/** Unpacks every zip found directly inside a folder, in place, and removes the archive. */
export async function unzipInside(dir: string) {
  for (const name of await readdir(dir)) {
    if (!isZip(name)) continue;
    const dest = path.join(/*turbopackIgnore: true*/ dir, name.replace(/\.zip$/i, "") || "scan");
    await unzip(path.join(/*turbopackIgnore: true*/ dir, name), path.resolve(/*turbopackIgnore: true*/ dest));
    await rm(path.join(/*turbopackIgnore: true*/ dir, name));
  }
}

/** Calls `fn` with a scan folder, unpacking `source` to a temporary one first when it is a zip. */
export async function withScanFolder<T>(source: string, fn: (dir: string) => Promise<T>): Promise<T> {
  const abs = path.resolve(/*turbopackIgnore: true*/ source);
  const info = await stat(abs).catch(() => null);
  if (info?.isDirectory()) return fn(abs);
  if (!info?.isFile() || !isZip(abs)) throw new Error(`Not a scan folder or .zip file: ${abs}`);
  const dir = await mkdtemp(path.join(os.tmpdir(), "surface-"));
  try {
    await unzip(abs, dir);
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

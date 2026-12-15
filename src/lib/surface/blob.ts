import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { del, get, list, put, type ListBlobResultBlob } from "@vercel/blob";

// Files in the private Vercel Blob store (client data: never public). Server side only;
// also used by the command line. surface.json lives here only when no database is linked.
//
//   scans/<id>/surface.json
//   scans/<id>/screenshots/<file>
//   uploads/<uploadId>/<relative path>    raw scan folders, deleted after conversion

export const SCANS_PREFIX = "scans/";
export const UPLOADS_PREFIX = "uploads/";

/** Blob is used whenever the project has a store linked (BLOB_READ_WRITE_TOKEN). */
export const blobEnabled = () => !!process.env.BLOB_READ_WRITE_TOKEN;

export async function listAll(prefix: string): Promise<ListBlobResultBlob[]> {
  const out: ListBlobResultBlob[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    out.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out;
}

export async function blobScanIds(): Promise<string[]> {
  if (!blobEnabled()) return [];
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix: SCANS_PREFIX, mode: "folded", cursor, limit: 1000 });
    ids.push(...page.folders.map((f) => f.slice(SCANS_PREFIX.length).replace(/\/$/, "")));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return ids;
}

/** Upload time of a scan's surface.json, or null when Blob does not have it. */
export async function blobScanStamp(id: string): Promise<string | null> {
  if (!blobEnabled()) return null;
  const pathname = `${SCANS_PREFIX}${id}/surface.json`;
  const { blobs } = await list({ prefix: pathname, limit: 1 });
  const hit = blobs.find((b) => b.pathname === pathname);
  return hit ? new Date(hit.uploadedAt).toISOString() : null;
}

export async function readBlobText(pathname: string): Promise<string | null> {
  const res = await get(pathname, { access: "private", useCache: false });
  if (!res || res.statusCode !== 200) return null;
  return await new Response(res.stream).text();
}

export async function openBlob(pathname: string) {
  const res = await get(pathname, { access: "private" });
  return res && res.statusCode === 200 ? res : null;
}

export async function downloadBlob(pathname: string, dest: string) {
  const res = await get(pathname, { access: "private", useCache: false });
  if (!res || res.statusCode !== 200) throw new Error(`Missing upload: ${pathname}`);
  await mkdir(path.dirname(dest), { recursive: true });
  await pipeline(Readable.fromWeb(res.stream as unknown as NodeReadableStream), createWriteStream(dest));
}

export async function writeBlob(pathname: string, body: string | Buffer, contentType: string) {
  await put(pathname, body, { access: "private", contentType, addRandomSuffix: false, allowOverwrite: true });
}

export async function deleteBlobs(urls: string[]) {
  for (let i = 0; i < urls.length; i += 500) await del(urls.slice(i, i + 500));
}

/** Runs `fn` over `items` with at most `n` in flight. */
export async function eachLimit<T>(items: T[], n: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) await fn(items[next++]);
    }),
  );
}

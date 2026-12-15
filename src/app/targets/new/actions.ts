"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { importScan } from "@/lib/converter/import";
import { importEnabled } from "@/lib/import-guard";
import { blobEnabled } from "@/lib/surface/blob";
import { dbEnabled } from "@/lib/surface/db";
import { startCheck } from "@/lib/webcheck/run";
import { convertUpload } from "@/lib/surface/upload";

export interface ImportState {
  error?: string;
  values?: { folder: string; target: string; name: string };
}

/**
 * Converts a folder on this machine into a new target. It reads local files by
 * path, so it is only enabled for local use: in development, or when
 * SURFACE_ALLOW_IMPORT=1 is set for a production build that only you can reach.
 */
export async function importTarget(_prev: ImportState, form: FormData): Promise<ImportState> {
  const values = {
    folder: String(form.get("folder") ?? "").trim().replace(/^"(.*)"$/, "$1"),
    target: String(form.get("target") ?? "").trim().toLowerCase(),
    name: String(form.get("name") ?? "").trim(),
  };

  if (!importEnabled())
    return { values, error: "Importing is disabled on this server. Use `npm run convert` on your own machine instead." };
  if (!values.folder) return { values, error: "Enter the path of the scan folder." };
  if (values.target && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(values.target))
    return { values, error: "The target should be a domain such as example.com." };

  let id: string;
  try {
    ({ id } = await importScan(values.folder, { target: values.target, id: values.name }));
  } catch (e) {
    return { values, error: friendly(e) };
  }

  revalidatePath("/");
  redirect(`/targets/${id}`);
}

/**
 * Converts a scan folder the browser has just uploaded to Blob (see
 * UploadTargetForm). Works on the hosted site; the result is
 * stored in the database (screenshots in Blob).
 */
export async function convertUploadedTarget(input: { uploadId: string; target: string; name: string; webCheck: boolean }): Promise<{ error: string }> {
  if (!blobEnabled()) return { error: "Uploads are not configured on this server." };
  const target = input.target.trim().toLowerCase();
  if (target && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(target)) return { error: "The target should be a domain such as example.com." };

  let id: string;
  try {
    ({ id } = await convertUpload(input.uploadId, { target, id: input.name.trim() }));
  } catch (e) {
    return { error: friendly(e) };
  }

  revalidatePath("/");
  // Ticked on the form together with the permission statement. The check page takes over from here.
  if (input.webCheck === true && dbEnabled()) {
    await startCheck(id, { includeOutside: false }).catch((e: unknown) => console.error("Web check did not start:", e instanceof Error ? e.message : e));
    redirect(`/targets/${id}/check`);
  }
  redirect(`/targets/${id}`);
}

/** Converter errors are written for the command line: reword them for the form. */
function friendly(e: unknown) {
  const msg = e instanceof Error ? e.message : "Conversion failed.";
  return /--target/.test(msg) ? "Could not work out the target domain from the files. Enter the root domain above and try again." : msg;
}

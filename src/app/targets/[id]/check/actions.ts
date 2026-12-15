"use server";

import { revalidatePath } from "next/cache";
import { dbEnabled } from "@/lib/surface/db";
import { SAFE_NAME } from "@/lib/surface/names";
import { startCheck, stopCheck } from "@/lib/webcheck/run";

export async function startWebCheck(id: string, input: { confirmed: boolean; includeOutside: boolean }): Promise<{ error?: string }> {
  if (!SAFE_NAME.test(id)) return { error: "Unknown target." };
  if (!dbEnabled()) return { error: "Web checks need the database. None is linked on this server." };
  if (input.confirmed !== true) return { error: "Confirm that you have permission first." };
  try {
    await startCheck(id, { includeOutside: input.includeOutside === true });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "The check could not be started." };
  }
  revalidatePath(`/targets/${id}/check`);
  return {};
}

export async function stopWebCheck(id: string) {
  if (!SAFE_NAME.test(id) || !dbEnabled()) return;
  await stopCheck(id);
  revalidatePath(`/targets/${id}/check`);
}

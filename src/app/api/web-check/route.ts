import { NextResponse } from "next/server";
import { dbEnabled } from "@/lib/surface/db";
import { stepCheck } from "@/lib/webcheck/run";

// One step of a running web check (see src/lib/webcheck/run.ts). The page calls this again
// and again until the check is done. It can only continue a check, never start one.
export const maxDuration = 300;

const UUID = /^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export async function POST(request: Request) {
  // Browsers attach the site password to requests from other sites too: refuse those.
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  if (!dbEnabled()) return NextResponse.json({ error: "No database is linked." }, { status: 503 });
  const body = (await request.json().catch(() => null)) as { checkId?: unknown } | null;
  if (typeof body?.checkId !== "string" || !UUID.test(body.checkId)) return NextResponse.json({ error: "Unknown check." }, { status: 400 });
  try {
    const p = await stepCheck(body.checkId);
    return p ? NextResponse.json(p) : NextResponse.json({ error: "Unknown check." }, { status: 404 });
  } catch (e) {
    console.error("Web check step failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "This step failed." }, { status: 500 });
  }
}

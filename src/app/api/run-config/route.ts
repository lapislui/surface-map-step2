import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { put } from "@vercel/blob";
import { NextResponse } from "next/server";
import { blobEnabled } from "@/lib/surface/blob";

const RUN_NAME_REGEX = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

interface RunConfigBody {
  domain?: string;
  strictChecking?: boolean;
  allowlist?: string[];
  runName?: string;
  apiKeys?: {
    VT_API_KEY?: string;
    CERTSPOTTER_API_KEY?: string;
    GITHUB_TOKEN?: string;
  };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as RunConfigBody;
    const runName = (body.runName || "").trim();

    if (!RUN_NAME_REGEX.test(runName)) {
      return NextResponse.json({ error: "Invalid run name." }, { status: 400 });
    }

    const config = {
      domain: (body.domain || "").trim(),
      strict_checking: Boolean(body.strictChecking),
      allowlist: Array.isArray(body.allowlist) ? body.allowlist : [],
      run_name: runName,
      api_keys: {
        VT_API_KEY: (body.apiKeys?.VT_API_KEY || "").trim(),
        CERTSPOTTER_API_KEY: (body.apiKeys?.CERTSPOTTER_API_KEY || "").trim(),
        GITHUB_TOKEN: (body.apiKeys?.GITHUB_TOKEN || "").trim(),
      },
    };

    const jsonText = `${JSON.stringify(config, null, 2)}\n`;
    const relPath = `results/${runName}/config.json`;

    if (blobEnabled()) {
      await put(relPath, jsonText, {
        access: "private",
        contentType: "application/json",
        addRandomSuffix: false,
        allowOverwrite: true,
      });
    }

    const baseDir = process.env.VERCEL ? os.tmpdir() : process.cwd();
    const outDir = path.join(baseDir, "results", runName);
    try {
      await mkdir(outDir, { recursive: true });
      await writeFile(path.join(outDir, "config.json"), jsonText, "utf8");
    } catch {
      // Fallback to OS temp dir if workspace is read-only
      const tmpDir = path.join(os.tmpdir(), "results", runName);
      await mkdir(tmpDir, { recursive: true });
      await writeFile(path.join(tmpDir, "config.json"), jsonText, "utf8");
    }

    return NextResponse.json({
      ok: true,
      path: relPath,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save config.json" },
      { status: 500 }
    );
  }
}

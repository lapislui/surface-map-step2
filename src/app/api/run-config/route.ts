import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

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
      return NextResponse.json(
        { error: "Invalid run name." },
        { status: 400 }
      );
    }

    const outDir = path.join(process.cwd(), "results", runName);
    await mkdir(outDir, { recursive: true });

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

    const configPath = path.join(outDir, "config.json");
    await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");

    return NextResponse.json({
      ok: true,
      path: `results/${runName}/config.json`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save config.json" },
      { status: 500 }
    );
  }
}

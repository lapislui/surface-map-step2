/**
 * Converts a folder of scan outputs into data/scans/<id>/surface.json and copies
 * the screenshots next to it.
 *
 *   npm run convert -- "C:\path\to\WEB-PEN"
 *   npm run convert -- "C:\path\to\scan.zip"
 *   npm run convert -- "C:\path\to\WEB-PEN" --target example.com --id client-a
 */
import path from "node:path";
import { importScan } from "../src/lib/converter/import";
import { plugins } from "../src/lib/converter/plugins";
import { closeDb } from "../src/lib/surface/db";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  if (process.argv.includes("--list-plugins")) {
    for (const p of plugins) console.log(`${p.id.padEnd(20)} ${p.label}`);
    return;
  }
  const scanDir = process.argv.slice(2).find((a, i, all) => !a.startsWith("--") && !all[i - 1]?.startsWith("--"));
  if (!scanDir) {
    console.error('Usage: npm run convert -- "<scan folder or .zip>" [--target example.com] [--id name]');
    process.exit(1);
  }

  const { model, outDir, screenshotsCopied, savedToDb } = await importScan(scanDir, { target: arg("target"), id: arg("id") });
  const copied = screenshotsCopied ? model.stats.screenshots : 0;

  const s = model.stats;
  console.log(`\nTarget: ${model.meta.target}`);
  console.log(`Subdomains ${s.subdomainsFound} | resolved ${s.subdomainsResolved} | live hosts ${s.liveHosts} | live URLs ${s.liveUrls}`);
  console.log(`IPs ${s.uniqueIps} | technologies ${s.technologies} | login pages ${s.loginPages} | screenshots ${copied}`);
  console.log(`Findings: ${Object.entries(s.findingsBySeverity).map(([k, v]) => `${k} ${v}`).join(", ")}`);
  console.log("\nPlug-ins used:");
  for (const p of model.meta.plugins) console.log(`  ${p.plugin.padEnd(20)} ${String(p.records).padStart(5)} records  ${p.files.join(", ")}`);
  if (model.meta.skippedFiles.length) {
    console.log("\nSkipped:");
    for (const f of model.meta.skippedFiles) console.log(`  ${f.file}: ${f.reason}`);
  }
  if (model.meta.warnings.length) {
    console.log("\nWarnings:");
    for (const w of model.meta.warnings) console.log(`  ${w}`);
  }
  console.log(`\nWrote ${path.join(outDir, "surface.json")}`);
  console.log(savedToDb ? "Saved to the database: the site shows it on the next page load." : "Not saved to a database (no DATABASE_URL).");
}

main()
  .catch((e) => {
    console.error("Conversion failed:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(closeDb);

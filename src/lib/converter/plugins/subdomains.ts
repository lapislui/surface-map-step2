import { nameMatches, type ToolPlugin } from "../plugin";
import { isHostname, lines } from "../util";

// Friendly names for the "<tool>_subs.txt" / "<tool>_all.txt" convention.
const TOOL_NAMES: Record<string, string> = {
  subfinder: "subfinder",
  crtsh: "crt.sh",
  certspotter: "certspotter",
  github: "github-subdomains",
  vt: "virustotal",
  amass: "amass",
  assetfinder: "assetfinder",
  chaos: "chaos",
  findomain: "findomain",
};

/** Passive subdomain lists: subfinder_subs.txt, vt_all.txt, subfinder.txt, passive_hosts.txt ... */
export const passiveSubdomains: ToolPlugin = {
  id: "passive-subdomains",
  label: "Passive subdomain discovery",
  match: (f) =>
    /^[a-z0-9-]+_(subs|all)\.txt$|^(passive|input)_hosts\.txt$/.test(f.name) || (f.ext === ".txt" && f.name.slice(0, -4) in TOOL_NAMES),
  async parse(f, ctx) {
    const prefix = f.name.split(/[_.]/)[0];
    const source = prefix === "passive" || prefix === "input" ? "passive-merge" : (TOOL_NAMES[prefix] ?? prefix);
    for (const l of lines(await ctx.readText(f))) {
      if (isHostname(l)) ctx.store.host(l, source);
    }
  },
};

/** DNS-resolved lists (dnsx/puredns output): active_master.txt, resolved_*.txt */
export const resolvedHosts: ToolPlugin = {
  id: "dnsx-resolved",
  label: "DNS resolution (dnsx)",
  match: nameMatches(/^(active_master|resolved_.*)\.txt$/),
  async parse(f, ctx) {
    for (const l of lines(await ctx.readText(f))) {
      if (isHostname(l)) ctx.store.host(l, "dnsx", { resolved: true });
    }
  },
};

/** Brute-forced subdomains that resolved: dnsx_brute*.txt */
export const bruteHosts: ToolPlugin = {
  id: "dnsx-bruteforce",
  label: "DNS brute force (dnsx)",
  match: nameMatches(/^dnsx_brute.*\.txt$/),
  async parse(f, ctx) {
    for (const l of lines(await ctx.readText(f))) {
      if (isHostname(l)) ctx.store.host(l, "dnsx-bruteforce", { resolved: true });
    }
  },
};

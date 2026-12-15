import type { ToolPlugin } from "../plugin";
import { isHostname, isIp, isUrl, lines } from "../util";

/** Tool state / logs that carry no asset data. */
export const toolState: ToolPlugin = {
  id: "tool-state",
  label: "Tool state & logs",
  match: (f) => [".cfg", ".err", ".log", ".lock"].includes(f.ext),
  parse(f, ctx) {
    ctx.skip(f, f.size === 0 ? "empty log/state file" : "tool state or log file, no asset data");
  },
};

/**
 * Catch-all for .txt files from tools nobody wrote a plug-in for yet.
 * Each line that is a URL, IP or hostname is imported and tagged with the file
 * name, so a new tool's output still shows up on the map on day one.
 */
export const genericList: ToolPlugin = {
  id: "generic-list",
  label: "Unrecognised list (auto-detected)",
  match: (f) => f.ext === ".txt",
  async parse(f, ctx) {
    const source = `unknown:${f.name}`;
    let used = 0;
    for (const l of lines(await ctx.readText(f))) {
      const token = l.split(/\s+/)[0];
      if (isUrl(token)) ctx.store.url(token, source);
      else if (isIp(token)) ctx.store.ip(token, source);
      else if (isHostname(token)) ctx.store.host(token, source);
      else continue;
      used++;
    }
    ctx.store.warnings.push(
      used
        ? `${f.rel}: no plug-in for this file, auto-imported ${used} entries. Add a plug-in for full detail.`
        : `${f.rel}: no plug-in and no recognisable lines`,
    );
  },
};

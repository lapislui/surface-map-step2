import type { SurfaceStore } from "./store";

export interface ScanFile {
  rel: string; // path relative to scan folder, forward slashes
  abs: string;
  name: string; // base name, lower-case
  ext: string; // ".txt", ".json", ...
  size: number;
}

export interface PluginContext {
  store: SurfaceStore;
  scanDir: string;
  readText(f: ScanFile): Promise<string>;
  readJson<T = unknown>(f: ScanFile): Promise<T>;
  /** Mark a file as intentionally not imported (shown in the report). */
  skip(f: ScanFile, reason: string): void;
}

/**
 * One plug-in per tool output. To support a new tool:
 *   1. add a file in ./plugins exporting a ToolPlugin
 *   2. register it in ./plugins/index.ts (order matters: first match wins)
 */
export interface ToolPlugin {
  id: string;
  label: string;
  match(f: ScanFile): boolean;
  parse(f: ScanFile, ctx: PluginContext): void | Promise<void>;
}

export const nameIs = (...names: string[]) => (f: ScanFile) => names.includes(f.name);
export const nameMatches = (re: RegExp) => (f: ScanFile) => re.test(f.name);

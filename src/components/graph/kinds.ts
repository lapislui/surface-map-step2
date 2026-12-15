import type { EdgeRel, NodeKind } from "@/lib/surface/graph";

export const KIND_META: Record<NodeKind, { label: string; plural: string; color: string; size: number; glyph: string }> = {
  target: { label: "Target", plural: "Target", color: "var(--signal)", size: 64, glyph: "◎" },
  host: { label: "Host", plural: "Hostnames", color: "#ebe8dd", size: 16, glyph: "" },
  ip: { label: "IP address", plural: "IP addresses", color: "#8fb8ff", size: 12, glyph: "" },
  url: { label: "URL", plural: "URLs / ports", color: "#7fe0c4", size: 9, glyph: "" },
  provider: { label: "Hosting provider", plural: "Providers", color: "#c6a7ff", size: 30, glyph: "☁" },
  service: { label: "CNAME target", plural: "CNAME targets", color: "#a58cff", size: 18, glyph: "↪" },
  range: { label: "Network range", plural: "Network ranges", color: "#ffd18f", size: 22, glyph: "▦" },
  external: { label: "External name", plural: "PTR / cert names", color: "#a8ada4", size: 11, glyph: "" },
  tech: { label: "Technology", plural: "Technologies", color: "#f0a3c8", size: 14, glyph: "" },
  finding: { label: "Finding", plural: "Findings", color: "var(--sev-high)", size: 26, glyph: "!" },
};

export const REL_META: Record<EdgeRel, { label: string; color: string; dashed?: boolean }> = {
  subdomain: { label: "subdomain of", color: "#3b443c" },
  resolves: { label: "resolves to", color: "#4f6a95" },
  cname: { label: "CNAME to", color: "#6d5ba8" },
  serves: { label: "serves", color: "#3f7a69" },
  "hosted-by": { label: "hosted by", color: "#6f5f96" },
  "in-range": { label: "inside range", color: "#8c7448" },
  ptr: { label: "reverse DNS", color: "#5d625b", dashed: true },
  cert: { label: "certificate names", color: "#8a6b3c", dashed: true },
  runs: { label: "runs", color: "#7d4f66" },
  affects: { label: "affects", color: "#a0522d", dashed: true },
  owns: { label: "seen for target", color: "#2c332d", dashed: true },
};

// Full attack-surface graph: every asset the converter knows about becomes a
// node, every relationship between them an edge. Both layouts (grouped columns
// and network clusters) are computed on the server, deterministically, once per
// scan file and cached, so the browser only has to draw them.

import {
  forceCollide,
  forceLink,
  forceSimulation,
  forceX,
  forceY,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from "d3-force";
import type { Severity, SurfaceModel } from "@/lib/converter/types";
import { worst } from "./view";

/** Bump when the graph or layout logic changes, so cached layouts are rebuilt. */
export const GRAPH_VERSION = 9;

export type NodeKind =
  | "target"
  | "host"
  | "ip"
  | "url"
  | "provider"
  | "service"
  | "range"
  | "external"
  | "tech"
  | "finding";

export type EdgeRel =
  | "subdomain" // target -> host
  | "resolves" // host -> ip
  | "cname" // host -> service (CNAME target)
  | "serves" // host -> url
  | "hosted-by" // ip -> provider, service -> provider
  | "in-range" // ip -> range
  | "ptr" // ip -> host/external (reverse DNS)
  | "cert" // host -> host/external (name on the TLS certificate)
  | "runs" // url -> tech
  | "affects" // finding -> asset
  | "owns"; // target -> range / orphan ip

export interface GNode {
  id: string;
  kind: NodeKind;
  label: string;
  sub?: string;
  x: number;
  y: number;
  severity: Severity | null;
  /** Short facts shown as chips: live, login, private, origin, out-of-scope... */
  flags: string[];
  /** Host name for nodes that have a host page. */
  host?: string;
  /** For url nodes: screenshot file name. */
  shot?: string;
  status?: number;
  degree: number;
  /** Region this node belongs to in the grouped view (GGroup.id). */
  group: string;
  /** Position in the grouped view (x/y is the network view). */
  gx: number;
  gy: number;
}

export interface GEdge {
  id: string;
  source: string;
  target: string;
  rel: EdgeRel;
}

export type SectionId = "issues" | "names" | "web" | "network" | "other";

/** A labelled column of the grouped view. */
export interface GSection {
  id: SectionId;
  label: string;
  hint: string;
  x: number;
  y: number;
  w: number;
  /** Title position in the network view (outside its clusters); null for the centre. */
  nx: number | null;
  ny: number | null;
}

/** A labelled box of related assets in the grouped view. */
export interface GGroup {
  id: string;
  section: SectionId;
  label: string;
  hint: string;
  kind: NodeKind;
  count: number;
  severity: Severity | null;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Cluster circle in the network view. */
  cx: number;
  cy: number;
  r: number;
}

export interface SurfaceGraph {
  nodes: GNode[];
  edges: GEdge[];
  counts: Record<NodeKind, number>;
  sections: GSection[];
  groups: GGroup[];
}

const PROVIDER_LABEL: Record<string, string> = {
  aws: "Amazon Web Services",
  azure: "Microsoft Azure",
  google: "Google",
  cloudfront: "AWS CloudFront",
  cloudflare: "Cloudflare",
  office365: "Microsoft 365",
};

const SERVICE_PROVIDER: [RegExp, string][] = [
  [/cloudfront\.net$/, "cloudfront"],
  [/amazonaws\.com$/, "aws"],
  [/(ghs\.google\.com|googlehosted\.com)$/, "google"],
  [/azure|cloudapp\.net|windows\.net$/, "azure"],
  [/cloudflare/, "cloudflare"],
  [/(outlook\.com|office\.com|office365\.com|cloud\.microsoft)$/, "office365"],
];

const ipToInt = (ip: string) => ip.split(".").reduce((a, b) => a * 256 + Number(b), 0);
function inCidr(ip: string, cidr: string) {
  const [base, bits] = cidr.split("/");
  const size = 2 ** (32 - Number(bits));
  const start = ipToInt(base);
  const x = ipToInt(ip);
  return x >= start && x < start + size;
}

const urlHostOf = (s: string) => {
  try {
    return new URL(s).hostname;
  } catch {
    return null;
  }
};


export function buildGraph(m: SurfaceModel): SurfaceGraph {
  const nodes = new Map<string, GNode>();
  const edges = new Map<string, GEdge>();
  const target = m.meta.target;

  const add = (n: Omit<GNode, "x" | "y" | "gx" | "gy" | "group" | "degree" | "flags" | "severity"> & Partial<GNode>) => {
    if (!nodes.has(n.id)) nodes.set(n.id, { x: 0, y: 0, gx: 0, gy: 0, group: "", degree: 0, flags: [], severity: null, ...n });
    return nodes.get(n.id)!;
  };
  const link = (source: string, targetId: string, rel: EdgeRel) => {
    if (source === targetId || !nodes.has(source) || !nodes.has(targetId)) return;
    const id = `${source}>${targetId}`;
    if (edges.has(id) || edges.has(`${targetId}>${source}`)) return;
    edges.set(id, { id, source, target: targetId, rel });
  };

  // --- findings first, so assets can pick up their severity -----------------
  const sevOf = new Map<string, Severity>();
  const bump = (key: string, s: Severity) => sevOf.set(key, worst(sevOf.get(key) ?? null, s)!);
  // Evidence lines usually start with the host they are about ("adm.example.com: IIS 8.5").
  const evidenceHosts = (f: SurfaceModel["findings"][number]) =>
    f.evidence.map((e) => e.split(/[\s:]/)[0]).filter((x) => x.includes(".") && !x.startsWith("http"));
  for (const f of m.findings)
    for (const a of [...f.assets, ...evidenceHosts(f)]) {
      bump(a, f.severity);
      const h = urlHostOf(a);
      if (h) bump(h, f.severity);
    }

  // --- target and hosts ------------------------------------------------------
  add({ id: `t:${target}`, kind: "target", label: target, host: target, sub: "target" });
  const hostIds = new Set(m.hosts.map((h) => h.name));

  for (const h of m.hosts) {
    if (h.name === target) continue;
    const flags = [
      h.live ? "live" : h.resolved ? "resolves" : "unresolved",
      ...(h.inScope ? [] : ["out-of-scope"]),
      ...h.tags.filter((t) => t !== "out-of-scope" && t !== "infra"),
    ];
    const short = h.name.endsWith("." + target) ? h.name.slice(0, -target.length - 1) : h.name;
    add({ id: `h:${h.name}`, kind: "host", label: short, sub: h.name, host: h.name, flags, severity: sevOf.get(h.name) ?? null });
  }
  for (const h of m.hosts) if (h.name !== target && h.inScope) link(`t:${target}`, `h:${h.name}`, "subdomain");

  const hostNode = (name: string) => (name === target ? `t:${target}` : `h:${name}`);

  // --- providers, services (CNAME targets), ranges -----------------------------
  const provider = (id: string) =>
    add({ id: `p:${id}`, kind: "provider", label: PROVIDER_LABEL[id] ?? id, sub: "hosting provider" }).id;

  for (const r of m.ipRanges)
    add({ id: `r:${r.cidr}`, kind: "range", label: r.cidr, sub: `${r.addresses.toLocaleString("en-US")} addresses` });

  for (const p of m.providers) {
    const sid = add({ id: `s:${p.name}`, kind: "service", label: p.name, sub: "CNAME target" }).id;
    const prov = SERVICE_PROVIDER.find(([re]) => re.test(p.name))?.[1];
    if (prov) link(sid, provider(prov), "hosted-by");
    for (const h of p.cnames) if (hostIds.has(h)) link(hostNode(h), sid, "cname");
  }

  // Aliases within the target (www -> root) are links between two of its own hosts.
  for (const h of m.hosts) for (const c of h.cnames) if (hostIds.has(c)) link(hostNode(h.name), hostNode(c), "cname");

  // --- IPs ---------------------------------------------------------------------
  for (const ip of m.ips) {
    const flags = [
      ...(ip.private ? ["private"] : []),
      ...(ip.originCandidate ? ["origin"] : []),
      ...(ip.kind ? [ip.kind] : []),
    ];
    const id = add({
      id: `ip:${ip.ip}`,
      kind: "ip",
      label: ip.ip,
      sub: ip.ptr ?? (ip.provider ? PROVIDER_LABEL[ip.provider] : undefined),
      flags,
      severity: sevOf.get(ip.ip) ?? null,
    }).id;
    for (const h of ip.hosts) if (hostIds.has(h)) link(hostNode(h), id, "resolves");
    if (ip.provider) link(id, provider(ip.provider), "hosted-by");
    for (const r of m.ipRanges) if (inCidr(ip.ip, r.cidr)) link(id, `r:${r.cidr}`, "in-range");
    if (ip.ptr) {
      const ptrId = hostIds.has(ip.ptr)
        ? hostNode(ip.ptr)
        : add({ id: `x:${ip.ptr}`, kind: "external", label: ip.ptr, sub: "reverse DNS name" }).id;
      link(id, ptrId, "ptr");
    }
  }
  // Host IPs the converter saw only on the host record.
  for (const h of m.hosts)
    for (const ip of h.ips) {
      if (!nodes.has(`ip:${ip}`)) add({ id: `ip:${ip}`, kind: "ip", label: ip, severity: sevOf.get(ip) ?? null });
      link(hostNode(h.name), `ip:${ip}`, "resolves");
    }

  // --- certificate names -------------------------------------------------------
  for (const h of m.hosts)
    for (const c of h.certNames) {
      if (c === h.name || c === `*.${target}`) continue;
      const cid = hostIds.has(c)
        ? hostNode(c)
        : nodes.has(`ip:${c}`)
          ? `ip:${c}`
          : add({ id: `x:${c}`, kind: "external", label: c, sub: "name on TLS certificate", severity: sevOf.get(c) ?? null }).id;
      link(hostNode(h.name), cid, "cert");
    }

  // --- URLs and technology -----------------------------------------------------
  for (const u of m.urls) {
    const flags = [
      ...(u.isLogin ? ["login"] : []),
      ...(u.scheme === "http" ? ["no-tls"] : []),
      ...(u.port !== 80 && u.port !== 443 ? [`port ${u.port}`] : []),
    ];
    const id = add({
      id: `u:${u.url}`,
      kind: "url",
      label: `${u.scheme}:${u.port}${u.path === "/" ? "" : u.path}`,
      sub: u.title || u.url,
      host: u.host,
      flags,
      shot: u.screenshot,
      status: u.status,
      severity: sevOf.get(u.url) ?? null,
    }).id;
    if (!hostIds.has(u.host) && !nodes.has(`h:${u.host}`))
      add({ id: `h:${u.host}`, kind: "host", label: u.host, sub: u.host, host: u.host, flags: ["live"] });
    link(hostNode(u.host), id, "serves");
    for (const t of u.tech) {
      const name = t.split(":")[0];
      link(id, add({ id: `tech:${name}`, kind: "tech", label: name, sub: "technology" }).id, "runs");
    }
  }

  // --- findings ------------------------------------------------------------------
  for (const f of m.findings) {
    const fid = add({ id: `f:${f.id}`, kind: "finding", label: f.title, sub: f.id, severity: f.severity }).id;
    for (const a of new Set([...f.assets, ...evidenceHosts(f)])) {
      const candidates = [`u:${a}`, `ip:${a}`, hostNode(a), `x:${a}`];
      const hit = candidates.find((c) => nodes.has(c)) ?? (urlHostOf(a) ? hostNode(urlHostOf(a)!) : null);
      if (hit) link(fid, hit, "affects");
    }
  }

  // Anything not connected to the target (IPs seen only in ASN/CDN lists, an IP
  // and its PTR name, lone ranges) hangs off the target by its best-connected node.
  const parent = new Map([...nodes.keys()].map((id) => [id, id]));
  const find = (id: string): string => {
    while (parent.get(id) !== id) {
      parent.set(id, parent.get(parent.get(id)!)!);
      id = parent.get(id)!;
    }
    return id;
  };
  for (const e of edges.values()) parent.set(find(e.source), find(e.target));
  const deg = new Map<string, number>();
  for (const e of edges.values()) {
    deg.set(e.source, (deg.get(e.source) ?? 0) + 1);
    deg.set(e.target, (deg.get(e.target) ?? 0) + 1);
  }
  const rootSet = find(`t:${target}`);
  const anchor = new Map<string, GNode>();
  for (const n of nodes.values()) {
    const c = find(n.id);
    if (c === rootSet || n.kind === "tech") continue;
    const best = anchor.get(c);
    if (!best || (deg.get(n.id) ?? 0) > (deg.get(best.id) ?? 0)) anchor.set(c, n);
  }
  for (const n of anchor.values()) link(`t:${target}`, n.id, "owns");
  for (const e of edges.values()) {
    nodes.get(e.source)!.degree++;
    nodes.get(e.target)!.degree++;
  }

  const { sections, groups } = groupLayout(m, [...nodes.values()], [...edges.values()]);
  clusterLayout([...nodes.values()], [...edges.values()], groups, sections);

  const counts = Object.fromEntries(
    (["target", "host", "ip", "url", "provider", "service", "range", "external", "tech", "finding"] as NodeKind[]).map(
      (k) => [k, 0],
    ),
  ) as Record<NodeKind, number>;
  for (const n of nodes.values()) counts[n.kind]++;

  return { nodes: [...nodes.values()], edges: [...edges.values()], counts, sections, groups };
}

// ---- network layout: labelled clusters ----------------------------------------------
//
// Each group of the grouped view becomes a circular cluster. Inside a cluster,
// nodes sit on a sunflower spiral (most important in the middle), so nothing
// overlaps and every cluster reads as one block. The clusters themselves are
// packed by a small force simulation: pulled towards the side of the map their
// column belongs to, attracted to the clusters they share links with, and kept
// apart by their radius.

/** Distance between neighbouring nodes inside a cluster, per kind (room for labels). */
const SPACING: Record<NodeKind, number> = {
  target: 0,
  finding: 120,
  host: 74,
  url: 60,
  ip: 66,
  range: 96,
  provider: 120,
  service: 96,
  external: 86,
  tech: 74,
};

/** Where each column's clusters gather around the target (radians; y grows downwards). */
const SECTION_ANGLE: Record<SectionId, number | null> = {
  issues: null, // the centre
  names: -Math.PI * 0.72,
  web: -Math.PI * 0.22,
  network: Math.PI * 0.3,
  other: Math.PI * 0.8,
};

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const CLUSTER_PAD = 46;

type ClusterSim = SimulationNodeDatum & { id: string; r: number; room: number; section: SectionId };

/**
 * Space a cluster needs: its circle plus its title, which sits above it. Zoomed
 * out the title is drawn at roughly 60 map units per line, ~30 per character.
 */
const clusterRoom = (g: GGroup, r: number) => Math.max(r + 70, ((g.label.length + 5) * 30) / 2);
type ClusterLink = SimulationLinkDatum<ClusterSim> & { weight: number };

function clusterLayout(all: GNode[], allEdges: GEdge[], groups: GGroup[], sections: GSection[]) {
  const members = new Map<string, GNode[]>();
  for (const n of all) members.set(n.group, [...(members.get(n.group) ?? []), n]);

  // Spiral offsets inside each cluster, in the grouped view's order (already sorted
  // by severity, liveness and importance).
  const offset = new Map<string, [number, number]>();
  const radius = new Map<string, number>();
  for (const g of groups) {
    const list = (members.get(g.id) ?? []).sort((a, b) => a.gy - b.gy || a.gx - b.gx);
    const c = SPACING[g.kind] / 1.75;
    let far = 0;
    list.forEach((n, i) => {
      const r = list.length === 1 ? 0 : c * Math.sqrt(i + 0.5);
      const a = i * GOLDEN;
      offset.set(n.id, [Math.cos(a) * r, Math.sin(a) * r]);
      far = Math.max(far, r);
    });
    radius.set(g.id, Math.max(g.kind === "target" ? 70 : 90, far + CLUSTER_PAD));
  }

  // How strongly clusters are linked: number of edges between their members.
  const weights = new Map<string, number>();
  const groupOf = new Map(all.map((n) => [n.id, n.group]));
  for (const e of allEdges) {
    if (e.rel === "owns") continue;
    const a = groupOf.get(e.source)!;
    const b = groupOf.get(e.target)!;
    if (a === b) continue;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    weights.set(key, (weights.get(key) ?? 0) + 1);
  }
  const maxW = Math.max(1, ...weights.values());

  const sims: ClusterSim[] = groups.map((g, i) => ({
    id: g.id,
    r: radius.get(g.id)!,
    room: clusterRoom(g, radius.get(g.id)!),
    section: g.section,
    // Deterministic start on a ring, in column order.
    x: Math.cos((i / groups.length) * Math.PI * 2) * 600,
    y: Math.sin((i / groups.length) * Math.PI * 2) * 600,
  }));
  const target = sims.find((s) => s.id === "issues:target");
  if (target) {
    target.fx = 0;
    target.fy = 0;
  }
  const links: ClusterLink[] = [...weights.entries()].map(([key, weight]) => {
    const [source, targetId] = key.split("|");
    return { source, target: targetId, weight };
  });

  const reach = 1000;
  forceSimulation(sims)
    .force(
      "link",
      forceLink<ClusterSim, ClusterLink>(links)
        .id((d) => d.id)
        .distance((l) => (l.source as ClusterSim).room + (l.target as ClusterSim).room + 40)
        .strength((l) => 0.005 + 0.05 * Math.sqrt(l.weight / maxW)),
    )
    .force("collide", forceCollide<ClusterSim>((d) => d.room + 40).strength(1).iterations(6))
    .force(
      "x",
      forceX<ClusterSim>((d) => {
        const a = SECTION_ANGLE[d.section];
        return a === null ? 0 : Math.cos(a) * (reach + d.room);
      }).strength((d) => (SECTION_ANGLE[d.section] === null ? 0.3 : 0.35)),
    )
    .force(
      "y",
      forceY<ClusterSim>((d) => {
        const a = SECTION_ANGLE[d.section];
        return a === null ? 0 : Math.sin(a) * (reach + d.room);
      }).strength((d) => (SECTION_ANGLE[d.section] === null ? 0.3 : 0.35)),
    )
    .stop()
    .tick(500);

  const centre = new Map(sims.map((s) => [s.id, [Math.round(s.x ?? 0), Math.round(s.y ?? 0)] as const]));
  for (const g of groups) {
    const [cx, cy] = centre.get(g.id)!;
    g.cx = cx;
    g.cy = cy;
    g.r = Math.round(radius.get(g.id)!);
  }
  // Each column's title sits just beyond its outermost cluster, on its side of the map.
  for (const sec of sections) {
    const a = SECTION_ANGLE[sec.id];
    if (a === null) continue;
    const cs = sims.filter((c) => c.section === sec.id);
    const reachOut = Math.max(...cs.map((c) => Math.hypot(c.x ?? 0, c.y ?? 0) + c.room), 0) + 160;
    sec.nx = Math.round(Math.cos(a) * reachOut);
    sec.ny = Math.round(Math.sin(a) * reachOut);
  }
  for (const n of all) {
    const [cx, cy] = centre.get(n.group)!;
    const [dx, dy] = offset.get(n.id) ?? [0, 0];
    n.x = Math.round(cx + dx);
    n.y = Math.round(cy + dy);
  }
}

// ---- grouped layout ------------------------------------------------------------------
//
// Five columns, read left to right the way an attacker would: what is wrong, which
// names exist, which web services answer, where they run, and what they are built
// with. Each column holds labelled regions; each region lays its nodes on a grid.

const SECTIONS: { id: SectionId; label: string; hint: string; width: number }[] = [
  { id: "issues", label: "Issues", hint: "What needs attention first", width: 640 },
  { id: "names", label: "Names", hint: "Every hostname found, by where it is hosted", width: 1180 },
  { id: "web", label: "Web services", hint: "Every site and port that answered", width: 1180 },
  { id: "network", label: "Network", hint: "IP addresses, providers, ranges and third parties", width: 960 },
  { id: "other", label: "Context", hint: "Technology in use and names seen elsewhere", width: 960 },
];

/** Grid cell per kind: room for the mark and its label. */
const CELL: Record<NodeKind, [number, number]> = {
  target: [560, 170],
  finding: [292, 96],
  host: [192, 92],
  url: [192, 92],
  ip: [156, 84],
  range: [184, 84],
  provider: [228, 96],
  service: [228, 84],
  external: [228, 84],
  tech: [156, 84],
};

const COL_GAP = 180;
const GROUP_GAP = 56;
const PAD = 26;
const HEAD = 112;
const SECTION_HEAD = 120;

interface GroupSpec {
  id: string;
  section: SectionId;
  label: string;
  hint: string;
  kind: NodeKind;
  /** Lower first within a column. */
  order: number;
}

const SEV_RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
const sevRank = (s: Severity | null) => (s ? SEV_RANK[s] ?? 5 : 6);

function groupLayout(m: SurfaceModel, all: GNode[], allEdges: GEdge[]) {
  // Where does each host live? CNAME evidence first, then the provider of most of its IPs.
  const ipProvider = new Map(m.ips.filter((i) => i.provider).map((i) => [i.ip, i.provider!]));
  const out = new Map<string, string[]>();
  for (const e of allEdges) out.set(e.source, [...(out.get(e.source) ?? []), e.target]);
  const hostProvider = (n: GNode) => {
    const targets = out.get(n.id) ?? [];
    for (const t of targets)
      if (t.startsWith("s:")) {
        const p = SERVICE_PROVIDER.find(([re]) => re.test(t.slice(2)))?.[1];
        if (p) return p;
      }
    const counts = new Map<string, number>();
    for (const t of targets)
      if (t.startsWith("ip:")) {
        const p = ipProvider.get(t.slice(3));
        if (p) counts.set(p, (counts.get(p) ?? 0) + 1);
      }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  };
  const provName = (p: string) => PROVIDER_LABEL[p] ?? p;

  const specs = new Map<string, GroupSpec>();
  const spec = (g: GroupSpec) => (specs.has(g.id) ? specs.get(g.id)! : specs.set(g.id, g).get(g.id)!).id;

  for (const n of all) {
    switch (n.kind) {
      case "target":
        n.group = spec({ id: "issues:target", section: "issues", label: "Your domain", hint: "The scan started here", kind: "target", order: 0 });
        break;
      case "finding":
        n.group = spec({ id: "issues:findings", section: "issues", label: "Findings", hint: "Most serious first: click one to see what it affects", kind: "finding", order: 1 });
        break;
      case "host": {
        if (n.flags.includes("out-of-scope")) {
          n.group = spec({ id: "names:oos", section: "names", label: "Related names outside your domain", hint: "Linked to your sites, owned by someone else", kind: "host", order: 90 });
        } else if (n.flags.includes("unresolved")) {
          n.group = spec({ id: "names:unresolved", section: "names", label: "Names that do not resolve", hint: "Listed publicly but point nowhere today: often forgotten records", kind: "host", order: 80 });
        } else {
          const p = hostProvider(n);
          n.group = p
            ? spec({ id: `names:${p}`, section: "names", label: `Hosted on ${provName(p)}`, hint: "Names that point at this provider", kind: "host", order: 10 })
            : spec({ id: "names:other", section: "names", label: "Other or unknown hosting", hint: "Resolve, but the owner of the address is not known", kind: "host", order: 50 });
        }
        break;
      }
      case "url": {
        const port = n.flags.find((f) => f.startsWith("port "));
        n.group = n.flags.includes("login")
          ? spec({ id: "web:login", section: "web", label: "Login pages", hint: "Places where someone can try a password", kind: "url", order: 0 })
          : port
            ? spec({ id: "web:ports", section: "web", label: "Unusual ports", hint: "Services on ports other than 80 and 443", kind: "url", order: 10 })
            : n.flags.includes("no-tls")
              ? spec({ id: "web:http", section: "web", label: "Unencrypted (HTTP)", hint: "Traffic can be read or changed on the way", kind: "url", order: 20 })
              : spec({ id: "web:https", section: "web", label: "Encrypted (HTTPS)", hint: "Sites served over TLS", kind: "url", order: 30 });
        break;
      }
      case "ip": {
        const ip = m.ips.find((i) => i.ip === n.label);
        n.group = n.flags.includes("private")
          ? spec({ id: "network:private", section: "network", label: "Private addresses", hint: "Internal addresses that leaked into public records", kind: "ip", order: 40 })
          : ip?.provider
            ? spec({ id: `network:ip:${ip.provider}`, section: "network", label: `IPs at ${provName(ip.provider)}`, hint: ip.kind === "cdn" || ip.kind === "waf" ? "Shared edge network in front of your sites" : "Servers rented from this provider", kind: "ip", order: 10 })
            : spec({ id: "network:ip:other", section: "network", label: "IPs with no known provider", hint: "Often your own servers: possible direct origin", kind: "ip", order: 20 });
        break;
      }
      case "provider":
        n.group = spec({ id: "network:providers", section: "network", label: "Hosting providers", hint: "Companies running your infrastructure", kind: "provider", order: 0 });
        break;
      case "service":
        n.group = spec({ id: "network:cname", section: "network", label: "Third-party services (CNAME)", hint: "Names you point at someone else's platform", kind: "service", order: 30 });
        break;
      case "range":
        n.group = spec({ id: "network:ranges", section: "network", label: "Network ranges", hint: "Address blocks registered to the organisation", kind: "range", order: 50 });
        break;
      case "external":
        n.group = spec({ id: "other:names", section: "other", label: "Reverse DNS and certificate names", hint: "Names found on IPs and TLS certificates", kind: "external", order: 10 });
        break;
      case "tech":
        n.group = spec({ id: "other:tech", section: "other", label: "Technology in use", hint: "Software detected on the sites: most used first", kind: "tech", order: 0 });
        break;
    }
  }

  const members = new Map<string, GNode[]>();
  for (const n of all) members.set(n.group, [...(members.get(n.group) ?? []), n]);
  const usage = new Map<string, number>();
  for (const e of allEdges) if (e.rel === "runs") usage.set(e.target, (usage.get(e.target) ?? 0) + 1);

  const sortKey = (n: GNode) => {
    if (n.kind === "tech") return [-(usage.get(n.id) ?? 0), n.label] as const;
    const live = n.flags.includes("live") ? 0 : 1;
    const sub = n.kind === "url" ? `${n.host ?? ""} ${n.label}` : n.kind === "ip" ? n.label.split(".").map((x) => x.padStart(3, "0")).join(".") : n.label;
    return [sevRank(n.severity) * 10 + live - n.degree / 1000, sub] as const;
  };

  const sections: GSection[] = [];
  const groups: GGroup[] = [];
  let x = 0;
  for (const sec of SECTIONS) {
    const inSec = [...specs.values()].filter((g) => g.section === sec.id);
    if (!inSec.length) continue; // e.g. no web phase in this scan yet
    // Provider groups: the bigger first.
    inSec.sort((a, b) => a.order - b.order || (members.get(b.id)?.length ?? 0) - (members.get(a.id)?.length ?? 0) || a.label.localeCompare(b.label));
    let y = SECTION_HEAD;
    for (const g of inSec) {
      const list = (members.get(g.id) ?? []).sort((a, b) => {
        const [ka, sa] = sortKey(a);
        const [kb, sb] = sortKey(b);
        return ka - kb || sa.localeCompare(sb);
      });
      const [cw, ch] = CELL[g.kind];
      const inner = sec.width - PAD * 2;
      const cols = Math.max(1, Math.floor(inner / cw));
      const rows = Math.ceil(list.length / cols);
      const offset = (inner - Math.min(cols, list.length) * cw) / 2;
      list.forEach((n, i) => {
        n.gx = Math.round(x + PAD + offset + (i % cols) * cw + cw / 2);
        n.gy = Math.round(y + HEAD + Math.floor(i / cols) * ch + ch / 2 - 12);
      });
      const h = HEAD + rows * ch + PAD / 2;
      groups.push({
        id: g.id,
        section: g.section,
        label: g.label,
        hint: g.hint,
        kind: g.kind,
        count: list.length,
        severity: list.reduce<Severity | null>((s, n) => (n.kind === "finding" || n.kind === "target" ? s : worst(s, n.severity)), null),
        x,
        y,
        w: sec.width,
        h,
        cx: 0,
        cy: 0,
        r: 0,
      });
      y += h + GROUP_GAP;
    }
    sections.push({ id: sec.id, label: sec.label, hint: sec.hint, x, y: 0, w: sec.width, nx: null, ny: null });
    x += sec.width + COL_GAP;
  }
  return { sections, groups };
}

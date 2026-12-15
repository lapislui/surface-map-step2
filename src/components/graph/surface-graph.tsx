"use client";

import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Panel,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useReactFlow,
  useViewportStore,
  type Edge,
  type Node,
  type NodeChangeset,
  type NodeProps,
} from "@xyflow/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { EdgeRel, GGroup, GNode, GSection, NodeKind, SurfaceGraph as Graph } from "@/lib/surface/graph";
import { KIND_META, REL_META } from "./kinds";
import { EASE, SEV_COLOR, SeverityBadge, hostHref, sevColor, shotUrl } from "../ui";

type AssetData = { n: GNode; dist: number };
type AssetNode = Node<AssetData, "asset">;
type RegionNode = Node<{ g: GGroup; active: boolean }, "region">;
type SectionNode = Node<{ s: GSection; count: number; centred?: boolean }, "section">;
type ClusterNode = Node<{ g: GGroup; active: boolean }, "cluster">;
type MapNode = AssetNode | RegionNode | SectionNode | ClusterNode;
export type MapMode = "grouped" | "network";

const ALWAYS_LABELLED: NodeKind[] = ["target", "provider", "finding", "range"];
const KINDS = Object.keys(KIND_META) as NodeKind[];

// ---- node ---------------------------------------------------------------------

const center = { left: "50%", top: "50%", opacity: 0, width: 1, height: 1, minWidth: 0, minHeight: 0, border: 0 };

const AssetNodeView = memo(function AssetNodeView({ data, selected }: NodeProps<AssetNode>) {
  const { n } = data;
  const meta = KIND_META[n.kind];
  const color = n.kind === "finding" ? sevColor(n.severity) : meta.color;
  const size = n.kind === "host" ? meta.size + Math.min(n.degree, 12) : meta.size;
  const unresolved = n.flags.includes("unresolved");
  const outOfScope = n.flags.includes("out-of-scope");

  const shape =
    n.kind === "ip" || n.kind === "range"
      ? "rounded-[4px]"
      : n.kind === "url"
        ? "rotate-45 rounded-[2px]"
        : n.kind === "tech" || n.kind === "service"
          ? "rounded-md"
          : "rounded-full";

  const filled = !(unresolved || n.kind === "external" || outOfScope);

  return (
    <div className="asset-in relative grid place-items-center" style={{ animationDelay: `${data.dist}s` }}>
      <span className="asset-dot relative grid place-items-center">
      {n.severity && n.kind !== "finding" && (
        <span
          className={`absolute ${shape} ${n.severity === "high" || n.severity === "critical" ? "ping-ring" : ""}`}
          style={{ inset: -4, border: `2px solid ${sevColor(n.severity)}` }}
        />
      )}
      <span
        className={`grid place-items-center ${shape} transition-transform duration-200 ${selected ? "scale-125" : "hover:scale-125"}`}
        style={{
          width: size,
          height: size,
          background: filled ? color : "var(--ink)",
          border: filled ? "none" : `1.5px ${n.kind === "external" ? "dashed" : "solid"} ${color}`,
          boxShadow: selected ? `0 0 0 3px var(--ink), 0 0 0 5px var(--signal)` : n.kind === "target" ? "0 0 50px rgb(198 243 107 / 0.35)" : undefined,
          opacity: unresolved ? 0.75 : 1,
        }}
      >
        {meta.glyph && (
          <span className={`font-mono ${n.kind === "target" ? "text-2xl" : "text-xs"} ${n.kind === "url" ? "-rotate-45" : ""}`} style={{ color: "var(--ink)" }}>
            {meta.glyph}
          </span>
        )}
      </span>
      </span>
      <span
        className={`asset-label pointer-events-none absolute top-full mt-1.5 max-w-56 truncate rounded px-1 text-center whitespace-nowrap ${
          ALWAYS_LABELLED.includes(n.kind) ? "always text-[12px]" : "text-[10px]"
        } ${n.kind === "target" ? "font-display !text-lg" : "font-mono"}`}
        style={{ color: n.kind === "finding" ? color : unresolved ? "var(--faint)" : "var(--paper)" }}
      >
        {n.label}
      </span>
      <Handle type="target" position={Position.Top} style={center} isConnectable={false} />
      <Handle type="source" position={Position.Bottom} style={center} isConnectable={false} />
    </div>
  );
});

// A labelled box of related assets (grouped view only).
const RegionNodeView = memo(function RegionNodeView({ data }: NodeProps<RegionNode>) {
  const { g, active } = data;
  return (
    <div
      className={`h-full w-full rounded-[28px] border transition-colors duration-300 ${
        active ? "border-signal/60 bg-panel/70" : "border-line bg-panel/30 hover:border-line-2 hover:bg-panel/50"
      }`}
    >
      <div className="flex items-start gap-3 px-[26px] pt-5">
        <span className="mt-[0.35em] size-3 shrink-0 rounded-full" style={{ background: KIND_META[g.kind].color }} />
        <div className="min-w-0 flex-1">
          <p className="region-title truncate font-display">{g.label}</p>
          <p className="region-hint mt-1 truncate text-muted">{g.hint}</p>
        </div>
        <span className="region-title font-mono text-faint">{g.count}</span>
        {g.severity && (
          <span className="mt-[0.35em] size-3 shrink-0 rounded-full" title={`Worst issue: ${g.severity}`} style={{ background: sevColor(g.severity) }} />
        )}
      </div>
    </div>
  );
});

// Column title (grouped view only).
const SectionNodeView = memo(function SectionNodeView({ data }: NodeProps<SectionNode>) {
  return (
    <div className={`h-full w-full px-2 ${data.centred ? "text-center" : ""}`}>
      <p className="section-title font-display">
        {data.s.label} <span className="font-mono text-[0.32em] text-faint">{data.count}</span>
      </p>
      <p className="region-hint mt-2 text-muted">{data.s.hint}</p>
    </div>
  );
});

// A circle of related assets with its title above (network view only).
const ClusterNodeView = memo(function ClusterNodeView({ data }: NodeProps<ClusterNode>) {
  const { g, active } = data;
  const color = KIND_META[g.kind].color;
  return (
    <div className="relative h-full w-full">
      <div
        className="absolute inset-0 rounded-full border-[1.5px] transition-[background-color,border-color] duration-300"
        style={{
          borderColor: active ? "var(--signal)" : `color-mix(in srgb, ${color} 38%, transparent)`,
          borderStyle: active ? "solid" : "dashed",
          background: `color-mix(in srgb, ${color} ${active ? 9 : 4}%, transparent)`,
        }}
      />
      <div className="pointer-events-none absolute bottom-full left-1/2 mb-2 flex -translate-x-1/2 items-baseline gap-2 whitespace-nowrap">
        <span className="size-[0.55em] shrink-0 self-center rounded-full region-title" style={{ background: color }} />
        <span className="region-title font-display" style={{ color: active ? "var(--signal)" : "var(--paper)" }}>
          {g.label}
        </span>
        <span className="region-title font-mono text-faint">{g.count}</span>
        {g.severity && (
          <span className="size-[0.45em] shrink-0 self-center rounded-full region-title" style={{ background: sevColor(g.severity) }} />
        )}
      </div>
      <Handle type="target" position={Position.Top} style={center} isConnectable={false} />
      <Handle type="source" position={Position.Bottom} style={center} isConnectable={false} />
    </div>
  );
});

const nodeTypes = { asset: AssetNodeView, region: RegionNodeView, section: SectionNodeView, cluster: ClusterNodeView };

// ---- graph ----------------------------------------------------------------------

interface Props {
  id: string;
  graph: Graph;
  focus?: string;
  layer?: NodeKind;
  view?: MapMode;
}

export function SurfaceGraph(props: Props) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}

const groupNodeId = (g: string) => `grp:${g}`;
const clusterNodeId = (g: string) => `cl:${g}`;

function buildNodes(graph: Graph, mode: MapMode): MapNode[] {
  const maxX = Math.max(...graph.nodes.map((n) => n.gx), 1);
  const maxD = Math.max(...graph.nodes.map((n) => Math.hypot(n.x, n.y)), 1);
  const assets: AssetNode[] = graph.nodes.map((n) => ({
    id: n.id,
    type: "asset",
    position: mode === "grouped" ? { x: n.gx, y: n.gy } : { x: n.x, y: n.y },
    data: { n, dist: Math.round((mode === "grouped" ? n.gx / maxX : Math.hypot(n.x, n.y) / maxD) * 120) / 100 },
    zIndex: n.kind === "target" ? 5 : n.kind === "finding" ? 4 : 1,
    draggable: mode === "network",
  }));
  if (mode === "network") {
    const clusters: ClusterNode[] = graph.groups.map((g) => ({
      id: clusterNodeId(g.id),
      type: "cluster",
      position: { x: g.cx, y: g.cy },
      width: g.r * 2,
      height: g.r * 2,
      data: { g, active: false },
      draggable: false,
      zIndex: -1,
    }));
    const titles: SectionNode[] = graph.sections
      .filter((s) => s.nx !== null && s.ny !== null)
      .map((s) => ({
        id: `sec:${s.id}`,
        type: "section",
        position: { x: s.nx!, y: s.ny! },
        width: 1600,
        height: 200,
        data: { s, count: graph.groups.filter((g) => g.section === s.id).reduce((a, g) => a + g.count, 0), centred: true },
        draggable: false,
        zIndex: -2,
      }));
    return [...titles, ...clusters, ...assets];
  }

  const sections: SectionNode[] = graph.sections.map((s) => ({
    id: `sec:${s.id}`,
    type: "section",
    position: { x: s.x + s.w / 2, y: 10 },
    width: s.w,
    height: 180,
    data: { s, count: graph.groups.filter((g) => g.section === s.id).reduce((a, g) => a + g.count, 0) },
    draggable: false,
    zIndex: -2,
  }));
  const regions: RegionNode[] = graph.groups.map((g) => ({
    id: groupNodeId(g.id),
    type: "region",
    position: { x: g.x + g.w / 2, y: g.y + g.h / 2 },
    width: g.w,
    height: g.h,
    data: { g, active: false },
    draggable: false,
    zIndex: -1,
  }));
  return [...sections, ...regions, ...assets];
}

function Canvas({ id, graph, focus, layer, view }: Props) {
  const rf = useReactFlow();
  const router = useRouter();
  const wrap = useRef<HTMLDivElement>(null);

  const byId = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);
  const groupById = useMemo(() => new Map(graph.groups.map((g) => [g.id, g])), [graph.groups]);
  const sectionLabel = useMemo(() => new Map(graph.sections.map((s) => [s.id, s.label])), [graph.sections]);
  const members = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const n of graph.nodes) (m.get(n.group) ?? m.set(n.group, new Set()).get(n.group)!).add(n.id);
    return m;
  }, [graph.nodes]);
  const adjacency = useMemo(() => {
    const m = new Map<string, { id: string; rel: EdgeRel; out: boolean }[]>();
    for (const e of graph.edges) {
      (m.get(e.source) ?? m.set(e.source, []).get(e.source)!).push({ id: e.target, rel: e.rel, out: true });
      (m.get(e.target) ?? m.set(e.target, []).get(e.target)!).push({ id: e.source, rel: e.rel, out: false });
    }
    return m;
  }, [graph.edges]);

  const resolveFocus = (f?: string) =>
    f && byId.has(f) ? f : f && byId.has(`h:${f}`) ? `h:${f}` : f && byId.has(`t:${f}`) ? `t:${f}` : null;

  const [mode, setMode] = useState<MapMode>(view ?? "grouped");
  const [morph, setMorph] = useState(false);
  const [selected, setSelected] = useState<string | null>(() => resolveFocus(focus));
  const [activeGroup, setActiveGroup] = useState<string | null>(null);
  const [hiddenKinds, setHiddenKinds] = useState<Set<NodeKind>>(new Set());
  const [highlight, setHighlight] = useState<NodeKind | null>(layer ?? null);
  const [showLinks, setShowLinks] = useState(false);
  // null = automatic: open from md up, closed on phones.
  const [navOpen, setNavOpen] = useState<boolean | null>(null);

  // Nodes live in state so the network view can be dragged; rebuilt when the view changes.
  const base = useMemo(() => buildNodes(graph, mode), [graph, mode]);
  const [nodes, setNodes] = useState<MapNode[]>(base);
  const [prevBase, setPrevBase] = useState(base);
  if (base !== prevBase) {
    setPrevBase(base);
    setNodes(base);
  }

  const neighbours = useMemo(() => {
    if (!selected) return null;
    return new Set([selected, ...(adjacency.get(selected) ?? []).map((a) => a.id)]);
  }, [selected, adjacency]);
  const groupSet = activeGroup ? (members.get(activeGroup) ?? null) : null;

  const viewNodes = useMemo(
    () =>
      nodes.map((nd): MapNode => {
        if (nd.type === "region" || nd.type === "cluster") {
          const active = nd.data.g.id === activeGroup;
          return {
            ...nd,
            hidden: hiddenKinds.has(nd.data.g.kind),
            data: nd.data.active === active ? nd.data : { ...nd.data, active },
            className: (activeGroup && !active) || (neighbours && nd.type === "cluster") ? "is-faded" : "",
          } as MapNode;
        }
        if (nd.type === "section") return nd;
        const k = nd.data.n.kind;
        const focusSet = neighbours ?? groupSet;
        const dim = focusSet ? !focusSet.has(nd.id) : highlight ? k !== highlight && k !== "target" : false;
        return {
          ...nd,
          hidden: hiddenKinds.has(k),
          selected: nd.id === selected,
          className: dim ? "is-dim" : neighbours?.has(nd.id) ? "is-near" : "",
        };
      }),
    [nodes, neighbours, groupSet, activeGroup, highlight, hiddenKinds, selected],
  );

  const edges = useMemo<Edge[]>(
    () =>
      graph.edges.map((e) => {
        const hot = !!selected && (e.source === selected || e.target === selected);
        const warm = !selected && !!groupSet && (groupSet.has(e.source) || groupSet.has(e.target));
        const meta = REL_META[e.rel];
        const kindHidden = hiddenKinds.has(byId.get(e.source)!.kind) || hiddenKinds.has(byId.get(e.target)!.kind);
        // Tech links every site to every library: only draw them for what is in focus.
        // The grouped view draws links only for the focused node or group, unless asked.
        // "Runs" lines (site -> library) only for a selected node or the Technology group itself.
        const techFocus = activeGroup ? groupById.get(activeGroup)?.kind === "tech" : false;
        const hidden = kindHidden || (e.rel === "runs" && !hot && !(warm && techFocus)) || (!hot && !warm && !showLinks);
        const dim = selected
          ? !hot
          : highlight
            ? byId.get(e.source)!.kind !== highlight && byId.get(e.target)!.kind !== highlight
            : false;
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          type: "straight",
          hidden,
          animated: hot,
          zIndex: hot ? 3 : warm ? 2 : 0,
          style: {
            stroke: hot ? "var(--signal)" : e.rel === "affects" ? sevColor(byId.get(e.source)!.severity) : meta.color,
            strokeWidth: hot ? 2 : warm ? 1.4 : e.rel === "subdomain" || e.rel === "owns" ? 0.8 : 1.2,
            strokeDasharray: meta.dashed && !hot ? "4 4" : undefined,
            opacity: dim ? 0.06 : hot ? 1 : warm ? 0.7 : e.rel === "affects" ? 0.55 : 0.3,
          },
        };
      }),
    [graph.edges, selected, groupSet, activeGroup, groupById, hiddenKinds, highlight, byId, showLinks],
  );

  // Network view at rest: one summary line per pair of linked clusters, thicker
  // for more links, instead of hundreds of individual lines.
  const clusterEdges = useMemo<Edge[]>(() => {
    if (mode !== "network") return [];
    const count = new Map<string, number>();
    for (const e of graph.edges) {
      if (e.rel === "owns") continue;
      const a = byId.get(e.source)!.group;
      const b = byId.get(e.target)!.group;
      if (a === b) continue;
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      count.set(key, (count.get(key) ?? 0) + 1);
    }
    return [...count.entries()].map(([key, n]) => {
      const [a, b] = key.split("|");
      return {
        id: `agg:${key}`,
        source: clusterNodeId(a),
        target: clusterNodeId(b),
        type: "straight",
        zIndex: -1,
        label: undefined,
        data: { n },
        style: { stroke: "#5b6a5d", strokeWidth: Math.min(7, 0.8 + Math.log2(n + 1)), opacity: 0.32 },
      };
    });
  }, [mode, graph.edges, byId]);

  const allEdges = useMemo<Edge[]>(() => {
    if (!clusterEdges.length) return edges;
    const quiet = !selected && !activeGroup && !showLinks;
    const visible = clusterEdges.map((e) => {
      const [a, b] = (e.id.slice(4)).split("|");
      const kindOff = hiddenKinds.has(groupById.get(a)!.kind) || hiddenKinds.has(groupById.get(b)!.kind);
      return e.hidden === (!quiet || kindOff) ? e : { ...e, hidden: !quiet || kindOff };
    });
    return [...visible, ...edges];
  }, [clusterEdges, edges, selected, activeGroup, showLinks, hiddenKinds, groupById]);

  // Leave room for the navigator when it is on screen.
  const pad = () => {
    const wide = (wrap.current?.clientWidth ?? 0) >= 768;
    return wide && navOpen !== false
      ? { top: "80px", right: "40px", bottom: "40px", left: "330px" } as const
      : ({ top: "70px", right: "20px", bottom: "20px", left: "20px" } as const);
  };

  const unhide = (k?: NodeKind) =>
    setHiddenKinds((h) => {
      if (!k || !h.has(k)) return h;
      const next = new Set(h);
      next.delete(k);
      return next;
    });

  const fly = (nodeId: string, zoom = 1.3) => {
    const n = rf.getNode(nodeId);
    if (n) rf.setCenter(n.position.x, n.position.y, { zoom, duration: 800 });
  };

  const selectAndFly = (nodeId: string) => {
    setSelected(nodeId);
    unhide(byId.get(nodeId)?.kind);
    fly(nodeId);
  };

  const fitGroup = (gid: string | null, m: MapMode = mode) => {
    if (!gid) {
      rf.fitView({ duration: 800, padding: pad() });
      return;
    }
    const ids = [{ id: m === "grouped" ? groupNodeId(gid) : clusterNodeId(gid) }];
    rf.fitView({ nodes: ids, duration: 800, padding: pad(), maxZoom: 1.4 });
  };

  const focusGroup = (gid: string | null) => {
    setActiveGroup(gid);
    setSelected(null);
    if (gid) unhide(groupById.get(gid)?.kind);
    if ((wrap.current?.clientWidth ?? 0) < 768) setNavOpen(null);
    fitGroup(gid);
  };

  const stepGroup = (dir: 1 | -1) => {
    const list = graph.groups.filter((g) => !hiddenKinds.has(g.kind));
    if (!list.length) return;
    const i = list.findIndex((g) => g.id === activeGroup);
    const next = i < 0 ? (dir === 1 ? 0 : list.length - 1) : (i + dir + list.length) % list.length;
    focusGroup(list[next].id);
  };

  const switchMode = (m: MapMode) => {
    if (m === mode) return;
    setMode(m);
    setMorph(true);
    setTimeout(() => setMorph(false), 950);
    const url = new URL(window.location.href);
    url.searchParams.set("view", m);
    window.history.replaceState(null, "", url);
    // Wait for the new positions to reach the store, then frame what was in focus.
    setTimeout(() => {
      if (selected) fly(selected, 1.1);
      else fitGroup(activeGroup, m);
    }, 80);
  };

  // First frame: the deep-linked node, or the whole map.
  const ready = useNodesInitialized();
  const framed = useRef(false);
  useEffect(() => {
    if (!ready || framed.current) return;
    framed.current = true;
    const f = resolveFocus(focus);
    if (f) setTimeout(() => fly(f, 1.1), 300);
    else rf.fitView({ padding: pad() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Keyboard: Esc goes back, [ and ] step through groups.
  const keys = useRef({ stepGroup, selected, activeGroup, focusGroup });
  useEffect(() => {
    keys.current = { stepGroup, selected, activeGroup, focusGroup };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const k = keys.current;
      if (e.key === "Escape") {
        if (k.selected) setSelected(null);
        else if (k.activeGroup) k.focusGroup(null);
      } else if (e.key === "]") k.stepGroup(1);
      else if (e.key === "[") k.stepGroup(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const sel = selected ? byId.get(selected) : undefined;
  const active = activeGroup ? groupById.get(activeGroup) : undefined;

  return (
    <div ref={wrap} className={`relative min-h-[620px] flex-1 overflow-hidden view-${mode} ${morph ? "morph" : ""}`}>
      <ReactFlow
        className="!absolute inset-0"
        nodes={viewNodes}
        edges={allEdges}
        nodeTypes={nodeTypes}
        onNodesChange={(c: NodeChangeset<MapNode>) => setNodes((ns) => c.applyTo(ns))}
        onNodeClick={(_, n) => {
          if (n.type === "region" || n.type === "cluster") {
            const gid = (n as RegionNode).data.g.id;
            focusGroup(gid === activeGroup ? null : gid);
          } else if (n.type === "section") {
            const first = graph.groups.find((g) => g.section === (n as SectionNode).data.s.id);
            if (first) focusGroup(first.id);
          } else setSelected(n.id === selected ? null : n.id);
        }}
        onNodeDoubleClick={(_, n) => {
          if (n.type !== "asset") return;
          const host = (n.data as AssetData).n.host;
          if (host) router.push(hostHref(id, host));
        }}
        onPaneClick={() => setSelected(null)}
        nodeOrigin={[0.5, 0.5]}
        minZoom={0.05}
        maxZoom={3}
        onlyRenderVisibleElements
        nodesConnectable={false}
        elementsSelectable={false}
        proOptions={{ hideAttribution: true }}
      >
        <ZoomVars wrap={wrap} mode={mode} morph={morph} />
        <Background variant={BackgroundVariant.Dots} gap={32} size={1} color="#262d27" />
        <Controls showInteractive={false} position="bottom-right" />
        <MiniMap
          position="top-right"
          className={`!top-16 !hidden ${mode === "network" ? "lg:!block" : ""}`}
          pannable
          zoomable
          nodeStrokeWidth={0}
          nodeColor={(n) => {
            if (n.type === "region") return "#1a1f1b";
            if (n.type === "cluster") return "rgb(26 31 27 / 0.6)";
            if (n.type === "section") return "transparent";
            const g = (n.data as AssetData).n;
            return g.kind === "finding" || (g.severity && g.kind === "host") ? sevColor(g.severity) : KIND_META[g.kind].color;
          }}
        />

        {/* Where am I: current group, with previous / next. */}
        <Panel position="top-center" className="!mt-3 max-md:!mt-16">
          <div className="flex items-center gap-0.5 rounded-full border border-line bg-ink/90 p-1 shadow-[0_10px_30px_rgb(0_0_0/0.4)] backdrop-blur">
            <StepButton label="Previous group ( [ )" onClick={() => stepGroup(-1)}>
              ‹
            </StepButton>
            <button
              onClick={() => fitGroup(activeGroup)}
              className="flex max-w-[52vw] items-center gap-2 truncate px-3 py-1 text-xs"
              title="Re-frame"
            >
              {active ? (
                <>
                  <span className="size-2 shrink-0 rounded-full" style={{ background: KIND_META[active.kind].color }} />
                  <span className="hidden text-faint sm:inline">{sectionLabel.get(active.section)} ›</span>
                  <span className="truncate">{active.label}</span>
                  <span className="font-mono text-faint">{active.count}</span>
                </>
              ) : (
                <span className="truncate text-muted">
                  Whole map · <span className="font-mono">{graph.nodes.length}</span> assets in {graph.groups.length} groups
                </span>
              )}
            </button>
            <StepButton label="Next group ( ] )" onClick={() => stepGroup(1)}>
              ›
            </StepButton>
            {active && (
              <StepButton label="Show the whole map (Esc)" onClick={() => focusGroup(null)}>
                ✕
              </StepButton>
            )}
          </div>
        </Panel>
      </ReactFlow>

      <Navigator
        graph={graph}
        open={navOpen}
        setOpen={setNavOpen}
        mode={mode}
        onMode={switchMode}
        activeGroup={activeGroup}
        onGroup={focusGroup}
        onPick={(nid) => {
          selectAndFly(nid);
          if ((wrap.current?.clientWidth ?? 0) < 768) setNavOpen(null);
        }}
        hiddenKinds={hiddenKinds}
        onToggleKind={(k) => {
          const off = hiddenKinds.has(k);
          setHiddenKinds((h) => {
            const next = new Set(h);
            if (off) next.delete(k);
            else next.add(k);
            return next;
          });
          if (!off && sel?.kind === k) setSelected(null);
        }}
        highlight={highlight}
        onHighlight={setHighlight}
        showLinks={showLinks}
        onShowLinks={setShowLinks}
      />

      <AnimatePresence>
        {sel && (
          <Inspector
            key="inspector"
            id={id}
            node={sel}
            group={groupById.get(sel.group)}
            onGroup={focusGroup}
            links={adjacency.get(sel.id) ?? []}
            byId={byId}
            onPick={selectAndFly}
            onClose={() => setSelected(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/** Writes zoom-dependent CSS variables on the wrapper, without re-rendering the map. */
function ZoomVars({ wrap, mode, morph }: { wrap: React.RefObject<HTMLDivElement | null>; mode: MapMode; morph: boolean }) {
  const z = useViewportStore((s) => s.transform[2]);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    el.style.setProperty("--z", z.toFixed(3));
    // Zoomed out, marks would shrink to specks: scale them back up (in steps).
    const cap = mode === "grouped" ? 2 : 3.5;
    el.style.setProperty("--inv", String(Math.round(Math.min(cap, Math.max(1, 0.55 / z)) * 4) / 4));
    el.classList.toggle("zoom-far", z < 0.55);
  }, [z, wrap, mode, morph]);
  return null;
}

function StepButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid size-7 shrink-0 place-items-center rounded-full text-sm text-muted transition-colors hover:bg-panel hover:text-paper"
    >
      {children}
    </button>
  );
}

// ---- navigator -------------------------------------------------------------------

function Navigator({
  graph,
  open,
  setOpen,
  mode,
  onMode,
  activeGroup,
  onGroup,
  onPick,
  hiddenKinds,
  onToggleKind,
  highlight,
  onHighlight,
  showLinks,
  onShowLinks,
}: {
  graph: Graph;
  open: boolean | null;
  setOpen: (o: boolean | null) => void;
  mode: MapMode;
  onMode: (m: MapMode) => void;
  activeGroup: string | null;
  onGroup: (g: string | null) => void;
  onPick: (id: string) => void;
  hiddenKinds: Set<NodeKind>;
  onToggleKind: (k: NodeKind) => void;
  highlight: NodeKind | null;
  onHighlight: (k: NodeKind | null) => void;
  showLinks: boolean;
  onShowLinks: (v: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return graph.nodes
      .filter((n) => n.label.toLowerCase().includes(q) || n.sub?.toLowerCase().includes(q))
      .sort((a, b) => a.label.length - b.label.length)
      .slice(0, 10);
  }, [query, graph.nodes]);

  const panel = open === null ? "hidden md:flex" : open ? "flex" : "hidden";
  const opener = open === null ? "md:hidden" : open ? "hidden" : "";

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={`${opener} absolute top-3 left-3 z-10 flex items-center gap-2 rounded-full border border-line bg-ink/90 px-4 py-2 text-xs backdrop-blur hover:border-paper`}
      >
        <span aria-hidden>☰</span> Navigator
      </button>

      <nav
        aria-label="Map navigator"
        className={`${panel} absolute inset-y-3 left-3 z-10 w-[min(300px,calc(100%-1.5rem))] flex-col overflow-hidden rounded-2xl border border-line bg-ink/92 shadow-[0_20px_60px_rgb(0_0_0/0.45)] backdrop-blur-xl`}
      >
        <div className="flex items-center gap-2 border-b border-line p-3">
          <div className="flex flex-1 rounded-full border border-line p-0.5 text-xs" role="tablist" aria-label="Map view">
            {(["grouped", "network"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                onClick={() => onMode(m)}
                className={`relative flex-1 rounded-full px-3 py-1.5 capitalize transition-colors ${mode === m ? "text-ink" : "text-muted hover:text-paper"}`}
              >
                {mode === m && (
                  <motion.span
                    layoutId="map-view-pill"
                    className="absolute inset-0 rounded-full bg-signal"
                    transition={{ duration: 0.35, ease: EASE }}
                  />
                )}
                <span className="relative">{m}</span>
              </button>
            ))}
          </div>
          <button
            onClick={() => setOpen(false)}
            aria-label="Hide navigator"
            className="grid size-8 place-items-center rounded-full border border-line text-muted hover:border-paper hover:text-paper"
          >
            ‹
          </button>
        </div>

        <div className="relative border-b border-line p-3">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${graph.nodes.length} assets…`}
            aria-label="Search assets"
            className="w-full rounded-xl border border-line bg-panel/60 px-3 py-2 font-mono text-xs placeholder:text-faint focus:border-signal focus:outline-none"
          />
          <AnimatePresence>
            {results.length > 0 && (
              <motion.ul
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="absolute inset-x-3 top-full z-20 mt-1 overflow-hidden rounded-xl border border-line bg-ink/95 backdrop-blur"
              >
                {results.map((n) => (
                  <li key={n.id}>
                    <button
                      onClick={() => {
                        onPick(n.id);
                        setQuery("");
                      }}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs hover:bg-panel"
                    >
                      <span className="size-2 shrink-0 rounded-full" style={{ background: KIND_META[n.kind].color }} />
                      <span className="min-w-0 flex-1 truncate font-mono">{n.kind === "host" ? n.sub : n.label}</span>
                      <span className="text-[10px] text-faint">{KIND_META[n.kind].label}</span>
                    </button>
                  </li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
        </div>

        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto p-2">
          <button
            onClick={() => onGroup(null)}
            className={`mb-1 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs ${activeGroup ? "text-muted hover:bg-panel" : "bg-panel text-paper"}`}
          >
            <span className="size-2 rounded-full bg-signal" />
            <span className="flex-1">Whole map</span>
            <span className="font-mono text-[11px] text-faint">{graph.nodes.length}</span>
          </button>
          {graph.sections.map((s) => {
            const gs = graph.groups.filter((g) => g.section === s.id);
            return (
              <section key={s.id} className="mt-3">
                <h3 className="flex items-baseline justify-between px-2 pb-1 font-mono text-[10px] uppercase tracking-[0.18em] text-faint">
                  {s.label}
                  <span>{gs.reduce((a, g) => a + g.count, 0)}</span>
                </h3>
                {gs.map((g) => {
                  const on = g.id === activeGroup;
                  const off = hiddenKinds.has(g.kind);
                  return (
                    <button
                      key={g.id}
                      onClick={() => onGroup(on ? null : g.id)}
                      aria-current={on ? "true" : undefined}
                      title={g.hint}
                      className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors ${
                        on ? "bg-panel text-paper ring-1 ring-signal/40" : "text-muted hover:bg-panel hover:text-paper"
                      } ${off ? "opacity-40" : ""}`}
                    >
                      <span className="size-2 shrink-0 rounded-full" style={{ background: KIND_META[g.kind].color }} />
                      <span className="min-w-0 flex-1 truncate">{g.label}</span>
                      {g.severity && (
                        <span className="size-1.5 shrink-0 rounded-full" style={{ background: sevColor(g.severity) }} />
                      )}
                      <span className="font-mono text-[11px] text-faint">{g.count}</span>
                    </button>
                  );
                })}
              </section>
            );
          })}
        </div>

        <details className="border-t border-line p-2">
          <summary className="cursor-pointer list-none px-2 py-1 font-mono text-[10px] uppercase tracking-[0.18em] text-faint hover:text-paper">
            Layers and links ▾
          </summary>
          <div className="mt-1">
            {KINDS.filter((k) => k !== "target" && graph.counts[k] > 0).map((k) => {
              const off = hiddenKinds.has(k);
              const hl = highlight === k;
              return (
                <div key={k} className={`flex items-center rounded-lg ${hl ? "bg-panel" : ""}`}>
                  <button
                    onClick={() => onHighlight(hl ? null : k)}
                    className={`flex flex-1 items-center gap-2 px-2 py-1 text-left text-xs transition-opacity ${off ? "opacity-35" : ""}`}
                    title="Highlight this layer"
                  >
                    <span className="size-2.5 rounded-full" style={{ background: KIND_META[k].color }} />
                    <span className="flex-1">{KIND_META[k].plural}</span>
                    <span className="font-mono text-[11px] text-faint">{graph.counts[k]}</span>
                  </button>
                  <button
                    onClick={() => onToggleKind(k)}
                    aria-pressed={!off}
                    aria-label={`${off ? "Show" : "Hide"} ${KIND_META[k].plural}`}
                    className="px-2 py-1 font-mono text-[11px] text-muted hover:text-paper"
                  >
                    {off ? "○" : "●"}
                  </button>
                </div>
              );
            })}
            <label className="mt-1 flex cursor-pointer items-center gap-2 px-2 py-1 text-xs text-muted">
              <input
                type="checkbox"
                checked={showLinks}
                onChange={(e) => onShowLinks(e.target.checked)}
                className="accent-[var(--signal)]"
              />
              Draw every link (busy)
            </label>
          </div>
        </details>
        <p className="border-t border-line px-4 py-2 text-[10px] leading-snug text-faint">
          Click a group or node to focus · [ ] step through groups · Esc goes back · double-click a host to open it
        </p>
      </nav>
    </>
  );
}

// ---- inspector -----------------------------------------------------------------

function Inspector({
  id,
  node,
  group,
  onGroup,
  links,
  byId,
  onPick,
  onClose,
}: {
  id: string;
  node: GNode;
  group?: GGroup;
  onGroup: (g: string) => void;
  links: { id: string; rel: EdgeRel; out: boolean }[];
  byId: Map<string, GNode>;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const meta = KIND_META[node.kind];
  const groups = new Map<string, GNode[]>();
  for (const l of links) {
    const other = byId.get(l.id);
    if (!other) continue;
    const key = `${REL_META[l.rel].label}${l.out ? "" : " (from)"}`;
    groups.set(key, [...(groups.get(key) ?? []), other]);
  }

  return (
    <motion.aside
      initial={{ x: "105%" }}
      animate={{ x: 0 }}
      exit={{ x: "105%" }}
      transition={{ duration: 0.45, ease: EASE }}
      className="thin-scroll absolute inset-y-3 right-3 z-20 w-[min(380px,calc(100%-1.5rem))] overflow-y-auto rounded-2xl border border-line bg-ink/95 shadow-[0_30px_80px_rgb(0_0_0/0.55)] backdrop-blur-xl"
    >
      <motion.div key={node.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
        <div className="sticky top-0 z-10 flex items-start gap-3 border-b border-line bg-ink/90 p-5 backdrop-blur">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em]" style={{ color: meta.color }}>
              <span className="size-2 rounded-full" style={{ background: meta.color }} /> {meta.label}
            </p>
            <h3 className="mt-1.5 font-mono text-base break-all">{node.kind === "host" ? node.sub : node.label}</h3>
            {node.sub && node.kind !== "host" && <p className="mt-1 text-xs break-all text-muted">{node.sub}</p>}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {node.severity && <SeverityBadge severity={node.severity} />}
              {node.status && <Chip>HTTP {node.status}</Chip>}
              {node.flags.map((f) => (
                <Chip key={f}>{f}</Chip>
              ))}
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="grid size-8 shrink-0 place-items-center rounded-full border border-line text-muted hover:border-paper hover:text-paper"
          >
            ✕
          </button>
        </div>

        <div className="space-y-6 p-5">
          {node.shot && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={shotUrl(id, node.shot)}
              alt={`Screenshot of ${node.sub}`}
              className="aspect-[16/10] w-full rounded-xl border border-line object-cover object-top"
            />
          )}

          {group && (
            <button
              onClick={() => onGroup(group.id)}
              className="flex w-full items-center gap-2 rounded-xl border border-line px-3 py-2 text-left text-xs text-muted transition-colors hover:border-paper hover:text-paper"
            >
              <span className="size-2 rounded-full" style={{ background: KIND_META[group.kind].color }} />
              <span className="flex-1">
                In group <span className="text-paper">{group.label}</span>
              </span>
              <span className="font-mono text-faint">{group.count} →</span>
            </button>
          )}

          <div className="flex flex-wrap gap-2">
            {node.host && (
              <Link href={hostHref(id, node.host)} className="rounded-full bg-signal px-4 py-1.5 text-xs font-medium text-ink">
                Open host page →
              </Link>
            )}
            {node.kind === "finding" && (
              <Link href={`/targets/${id}/findings#finding-${node.sub}`} className="rounded-full bg-signal px-4 py-1.5 text-xs font-medium text-ink">
                Read finding →
              </Link>
            )}
            {node.kind === "url" && node.sub && (
              <a
                href={node.id.slice(2)}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full border border-line-2 px-4 py-1.5 text-xs hover:border-paper"
              >
                Visit ↗
              </a>
            )}
          </div>

          {[...groups.entries()].map(([rel, items]) => (
            <section key={rel}>
              <h4 className="mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-faint">
                {rel} · {items.length}
              </h4>
              <ul className="space-y-0.5">
                {items.slice(0, 40).map((o) => (
                  <li key={o.id}>
                    <button
                      onClick={() => onPick(o.id)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-xs transition-colors hover:bg-panel"
                    >
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ background: o.kind === "finding" ? sevColor(o.severity) : KIND_META[o.kind].color }}
                      />
                      <span className="min-w-0 flex-1 truncate font-mono">{o.kind === "host" ? o.sub : o.label}</span>
                      {o.severity && o.kind !== "finding" && (
                        <span className="size-1.5 rounded-full" style={{ background: SEV_COLOR[o.severity] }} />
                      )}
                    </button>
                  </li>
                ))}
                {items.length > 40 && <li className="px-2 text-xs text-faint">+{items.length - 40} more</li>}
              </ul>
            </section>
          ))}
        </div>
      </motion.div>
    </motion.aside>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full border border-line-2 px-2 py-0.5 font-mono text-[11px] text-muted">{children}</span>;
}

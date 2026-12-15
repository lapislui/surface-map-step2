import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTarget } from "@/lib/surface/load";
import { HostDetail } from "@/components/host-detail";
import { Loading } from "@/components/ui";

export default function HostPage({ params }: PageProps<"/targets/[id]/hosts/[host]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: Pick<PageProps<"/targets/[id]/hosts/[host]">, "params">) {
  const { id, host } = await params;
  const name = decodeURIComponent(host);
  const t = await getTarget(id);
  const h = t?.view.hosts.find((x) => x.name === name);
  if (!t || !h) notFound();

  // Map neighbours that aren't already on the host record (PTR names, cert names, services).
  const nodeId = h.isRoot ? `t:${h.name}` : `h:${h.name}`;
  const related = t.graph.edges
    .filter((e) => e.source === nodeId || e.target === nodeId)
    .map((e) => ({ rel: e.rel, node: t.graph.nodes.find((n) => n.id === (e.source === nodeId ? e.target : e.source))! }))
    .filter((r) => r.node && (r.rel === "cname" || r.rel === "cert" || r.rel === "ptr"))
    .map((r) => ({ rel: r.rel, label: r.node.kind === "host" ? r.node.sub! : r.node.label, kind: r.node.kind, host: r.node.host }));

  const sorted = [...t.view.hosts].sort((a, b) => a.name.localeCompare(b.name));
  const i = sorted.findIndex((x) => x.name === h.name);

  return (
    <HostDetail
      id={id}
      host={h}
      mapNode={nodeId}
      findings={t.view.findings.filter((f) => h.findingIds.includes(f.id))}
      related={related}
      prev={sorted[i - 1]?.name}
      next={sorted[i + 1]?.name}
    />
  );
}

export async function generateMetadata({ params }: PageProps<"/targets/[id]/hosts/[host]">) {
  const { host } = await params;
  return { title: decodeURIComponent(host) };
}

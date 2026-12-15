import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTarget } from "@/lib/surface/load";
import { SurfaceGraph } from "@/components/graph/surface-graph";
import { Loading } from "@/components/ui";
import type { NodeKind } from "@/lib/surface/graph";
import { KIND_META } from "@/components/graph/kinds";

export const metadata = { title: "Map" };

export default function MapPage({ params, searchParams }: PageProps<"/targets/[id]/map">) {
  return (
    <Suspense fallback={<Loading label="Laying out the surface…" />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ params, searchParams }: Pick<PageProps<"/targets/[id]/map">, "params" | "searchParams">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const t = await getTarget(id);
  if (!t) notFound();
  const focus = typeof sp.focus === "string" ? sp.focus : undefined;
  const layer = typeof sp.layer === "string" && sp.layer in KIND_META ? (sp.layer as NodeKind) : undefined;
  const view = sp.view === "network" ? "network" : "grouped";
  return <SurfaceGraph id={id} graph={t.graph} focus={focus} layer={layer} view={view} />;
}

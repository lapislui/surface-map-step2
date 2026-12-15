import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTarget } from "@/lib/surface/load";
import { Overview } from "@/components/overview";
import { Loading } from "@/components/ui";

export default function TargetOverviewPage({ params }: PageProps<"/targets/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: Pick<PageProps<"/targets/[id]">, "params">) {
  const { id } = await params;
  const t = await getTarget(id);
  if (!t) notFound();
  const { model, view, graph } = t;

  return (
    <Overview
      id={id}
      target={model.meta.target}
      scannedAt={model.meta.scannedAt}
      stats={model.stats}
      webProbed={model.urls.length > 0 || model.meta.plugins.some((p) => p.plugin === "web-check")}
      findings={view.findings.map((f) => ({ id: f.id, title: f.title, severity: f.severity, assets: f.assets.length }))}
      radar={view.hosts
        .filter((h) => h.resolved)
        .map((h) => ({ name: h.name, severity: h.severity, live: h.live }))}
      inventory={graph.counts}
      groups={view.groups.map((g) => ({ label: g.label, kind: g.kind, count: g.hosts.length }))}
      sources={{
        plugins: view.plugins.filter((p) => p.records > 0),
        skipped: model.meta.skippedFiles,
        warnings: model.meta.warnings,
      }}
    />
  );
}

import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTarget } from "@/lib/surface/load";
import { FindingsList } from "@/components/findings-list";
import { Loading, PageHead } from "@/components/ui";

export const metadata = { title: "Findings" };

export default function FindingsPage({ params }: PageProps<"/targets/[id]/findings">) {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6">
      <PageHead
        eyebrow="Findings"
        title={
          <>
            What an attacker would notice first, <em className="text-muted">in plain language.</em>
          </>
        }
      >
        Ordered by severity. Each one says what we saw, why it matters and what to do. Affected assets link to their host
        page or their place on the map.
      </PageHead>
      <Suspense fallback={<Loading />}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: Pick<PageProps<"/targets/[id]/findings">, "params">) {
  const { id } = await params;
  const t = await getTarget(id);
  if (!t) notFound();
  const mapIds = t.graph.nodes.map((n) => n.id);
  return (
    <FindingsList
      id={id}
      findings={t.view.findings}
      counts={t.model.stats.findingsBySeverity}
      hosts={t.view.hosts.map((h) => h.name)}
      mapIds={mapIds}
    />
  );
}

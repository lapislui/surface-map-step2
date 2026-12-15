import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTarget } from "@/lib/surface/load";
import { HostsTable, type HostRow } from "@/components/hosts-table";
import { Loading, PageHead } from "@/components/ui";

export const metadata = { title: "Hosts" };

export default function HostsPage({ params }: PageProps<"/targets/[id]/hosts">) {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6">
      <PageHead
        eyebrow="Hosts"
        title={
          <>
            Every name we found, <em className="text-muted">live or not.</em>
          </>
        }
      >
        Subdomains from passive sources, brute force, certificates and reverse DNS, plus related out-of-scope
        infrastructure. Open any row for its full file.
      </PageHead>
      <Suspense fallback={<Loading />}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: Pick<PageProps<"/targets/[id]/hosts">, "params">) {
  const { id } = await params;
  const t = await getTarget(id);
  if (!t) notFound();
  const groupLabel = new Map(t.view.groups.map((g) => [g.id, g.label]));
  const rows: HostRow[] = t.view.hosts.map((h) => ({
    name: h.name,
    status: h.live ? "live" : h.resolved ? "resolves" : "unresolved",
    inScope: h.inScope,
    severity: h.severity,
    hosting: h.group ? (groupLabel.get(h.group) ?? h.group) : null,
    ips: h.ips.length,
    urls: h.urls.length,
    tech: h.tech.length,
    sources: h.discoveredBy.length,
    login: h.urls.some((u) => u.isLogin),
  }));
  return <HostsTable id={id} rows={rows} />;
}

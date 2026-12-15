import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTarget } from "@/lib/surface/load";
import { TechStack } from "@/components/tech-stack";
import { Loading, PageHead } from "@/components/ui";

export const metadata = { title: "Stack" };

export default function StackPage({ params }: PageProps<"/targets/[id]/stack">) {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6">
      <PageHead
        eyebrow="Stack"
        title={
          <>
            The software behind the sites, <em className="text-muted">and where it runs.</em>
          </>
        }
      >
        Detected from page content and response headers. Old versions here are what attackers look up in exploit
        databases. Pick one to see which hosts use it.
      </PageHead>
      <Suspense fallback={<Loading />}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: Pick<PageProps<"/targets/[id]/stack">, "params">) {
  const { id } = await params;
  const t = await getTarget(id);
  if (!t) notFound();
  return <TechStack id={id} tech={t.view.tech} ipRanges={t.view.ipRanges} totalIps={t.view.totalIps} />;
}

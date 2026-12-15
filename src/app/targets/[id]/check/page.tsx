import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Loading, PageHead } from "@/components/ui";
import { WebCheck } from "@/components/web-check";
import { dbEnabled } from "@/lib/surface/db";
import { getTarget } from "@/lib/surface/load";
import { checkableHosts, latestCheck } from "@/lib/webcheck/run";

export const metadata = { title: "Web check" };

export default function CheckPage({ params }: PageProps<"/targets/[id]/check">) {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6">
      <PageHead
        eyebrow="Web check"
        title={
          <>
            Visit every site <em className="text-muted">and see what answers.</em>
          </>
        }
      >
        Runs the website phases of the scan for you: which sites respond, their certificates and software, sign-in pages, and a
        screenshot of each. The results are added to this target.
      </PageHead>
      <Suspense fallback={<Loading />}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: Pick<PageProps<"/targets/[id]/check">, "params">) {
  const { id } = await params;
  const t = await getTarget(id);
  if (!t) notFound();
  if (!dbEnabled()) return <p className="text-muted">Web checks need a database. Set DATABASE_URL on this server to use them.</p>;
  const { own, outside } = checkableHosts(t.model);
  const check = await latestCheck(id);
  return <WebCheck key={check?.id ?? "new"} id={id} target={t.model.meta.target} own={own.length} outside={outside} initial={check} />;
}

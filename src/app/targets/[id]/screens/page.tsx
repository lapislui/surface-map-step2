import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTarget } from "@/lib/surface/load";
import { Gallery, type Shot } from "@/components/gallery";
import { Loading, PageHead } from "@/components/ui";

export const metadata = { title: "Screens" };

export default function ScreensPage({ params }: PageProps<"/targets/[id]/screens">) {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6">
      <PageHead
        eyebrow="Screens"
        title={
          <>
            What the public sees <em className="text-muted">on each site.</em>
          </>
        }
      >
        Screenshots captured during the scan. Forgotten admin panels and test sites are usually easiest to spot here.
      </PageHead>
      <Suspense fallback={<Loading />}>
        <Content params={params} />
      </Suspense>
    </main>
  );
}

async function Content({ params }: Pick<PageProps<"/targets/[id]/screens">, "params">) {
  const { id } = await params;
  const t = await getTarget(id);
  if (!t) notFound();

  // One card per host + page: skip http/https duplicates of the same screen.
  const seen = new Set<string>();
  const shots: Shot[] = [];
  for (const h of t.view.hosts)
    for (const u of h.urls) {
      if (!u.screenshot) continue;
      const key = `${u.host}|${u.title ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      shots.push({ url: u.url, host: u.host, title: u.title, status: u.status, screenshot: u.screenshot, isLogin: u.isLogin, severity: u.severity });
    }
  shots.sort((a, b) => Number(!!b.severity) - Number(!!a.severity));

  if (!shots.length) return (
      <p className="text-muted">
        No screenshots yet. <Link href={`/targets/${id}/check`} className="text-signal underline underline-offset-4">Run the web check</Link> to take them.
      </p>
    );
  return <Gallery id={id} shots={shots} />;
}

import { Suspense } from "react";
import { listTargets } from "@/lib/surface/load";
import { TargetsGrid } from "@/components/targets-grid";
import { Loading, PageHead } from "@/components/ui";

export const metadata = { title: "Targets" };

export default function TargetsPage() {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6">
      <PageHead
        eyebrow="Surface Map · Targets"
        title={
          <>
            Every target you scan, <em className="text-muted">mapped from the outside.</em>
          </>
        }
      >
        Each card is one scanned domain. Open one to explore its full attack-surface map, hosts, screenshots and
        technology. Add a new target by pointing Surface Map at a folder of recon output.
      </PageHead>
      <Suspense fallback={<Loading label="Loading targets…" />}>
        <Targets />
      </Suspense>
    </main>
  );
}

async function Targets() {
  return <TargetsGrid targets={await listTargets()} />;
}

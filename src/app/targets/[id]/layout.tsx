import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTarget } from "@/lib/surface/load";
import { TargetTabs } from "@/components/target-tabs";
import { fmtDate } from "@/lib/format";

export default function TargetLayout({ children, params }: LayoutProps<"/targets/[id]">) {
  return (
    <>
      <div className="border-b border-line bg-ink-2/70">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <Suspense fallback={<div className="h-[98px]" />}>
            <TargetHeader params={params} />
          </Suspense>
        </div>
      </div>
      {children}
    </>
  );
}

async function TargetHeader({ params }: Pick<LayoutProps<"/targets/[id]">, "params">) {
  const { id } = await params;
  const t = await getTarget(id);
  if (!t) notFound();
  const { stats } = t.model;
  const findings = t.view.findings.length;

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-5">
        <Link href="/" className="font-mono text-xs text-faint transition-colors hover:text-paper">
          Targets /
        </Link>
        <h2 className="font-mono text-base">{t.model.meta.target}</h2>
        <span className="font-mono text-xs text-faint">scanned {fmtDate(t.model.meta.scannedAt)}</span>
      </div>
      <TargetTabs
        id={id}
        counts={{ "/map": t.graph.nodes.length, "/findings": findings, "/hosts": t.view.hosts.length, "/screens": stats.screenshots, "/stack": stats.technologies }}
      />
    </>
  );
}

import { Suspense } from "react";
import { listScanIds } from "@/lib/surface/load";
import { SetupWizard } from "@/components/setup-wizard";
import { Loading } from "@/components/ui";

export default function Home() {
  return (
    <Suspense fallback={<Loading label="Loading setup…" />}>
      <WizardLoader />
    </Suspense>
  );
}

async function WizardLoader() {
  const availableTargets = await listScanIds();
  return <SetupWizard availableTargets={availableTargets} />;
}

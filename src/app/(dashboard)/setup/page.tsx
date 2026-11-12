import { dbConnect } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth-guards";
import { getSetupStatusOverview } from "@/services/setup-import.service";
import { SetupWizardClient } from "@/components/setup/setup-wizard-client";

export const dynamic = "force-dynamic";

export default async function SetupOnboardingPage(props: {
  searchParams: Promise<{ onboarding?: string }>;
}) {
  const actor = await requirePagePermission("setup:manage");
  const sp = await props.searchParams;
  await dbConnect();

  const initialStatus = await getSetupStatusOverview();

  return (
    <SetupWizardClient
      actorName={actor.name}
      initialStatus={initialStatus}
      onboardingTriggered={sp.onboarding === "1"}
    />
  );
}

import { requirePagePermission } from "@/lib/auth-guards";
import { getOutstandingOverview } from "@/services/outstanding.service";
import { OutstandingClient } from "@/components/outstanding/outstanding-client";

export const dynamic = "force-dynamic";

export default async function OutstandingPage() {
  await requirePagePermission("outstanding:view");
  const overview = await getOutstandingOverview();

  return (
    <OutstandingClient
      accounts={overview.accounts}
      summary={overview.summary}
      shopSettings={overview.shopSettings}
    />
  );
}

import { requirePagePermission } from "@/lib/auth-guards";
import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export const dynamic = "force-dynamic";

export default async function OutstandingPage() {
  await requirePagePermission("outstanding:view");

  return (
    <ModulePlaceholder
      title="Outstanding Accounts & Receipts"
      description="Track retailer receivables, credit aging, and record Cash, UPI, or Bank receipts."
      phaseLabel="Architecture Ready"
      capabilities={[
        "Monitor unpaid and partially paid wholesale credit invoices by retailer",
        "Record payment receipts against specific invoices or on-account balances",
        "Update customer receivable balances atomically inside MongoDB transactions",
      ]}
    />
  );
}

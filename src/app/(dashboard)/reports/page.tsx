import { dbConnect } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth-guards";
import { generateBusinessReports } from "@/services/accounting.service";
import { ReportsClient } from "@/components/reports/reports-client";

export const dynamic = "force-dynamic";

export default async function ReportsPage(props: {
  searchParams: Promise<{
    preset?: string;
    from?: string;
    to?: string;
    granularity?: string;
  }>;
}) {
  const actor = await requirePagePermission("reports:view");
  const sp = await props.searchParams;
  await dbConnect();

  const initialData = await generateBusinessReports({
    role: actor.role,
    preset: sp.preset ?? "THIS_MONTH",
    from: sp.from,
    to: sp.to,
    granularity: sp.granularity ?? "DAILY",
  });

  return <ReportsClient initialData={initialData} />;
}

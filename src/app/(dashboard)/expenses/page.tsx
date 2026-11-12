import { dbConnect } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth-guards";
import { hasPermission } from "@/lib/auth/permissions";
import { listExpenses } from "@/services/expense.service";
import { ExpensesClient } from "@/components/expenses/expenses-client";

export const dynamic = "force-dynamic";

export default async function ExpensesPage() {
  const actor = await requirePagePermission("expenses:view");
  await dbConnect();

  const initialData = await listExpenses({
    preset: "THIS_MONTH",
    limit: 200,
  });

  return (
    <ExpensesClient
      initialData={initialData}
      canManageExpenses={hasPermission(actor.role, "expenses:manage")}
      canViewReports={hasPermission(actor.role, "reports:view")}
    />
  );
}

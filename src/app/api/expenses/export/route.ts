import { NextRequest, NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { buildExpensesCsv, listExpenses } from "@/services/expense.service";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("expenses:view");
    await dbConnect();

    const sp = request.nextUrl.searchParams;
    const result = await listExpenses({
      category: sp.get("category") ?? undefined,
      paymentMode: sp.get("paymentMode") ?? undefined,
      status: sp.get("status") ?? undefined,
      search: sp.get("search") ?? undefined,
      preset: sp.get("preset") ?? undefined,
      from: sp.get("from") ?? undefined,
      to: sp.get("to") ?? undefined,
      limit: 500,
      includeAuditLogs: false,
    });

    const csv = buildExpensesCsv(result.expenses);
    const periodTag = (result.dateRange.fromDateStr || result.dateRange.preset)
      .toLowerCase()
      .replaceAll(/[^a-z0-9_-]+/g, "-");

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="vastraflow-expenses-${periodTag}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

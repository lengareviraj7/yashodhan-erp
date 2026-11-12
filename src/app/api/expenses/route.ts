import { NextRequest, NextResponse } from "next/server";
import { dbConnect, withTransaction } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { createExpenseSchema } from "@/lib/validation/accounting";
import { createExpense, listExpenses } from "@/services/expense.service";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("expenses:view");
    await dbConnect();

    const sp = request.nextUrl.searchParams;
    const data = await listExpenses({
      category: sp.get("category") ?? undefined,
      paymentMode: sp.get("paymentMode") ?? undefined,
      status: sp.get("status") ?? undefined,
      search: sp.get("search") ?? undefined,
      preset: sp.get("preset") ?? undefined,
      from: sp.get("from") ?? undefined,
      to: sp.get("to") ?? undefined,
      limit: sp.get("limit") ? Number(sp.get("limit")) : 200,
    });

    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("expenses:manage");
    const input = await parseBody(request, createExpenseSchema);

    const expense = await withTransaction(async (session) =>
      createExpense({ input, actor, session })
    );

    return NextResponse.json(
      { expense },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

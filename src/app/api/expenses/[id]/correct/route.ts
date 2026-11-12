import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { expenseCorrectionSchema } from "@/lib/validation/accounting";
import { applyExpenseCorrection } from "@/services/expense.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("expenses:manage");
    const { id } = await context.params;
    const input = await parseBody(request, expenseCorrectionSchema);

    const result = await withTransaction(async (session) =>
      applyExpenseCorrection({
        expenseId: id,
        input,
        actor,
        session,
      })
    );

    return NextResponse.json(result, {
      status: result.replacement ? 201 : 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

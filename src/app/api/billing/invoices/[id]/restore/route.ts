import { NextRequest, NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { billingRestoreInvoiceSchema } from "@/lib/validation/phase2";
import { restoreSalesInvoice } from "@/services/billing.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("financial:modify");
    const { id } = await context.params;
    const input = await parseBody(request, billingRestoreInvoiceSchema);

    const result = await withTransaction(async (session) =>
      restoreSalesInvoice({
        invoiceId: id,
        reason: input.reason,
        actor,
        session,
      })
    );

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { customerPaymentReceiptSchema } from "@/lib/validation/phase2";
import { recordCustomerPaymentReceipt } from "@/services/customer.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("payments:record");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid customer identifier");
    }

    const input = await parseBody(request, customerPaymentReceiptSchema);
    const result = await withTransaction((session) =>
      recordCustomerPaymentReceipt({
        customerId: id,
        actor,
        input,
        session,
      })
    );

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

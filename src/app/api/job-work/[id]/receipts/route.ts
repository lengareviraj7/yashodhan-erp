import { NextRequest, NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { productionReceiptSchema } from "@/lib/validation/phase2";
import { recordProductionReceipt } from "@/services/job-work.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("jobWork:manage");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid job work order identifier");
    }

    const input = await parseBody(request, productionReceiptSchema);

    const result = await withTransaction(async (session) =>
      recordProductionReceipt({
        orderId: id,
        input,
        actor,
        session,
      })
    );

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

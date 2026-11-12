import { NextRequest, NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { jobWorkDispatchSchema } from "@/lib/validation/phase2";
import { dispatchJobWorkOrder } from "@/services/job-work.service";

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

    const input = await parseBody(request, jobWorkDispatchSchema);

    const order = await withTransaction(async (session) =>
      dispatchJobWorkOrder({
        orderId: id,
        dispatchDate: input.dispatchDate,
        rawMaterialsIssued: input.rawMaterialsIssued,
        instructions: input.instructions,
        notes: input.notes,
        actor,
        session,
      })
    );

    return NextResponse.json({ order });
  } catch (error) {
    return handleApiError(error);
  }
}

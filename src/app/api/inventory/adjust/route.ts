import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { finishedStockAdjustmentSchema } from "@/lib/validation/phase2";
import { adjustFinishedGoodsStock } from "@/services/inventory.service";

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("inventory:adjust");
    const input = await parseBody(request, finishedStockAdjustmentSchema);

    const result = await withTransaction(async (session) =>
      adjustFinishedGoodsStock({
        input: {
          productVariantId: input.productVariantId,
          adjustmentAction: input.adjustmentAction,
          quantity: input.quantity,
          reason: input.reason,
        },
        actor,
        session,
      })
    );

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

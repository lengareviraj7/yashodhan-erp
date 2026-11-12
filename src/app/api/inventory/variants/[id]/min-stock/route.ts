import { NextRequest, NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { variantMinStockUpdateSchema } from "@/lib/validation/phase2";
import { updateVariantMinStockLevel } from "@/services/inventory.service";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("inventory:adjust");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid product variant ID");
    }

    const input = await parseBody(request, variantMinStockUpdateSchema);
    const updated = await withTransaction(async (session) =>
      updateVariantMinStockLevel({
        variantId: id,
        minStockLevel: input.minStockLevel,
        actor,
        session,
      })
    );

    return NextResponse.json({ variant: updated }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

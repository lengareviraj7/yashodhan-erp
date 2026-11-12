import { NextRequest, NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { hasPermission } from "@/lib/auth/permissions";
import { objectIdSchema } from "@/lib/validation/common";
import { getProductInventoryDetail } from "@/services/inventory.service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("inventory:view");
    const { id } = await context.params;

    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid product ID");
    }

    await dbConnect();
    const canViewCost = hasPermission(actor.role, "products:cost");
    const detail = await getProductInventoryDetail(id, canViewCost);

    if (!detail) {
      throw new ApiError(404, "Product inventory record not found");
    }

    return NextResponse.json(detail, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

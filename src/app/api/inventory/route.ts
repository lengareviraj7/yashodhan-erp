import { NextRequest, NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { hasPermission } from "@/lib/auth/permissions";
import { objectIdSchema } from "@/lib/validation/common";
import { getFinishedGoodsInventoryOverview } from "@/services/inventory.service";

export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("inventory:view");
    await dbConnect();

    const { searchParams } = new URL(request.url);
    const productStyleId = searchParams.get("productStyleId");
    if (
      productStyleId &&
      productStyleId !== "ALL" &&
      !objectIdSchema.safeParse(productStyleId).success
    ) {
      throw new ApiError(400, "Invalid productStyleId filter");
    }

    const canViewCost = hasPermission(actor.role, "products:cost");
    const data = await getFinishedGoodsInventoryOverview({
      search: searchParams.get("search"),
      productStyleId,
      color: searchParams.get("color"),
      size: searchParams.get("size"),
      stockStatus: searchParams.get("stockStatus"),
      includeInactive: searchParams.get("includeInactive") === "true",
      canViewCost,
    });

    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

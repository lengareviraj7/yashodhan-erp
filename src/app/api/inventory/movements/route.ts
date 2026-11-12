import { NextRequest, NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { hasPermission } from "@/lib/auth/permissions";
import { objectIdSchema } from "@/lib/validation/common";
import { listFinishedGoodsMovements } from "@/services/inventory.service";

export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("inventory:view");
    await dbConnect();

    const { searchParams } = new URL(request.url);
    const productStyleId = searchParams.get("productStyleId");
    const productVariantId = searchParams.get("productVariantId");

    if (
      productStyleId &&
      productStyleId !== "ALL" &&
      !objectIdSchema.safeParse(productStyleId).success
    ) {
      throw new ApiError(400, "Invalid productStyleId filter");
    }
    if (
      productVariantId &&
      productVariantId !== "ALL" &&
      !objectIdSchema.safeParse(productVariantId).success
    ) {
      throw new ApiError(400, "Invalid productVariantId filter");
    }

    const stockBucket = searchParams.get("stockBucket");
    if (
      stockBucket &&
      stockBucket !== "ALL" &&
      stockBucket !== "SELLABLE" &&
      stockBucket !== "DEFECTIVE"
    ) {
      throw new ApiError(400, "Invalid stockBucket filter");
    }

    const rawLimit = Number(searchParams.get("limit") || 120);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 300)
      : 120;

    const canViewCost = hasPermission(actor.role, "products:cost");
    const data = await listFinishedGoodsMovements({
      productStyleId,
      productVariantId,
      color: searchParams.get("color"),
      size: searchParams.get("size"),
      movementType: searchParams.get("movementType"),
      stockBucket,
      search: searchParams.get("search"),
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      limit,
      canViewCost,
    });

    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

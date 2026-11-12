import { NextRequest, NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { hasPermission } from "@/lib/auth/permissions";
import { redactStockMovementsForRole } from "@/lib/auth/redact";
import { objectIdSchema } from "@/lib/validation/common";
import { StockMovement } from "@/models/StockMovement";

export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("inventory:view");
    await dbConnect();

    const { searchParams } = new URL(request.url);
    const itemType = searchParams.get("itemType");
    const stockBucket = searchParams.get("stockBucket");
    const rawMaterialId = searchParams.get("rawMaterialId");
    const productStyleId =
      searchParams.get("productStyleId") ?? searchParams.get("productId");
    const productVariantId = searchParams.get("productVariantId");
    const rawLimit = Number(searchParams.get("limit") || 50);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 200)
      : 50;

    if (rawMaterialId && !objectIdSchema.safeParse(rawMaterialId).success) {
      throw new ApiError(400, "Invalid rawMaterialId filter");
    }
    if (productStyleId && !objectIdSchema.safeParse(productStyleId).success) {
      throw new ApiError(400, "Invalid productStyleId filter");
    }
    if (
      productVariantId &&
      !objectIdSchema.safeParse(productVariantId).success
    ) {
      throw new ApiError(400, "Invalid productVariantId filter");
    }

    const canViewRawMaterials = hasPermission(actor.role, "rawMaterials:view");
    if (!canViewRawMaterials && (itemType === "RAW_MATERIAL" || rawMaterialId)) {
      throw new ApiError(
        403,
        "You do not have permission to view raw material movements"
      );
    }

    const filter: Record<string, unknown> = {};
    if (!canViewRawMaterials) {
      filter.itemType = "FINISHED_GOOD";
    } else if (itemType && itemType !== "ALL") {
      filter.itemType = itemType;
    }

    if (stockBucket === "SELLABLE" || stockBucket === "DEFECTIVE") {
      filter.stockBucket = stockBucket;
    } else if (stockBucket && stockBucket !== "ALL") {
      throw new ApiError(400, "Invalid stockBucket filter");
    }

    if (rawMaterialId) filter.rawMaterialId = rawMaterialId;
    if (productStyleId) filter.productStyleId = productStyleId;
    if (productVariantId) filter.productVariantId = productVariantId;

    const movements = await StockMovement.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    const safeMovements = redactStockMovementsForRole(
      movements as unknown as Record<string, unknown>[],
      actor.role
    );

    return NextResponse.json(
      { movements: safeMovements },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

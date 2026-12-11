import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { hasPermission } from "@/lib/auth/permissions";
import { redactProductsForRole } from "@/lib/auth/redact";
import { objectIdSchema } from "@/lib/validation/common";
import { productSchema } from "@/lib/validation/phase2";
import { recordAuditLog } from "@/models/AuditLog";
import {
  archiveOrRestoreProduct,
  hydrateProducts,
  upsertNormalizedProduct,
} from "@/services/product.service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("products:view");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid product identifier");
    }

    const products = await hydrateProducts({ _id: new Types.ObjectId(id) });
    if (products.length === 0) {
      throw new ApiError(404, "Product style not found");
    }

    const [safeProduct] = redactProductsForRole(products, actor.role);
    return NextResponse.json(
      { product: safeProduct },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("products:manage");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid product identifier");
    }
    const input = await parseBody(request, productSchema);
    const hasDirectStockAdjustments =
      input.variants?.some((v) => v.adjustedStock !== undefined) ?? false;
    if (
      hasDirectStockAdjustments &&
      !hasPermission(actor.role, "inventory:adjust")
    ) {
      throw new ApiError(
        403,
        "You do not have permission to adjust finished goods stock"
      );
    }

    const product = await withTransaction(async (session) => {
      const hydrated = await upsertNormalizedProduct({
        styleId: id,
        input,
        actorId: new Types.ObjectId(actor.id),
        actorUsername: actor.username,
        actorName: actor.name,
        actorRole: actor.role,
        session,
      });

      await recordAuditLog(
        {
          actor,
          action: "PRODUCT_UPDATED",
          entityType: "PRODUCT_STYLE",
          entityId: hydrated._id,
          entityLabel: hydrated.styleCode,
          summary: `Updated shirt style ${hydrated.styleCode} — ${hydrated.name}`,
          metadata: {
            variantsCount: hydrated.variants.length,
            sizeSetsCount: hydrated.sizeSets.length,
            status: hydrated.status,
          },
        },
        session
      );

      return hydrated;
    });

    const [safeProduct] = redactProductsForRole([product], actor.role);
    return NextResponse.json({ product: safeProduct });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("products:manage");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid product identifier");
    }

    const product = await withTransaction(async (session) => {
      const hydrated = await archiveOrRestoreProduct({
        styleId: id,
        action: "ARCHIVE",
        actorId: new Types.ObjectId(actor.id),
        session,
      });

      await recordAuditLog(
        {
          actor,
          action: "PRODUCT_ARCHIVED",
          entityType: "PRODUCT_STYLE",
          entityId: hydrated._id,
          entityLabel: hydrated.styleCode,
          summary: `Archived shirt style ${hydrated.styleCode} — ${hydrated.name}`,
        },
        session
      );

      return hydrated;
    });

    const [safeProduct] = redactProductsForRole([product], actor.role);
    return NextResponse.json({ product: safeProduct });
  } catch (error) {
    return handleApiError(error);
  }
}

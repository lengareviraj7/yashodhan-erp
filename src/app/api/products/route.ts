import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { withTransaction } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { redactProductsForRole } from "@/lib/auth/redact";
import { productSchema } from "@/lib/validation/phase2";
import { recordAuditLog } from "@/models/AuditLog";
import {
  hydrateProducts,
  upsertNormalizedProduct,
} from "@/services/product.service";

export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("products:view");
    const { searchParams } = new URL(request.url);
    const activeOnly = searchParams.get("activeOnly") === "true";
    const statusFilter = searchParams.get("status")?.trim().toUpperCase();
    const categoryFilter = searchParams.get("category")?.trim();
    const colorFilter = searchParams.get("color")?.trim().toLowerCase();
    const sizeFilter = searchParams.get("size")?.trim().toUpperCase();
    const search = searchParams.get("search")?.trim().toLowerCase();
    const includeArchived = searchParams.get("includeArchived") !== "false";

    const dbFilter: Record<string, unknown> = {};
    if (activeOnly) {
      dbFilter.status = "ACTIVE";
    } else if (statusFilter && statusFilter !== "ALL") {
      dbFilter.status = statusFilter;
    } else if (!includeArchived) {
      dbFilter.status = { $ne: "ARCHIVED" };
    }

    if (categoryFilter && categoryFilter !== "ALL") {
      dbFilter.category = categoryFilter;
    }

    let products = await hydrateProducts(dbFilter);

    if (colorFilter && colorFilter !== "all") {
      products = products.filter((p) =>
        p.colors.some((c) => c.toLowerCase() === colorFilter)
      );
    }

    if (sizeFilter && sizeFilter !== "ALL") {
      products = products.filter((p) =>
        p.variants.some((v) => v.size.toUpperCase() === sizeFilter && v.isActive)
      );
    }

    if (search) {
      products = products.filter(
        (p) =>
          p.styleCode.toLowerCase().includes(search) ||
          p.name.toLowerCase().includes(search) ||
          p.fabricType.toLowerCase().includes(search) ||
          p.colors.some((c) => c.toLowerCase().includes(search)) ||
          p.variants.some((v) => v.sku.toLowerCase().includes(search))
      );
    }

    return NextResponse.json(
      { products: redactProductsForRole(products, actor.role) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("products:manage");
    const input = await parseBody(request, productSchema);

    const product = await withTransaction(async (session) => {
      const hydrated = await upsertNormalizedProduct({
        input,
        actorId: new Types.ObjectId(actor.id),
        actorName: actor.name,
        session,
      });

      await recordAuditLog(
        {
          actor,
          action: "PRODUCT_CREATED",
          entityType: "PRODUCT_STYLE",
          entityId: hydrated._id,
          entityLabel: hydrated.styleCode,
          summary: `Created shirt style ${hydrated.styleCode} — ${hydrated.name} (${hydrated.variants.length} SKUs, ${hydrated.totalStockPieces} opening pcs, ${hydrated.sizeSets.length} size sets)`,
        },
        session
      );

      return hydrated;
    });

    const [safeProduct] = redactProductsForRole([product], actor.role);
    return NextResponse.json({ product: safeProduct }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

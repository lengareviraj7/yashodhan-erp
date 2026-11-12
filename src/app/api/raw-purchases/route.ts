import { NextRequest, NextResponse } from "next/server";
import { dbConnect, withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { rawPurchaseSchema } from "@/lib/validation/phase2";
import {
  createFabricPurchase,
  listFabricPurchases,
} from "@/services/purchase.service";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("purchases:view");
    await dbConnect();

    const { searchParams } = new URL(request.url);
    const supplierId = searchParams.get("supplierId");
    const rawMaterialId = searchParams.get("rawMaterialId");

    if (
      supplierId &&
      supplierId !== "ALL" &&
      !objectIdSchema.safeParse(supplierId).success
    ) {
      throw new ApiError(400, "Invalid supplierId filter");
    }
    if (
      rawMaterialId &&
      rawMaterialId !== "ALL" &&
      !objectIdSchema.safeParse(rawMaterialId).success
    ) {
      throw new ApiError(400, "Invalid rawMaterialId filter");
    }

    const rawLimit = Number(searchParams.get("limit") || 150);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 150;

    const purchases = await listFabricPurchases({
      supplierId,
      rawMaterialId,
      paymentStatus: searchParams.get("paymentStatus"),
      search: searchParams.get("search"),
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      limit,
    });

    return NextResponse.json(
      { purchases },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("purchases:create");
    const input = await parseBody(request, rawPurchaseSchema);

    const purchase = await withTransaction(async (session) =>
      createFabricPurchase({ actor, input, session })
    );

    return NextResponse.json({ purchase }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

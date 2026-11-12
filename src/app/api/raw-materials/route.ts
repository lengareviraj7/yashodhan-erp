import { NextRequest, NextResponse } from "next/server";
import { dbConnect, withTransaction } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { rawMaterialSchema } from "@/lib/validation/phase2";
import {
  createRawMaterialWithOpeningStock,
  listHydratedRawMaterials,
} from "@/services/raw-material.service";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("rawMaterials:view");
    await dbConnect();

    const { searchParams } = new URL(request.url);
    const activeOnly = searchParams.get("activeOnly") === "true";
    const includeInactive = searchParams.get("includeInactive") !== "false";

    const materials = await listHydratedRawMaterials({
      activeOnly,
      includeInactive,
      search: searchParams.get("search"),
      materialType: searchParams.get("materialType"),
      fabricType: searchParams.get("fabricType"),
      color: searchParams.get("color"),
      stockStatus: searchParams.get("stockStatus"),
      from: searchParams.get("from"),
      to: searchParams.get("to"),
    });

    return NextResponse.json(
      { materials },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("rawMaterials:manage");
    const input = await parseBody(request, rawMaterialSchema);

    const material = await withTransaction(async (session) =>
      createRawMaterialWithOpeningStock({ actor, input, session })
    );

    return NextResponse.json({ material }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

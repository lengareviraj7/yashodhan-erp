import { NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { setupValidateRequestSchema } from "@/lib/validation/setup-import";
import { validateSetupImportBatch } from "@/services/setup-import.service";

export async function POST(request: Request) {
  try {
    await requirePermission("setup:manage");
    await dbConnect();

    const body = await parseBody(request, setupValidateRequestSchema);
    const validation = await validateSetupImportBatch({
      products: body.products,
      rawMaterials: body.rawMaterials,
      customers: body.customers,
      suppliers: body.suppliers,
      sizeSets: body.sizeSets,
      configuredSizes: body.configuredSizes,
      autoRegisterMissingSizes: body.autoRegisterMissingSizes,
    });

    return NextResponse.json(
      { validation },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

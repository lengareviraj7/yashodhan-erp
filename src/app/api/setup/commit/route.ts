import { NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { setupCommitRequestSchema } from "@/lib/validation/setup-import";
import { commitSetupAndImport } from "@/services/setup-import.service";

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("setup:manage");
    await dbConnect();

    const body = await parseBody(request, setupCommitRequestSchema);
    const committed = await commitSetupAndImport({
      actor,
      mode: body.mode,
      profile: body.profile,
      configuredSizes: body.configuredSizes,
      autoRegisterMissingSizes: body.autoRegisterMissingSizes,
      products: body.products,
      sizeSets: body.sizeSets,
      rawMaterials: body.rawMaterials,
      customers: body.customers,
      suppliers: body.suppliers,
      fileNames: body.fileNames,
      notes: body.notes,
    });

    return NextResponse.json(committed, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

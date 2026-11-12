import { NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import type { ImportEntityType } from "@/lib/import/templates";
import { MAX_IMPORT_FILE_BYTES } from "@/lib/import/csv-excel";
import { parseAndValidateSpreadsheetUpload } from "@/services/setup-import.service";

const VALID_TYPES = new Set<ImportEntityType>([
  "products",
  "raw_materials",
  "customers",
  "suppliers",
]);

export async function POST(request: Request) {
  try {
    await requirePermission("setup:manage");
    await dbConnect();

    const formData = await request.formData();
    const entityType = String(formData.get("entityType") ?? "").trim() as ImportEntityType;
    if (!VALID_TYPES.has(entityType)) {
      throw new ApiError(400, "Invalid entityType for spreadsheet upload");
    }

    const fileEntry = formData.get("file");
    if (!fileEntry || !(fileEntry instanceof File)) {
      throw new ApiError(400, "Spreadsheet file (.csv or .xlsx) is required");
    }
    if (fileEntry.size > MAX_IMPORT_FILE_BYTES) {
      throw new ApiError(400, "Uploaded file exceeds 5 MB limit");
    }

    let configuredSizes: string[] | undefined;
    const rawSizes = formData.get("configuredSizes");
    if (typeof rawSizes === "string" && rawSizes.trim()) {
      try {
        const parsed = JSON.parse(rawSizes);
        if (Array.isArray(parsed)) {
          configuredSizes = parsed.map((s) => String(s));
        }
      } catch {
        configuredSizes = undefined;
      }
    }

    const autoRegisterMissingSizes =
      String(formData.get("autoRegisterMissingSizes") ?? "false") === "true";

    const arrayBuffer = await fileEntry.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const result = await parseAndValidateSpreadsheetUpload({
      buffer,
      fileName: fileEntry.name || `${entityType}.csv`,
      entityType,
      configuredSizes,
      autoRegisterMissingSizes,
    });

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

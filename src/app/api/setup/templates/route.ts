import { NextResponse } from "next/server";
import { handleApiError, ApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import {
  IMPORT_TEMPLATES,
  generateImportTemplateCsv,
  type ImportEntityType,
} from "@/lib/import/templates";

const VALID_TYPES = new Set<ImportEntityType>([
  "products",
  "raw_materials",
  "customers",
  "suppliers",
]);

export async function GET(request: Request) {
  try {
    await requirePermission("setup:manage");
    const url = new URL(request.url);
    const typeParam = (url.searchParams.get("type") || "").trim() as ImportEntityType;

    if (!typeParam) {
      return NextResponse.json(
        {
          templates: Object.values(IMPORT_TEMPLATES).map((t) => ({
            entityType: t.entityType,
            label: t.label,
            fileName: t.fileName,
            description: t.description,
            headers: t.headers,
          })),
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!VALID_TYPES.has(typeParam)) {
      throw new ApiError(400, `Unknown template type "${typeParam}"`);
    }

    const def = IMPORT_TEMPLATES[typeParam];
    const csv = generateImportTemplateCsv(typeParam);

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${def.fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

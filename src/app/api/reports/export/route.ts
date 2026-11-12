import { NextRequest, NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import type { ReportExportType } from "@/lib/accounting/constants";
import { exportAccountingReportCsv } from "@/services/accounting.service";

const VALID_EXPORT_TYPES = new Set<ReportExportType>([
  "pnl",
  "sales_trend",
  "product_sales",
  "size_sales",
  "color_sales",
  "customer_sales",
  "expenses",
  "inventory_valuation",
  "production_cost",
  "supplier_payables",
  "customer_receivables",
]);

export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("reports:view");
    await dbConnect();

    const sp = request.nextUrl.searchParams;
    const rawType = (sp.get("type") || "pnl").trim() as ReportExportType;
    if (!VALID_EXPORT_TYPES.has(rawType)) {
      throw new ApiError(400, "Unsupported report export type");
    }

    const { filename, csv } = await exportAccountingReportCsv({
      role: actor.role,
      type: rawType,
      preset: sp.get("preset"),
      from: sp.get("from"),
      to: sp.get("to"),
      granularity: sp.get("granularity"),
    });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

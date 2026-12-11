import { NextRequest, NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { getReturnableInvoiceItems } from "@/services/sales-return.service";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("billing:view");
    await dbConnect();

    const salesInvoiceId =
      request.nextUrl.searchParams.get("salesInvoiceId")?.trim() || "";
    if (!salesInvoiceId) {
      throw new ApiError(400, "salesInvoiceId query parameter is required");
    }

    const data = await getReturnableInvoiceItems(salesInvoiceId);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

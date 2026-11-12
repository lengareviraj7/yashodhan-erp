import { NextRequest, NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { getShopSettings } from "@/models/ShopSettings";
import {
  buildCustomerStatementCsv,
  getCustomerProfile,
} from "@/services/customer.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission("customers:view");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid customer identifier");
    }

    await dbConnect();
    const { searchParams } = new URL(request.url);
    const [profile, settings] = await Promise.all([
      getCustomerProfile(id, {
        from: searchParams.get("from"),
        to: searchParams.get("to"),
        entryType: searchParams.get("entryType"),
      }),
      getShopSettings(),
    ]);

    const csv = buildCustomerStatementCsv(
      profile,
      settings.companyName || "VastraFlow ERP"
    );

    const safeFileCode = profile.customer.customerCode
      .replace(/[^A-Z0-9_-]/gi, "_")
      .slice(0, 32);

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="statement-${safeFileCode}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

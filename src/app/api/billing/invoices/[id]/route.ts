import { NextRequest, NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { getSalesInvoiceDetail } from "@/services/billing.service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("billing:view");
    const { id } = await context.params;
    await dbConnect();

    const data = await getSalesInvoiceDetail(id, actor.role);

    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

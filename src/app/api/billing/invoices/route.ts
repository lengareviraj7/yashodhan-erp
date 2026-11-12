import { NextRequest, NextResponse } from "next/server";
import { dbConnect, withTransaction } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { billingCreateInvoiceSchema } from "@/lib/validation/phase2";
import {
  createWholesaleInvoice,
  listSalesInvoices,
} from "@/services/billing.service";

export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("billing:view");
    await dbConnect();

    const sp = request.nextUrl.searchParams;
    const data = await listSalesInvoices({
      role: actor.role,
      search: sp.get("search") ?? undefined,
      customerId: sp.get("customerId") ?? undefined,
      paymentStatus: sp.get("paymentStatus") ?? undefined,
      paymentMode: sp.get("paymentMode") ?? undefined,
      from: sp.get("from") ?? undefined,
      to: sp.get("to") ?? undefined,
      limit: sp.get("limit") ? Number(sp.get("limit")) : 50,
    });

    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("billing:create");
    const input = await parseBody(request, billingCreateInvoiceSchema);

    const result = await withTransaction(async (session) =>
      createWholesaleInvoice({
        input,
        actor,
        session,
      })
    );

    return NextResponse.json(result, {
      status: result.deduplicated ? 200 : 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

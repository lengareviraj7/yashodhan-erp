import { NextRequest, NextResponse } from "next/server";
import { dbConnect, withTransaction } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { salesReturnCreateSchema } from "@/lib/validation/phase2";
import {
  createSalesReturn,
  listSalesReturns,
} from "@/services/sales-return.service";

export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("billing:view");
    await dbConnect();

    const sp = request.nextUrl.searchParams;
    const data = await listSalesReturns({
      role: actor.role,
      customerId: sp.get("customerId") ?? undefined,
      salesInvoiceId: sp.get("salesInvoiceId") ?? undefined,
      search: sp.get("search") ?? undefined,
      limit: sp.get("limit") ? Number(sp.get("limit")) : 60,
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
    const input = await parseBody(request, salesReturnCreateSchema);

    const result = await withTransaction(async (session) =>
      createSalesReturn({
        input,
        actor,
        session,
      })
    );

    return NextResponse.json(result, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

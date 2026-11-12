import { NextRequest, NextResponse } from "next/server";
import { dbConnect, withTransaction } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { customerSchema } from "@/lib/validation/phase2";
import { createCustomer, listCustomers } from "@/services/customer.service";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("customers:view");
    await dbConnect();

    const { searchParams } = new URL(request.url);
    const data = await listCustomers({
      search: searchParams.get("search"),
      balanceStatus: searchParams.get("balanceStatus"),
      status: searchParams.get("status"),
      village: searchParams.get("village"),
      activeOnly: searchParams.get("activeOnly") === "true",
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
    const actor = await requirePermission("customers:manage");
    const input = await parseBody(request, customerSchema);

    const customer = await withTransaction((session) =>
      createCustomer({ input, actor, session })
    );

    return NextResponse.json({ customer }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { dbConnect, withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { customerUpdateSchema } from "@/lib/validation/phase2";
import {
  getCustomerProfile,
  updateCustomer,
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
    const profile = await getCustomerProfile(id, {
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      entryType: searchParams.get("entryType"),
    });

    return NextResponse.json(profile, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("customers:manage");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid customer identifier");
    }

    const input = await parseBody(request, customerUpdateSchema);
    const customer = await withTransaction((session) =>
      updateCustomer({ id, input, actor, session })
    );

    return NextResponse.json({ customer });
  } catch (error) {
    return handleApiError(error);
  }
}

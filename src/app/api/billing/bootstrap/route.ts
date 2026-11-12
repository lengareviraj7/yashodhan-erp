import { NextRequest, NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { getBillingBootstrapData } from "@/services/billing.service";

export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("billing:view");
    await dbConnect();

    const customerId =
      request.nextUrl.searchParams.get("customerId")?.trim() || undefined;

    const data = await getBillingBootstrapData({
      role: actor.role,
      customerId,
    });

    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { deferOnboarding } from "@/services/setup-import.service";

export async function POST() {
  try {
    const actor = await requirePermission("setup:manage");
    await dbConnect();
    const res = await deferOnboarding(actor);
    return NextResponse.json(res, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

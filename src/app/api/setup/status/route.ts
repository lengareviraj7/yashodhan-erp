import { NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { getSetupStatusOverview } from "@/services/setup-import.service";

export async function GET() {
  try {
    await requirePermission("setup:manage");
    await dbConnect();
    const overview = await getSetupStatusOverview();
    return NextResponse.json(overview, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

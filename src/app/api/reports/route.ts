import { NextRequest, NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { generateBusinessReports } from "@/services/accounting.service";

export async function GET(request: NextRequest) {
  try {
    const actor = await requirePermission("reports:view");
    await dbConnect();

    const sp = request.nextUrl.searchParams;
    const reports = await generateBusinessReports({
      role: actor.role,
      preset: sp.get("preset"),
      from: sp.get("from"),
      to: sp.get("to"),
      granularity: sp.get("granularity"),
    });

    return NextResponse.json(reports, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

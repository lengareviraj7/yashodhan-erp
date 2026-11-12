import { NextRequest, NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { escapeRegex } from "@/lib/validation/common";
import { AuditLog } from "@/models/AuditLog";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("audit:view");
    await dbConnect();

    const { searchParams } = new URL(request.url);
    const action = searchParams.get("action")?.trim();
    const entityType = searchParams.get("entityType")?.trim();
    const search = searchParams.get("search")?.trim();
    const rawLimit = Number(searchParams.get("limit") || 50);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 200)
      : 50;

    const filter: Record<string, unknown> = {};
    if (action && action !== "ALL") filter.action = action;
    if (entityType && entityType !== "ALL") filter.entityType = entityType;
    if (search) {
      const safeQ = escapeRegex(search);
      filter.$or = [
        { summary: { $regex: safeQ, $options: "i" } },
        { actorName: { $regex: safeQ, $options: "i" } },
        { actorUsername: { $regex: safeQ, $options: "i" } },
        { entityLabel: { $regex: safeQ, $options: "i" } },
      ];
    }

    const logs = await AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    return NextResponse.json(
      { logs },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

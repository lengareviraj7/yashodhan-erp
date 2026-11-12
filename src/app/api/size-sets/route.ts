import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { standaloneSizeSetSchema } from "@/lib/validation/phase2";
import { recordAuditLog } from "@/models/AuditLog";
import {
  hydrateSizeSets,
  upsertStandaloneSizeSet,
} from "@/services/size-set.service";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("sizeSets:view");
    const { searchParams } = new URL(request.url);
    const productStyleId = searchParams.get("productStyleId");
    const color = searchParams.get("color")?.trim();
    const activeOnly = searchParams.get("activeOnly") === "true";

    const filter: Record<string, unknown> = {};
    if (productStyleId) {
      if (!objectIdSchema.safeParse(productStyleId).success) {
        throw new ApiError(400, "Invalid productStyleId filter");
      }
      filter.productStyleId = new Types.ObjectId(productStyleId);
    }
    if (activeOnly) {
      filter.isActive = true;
    }

    let sizeSets = await hydrateSizeSets(filter);
    if (color && color.toLowerCase() !== "all") {
      sizeSets = sizeSets.filter(
        (s) => s.color.toLowerCase() === color.toLowerCase()
      );
    }

    return NextResponse.json(
      { sizeSets },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("sizeSets:manage");
    const input = await parseBody(request, standaloneSizeSetSchema);

    const sizeSet = await withTransaction(async (session) => {
      const created = await upsertStandaloneSizeSet({
        input,
        actorId: new Types.ObjectId(actor.id),
        session,
      });

      await recordAuditLog(
        {
          actor,
          action: "SIZE_SET_CREATED",
          entityType: "SIZE_SET",
          entityId: created._id,
          entityLabel: `${created.styleCode} / ${created.color} / ${created.code}`,
          summary: `Created size set "${created.name}" (${created.code}) for ${created.styleCode} (${created.color}) — ${created.totalShirtsPerSet} shirts, final price ₹${(created.finalSetPricePaise / 100).toFixed(2)}`,
        },
        session
      );

      return created;
    });

    return NextResponse.json({ sizeSet }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

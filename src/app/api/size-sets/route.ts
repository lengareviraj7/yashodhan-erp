import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { standaloneSizeSetCreateSchema } from "@/lib/validation/phase2";
import { suggestShortColorCode } from "@/lib/domain/product-pricing";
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
    const input = await parseBody(request, standaloneSizeSetCreateSchema);

    const rawColors =
      input.colors && input.colors.length > 0
        ? input.colors
        : input.color
          ? [input.color]
          : [];
    const seenColors = new Set<string>();
    const targetColors: string[] = [];
    for (const c of rawColors) {
      const trimmed = c.trim();
      const key = trimmed.toLowerCase();
      if (trimmed && !seenColors.has(key)) {
        seenColors.add(key);
        targetColors.push(trimmed);
      }
    }

    if (targetColors.length === 0) {
      throw new ApiError(400, "Select at least one colour");
    }

    const createdSets = await withTransaction(async (session) => {
      const results = [];
      const isBatch = targetColors.length > 1;
      for (const col of targetColors) {
        const colorCode = isBatch
          ? `${input.code}-${suggestShortColorCode(col)}`.slice(0, 40)
          : input.code;
        const created = await upsertStandaloneSizeSet({
          input: {
            productStyleId: input.productStyleId,
            color: col,
            name: input.name,
            code: colorCode,
            items: input.items,
            discountType: input.discountType,
            discountValue: input.discountValue,
            isDefault: input.isDefault,
            isActive: input.isActive,
          },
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

        results.push(created);
      }
      return results;
    });

    return NextResponse.json(
      { sizeSet: createdSets[0], sizeSets: createdSets },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextResponse } from "next/server";
import { Types } from "mongoose";
import { withTransaction } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { availableSizesSchema } from "@/lib/validation/phase2";
import { normalizeSizeConfiguration } from "@/lib/domain/settings-defaults";
import { ShopSettings } from "@/models/ShopSettings";
import { recordAuditLog } from "@/models/AuditLog";

export async function PATCH(request: Request) {
  try {
    const actor = await requirePermission("settings:edit");
    const body = await parseBody(request, availableSizesSchema);

    const result = await withTransaction(async (session) => {
      const existing = await ShopSettings.findOne({ key: "DEFAULT" })
        .session(session)
        .lean();

      const { sizeCatalog, defaultSizes } = normalizeSizeConfiguration({
        existingCatalog: existing?.sizeCatalog,
        incomingCatalog: body.sizeCatalog,
        incomingDefaultSizes: body.defaultSizes,
      });

      const doc = await ShopSettings.findOneAndUpdate(
        { key: "DEFAULT" },
        {
          $set: {
            defaultSizes,
            sizeCatalog,
            updatedBy: new Types.ObjectId(actor.id),
          },
        },
        { upsert: true, returnDocument: "after", session }
      ).lean();

      await recordAuditLog(
        {
          actor,
          action: "DEFAULT_SIZES_UPDATED",
          entityType: "SHOP_SETTINGS",
          entityId: "DEFAULT",
          entityLabel: "Available Shirt Sizes",
          summary: `${actor.name} updated active shirt sizes to: ${defaultSizes.join(", ")}`,
          metadata: {
            defaultSizes,
            inactiveSizes: sizeCatalog
              .filter((s) => !s.isActive)
              .map((s) => s.code),
          },
        },
        session
      );

      return {
        defaultSizes: doc?.defaultSizes ?? defaultSizes,
        sizeCatalog: doc?.sizeCatalog ?? sizeCatalog,
      };
    });

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

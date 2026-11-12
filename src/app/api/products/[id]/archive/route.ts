import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { recordAuditLog } from "@/models/AuditLog";
import { archiveOrRestoreProduct } from "@/services/product.service";

const archiveActionSchema = z.object({
  action: z.enum(["ARCHIVE", "RESTORE"]),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("products:manage");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid product identifier");
    }
    const { action } = await parseBody(request, archiveActionSchema);

    const product = await withTransaction(async (session) => {
      const hydrated = await archiveOrRestoreProduct({
        styleId: id,
        action,
        actorId: new Types.ObjectId(actor.id),
        session,
      });

      await recordAuditLog(
        {
          actor,
          action: action === "ARCHIVE" ? "PRODUCT_ARCHIVED" : "PRODUCT_RESTORED",
          entityType: "PRODUCT_STYLE",
          entityId: hydrated._id,
          entityLabel: hydrated.styleCode,
          summary: `${action === "ARCHIVE" ? "Archived" : "Restored"} shirt style ${hydrated.styleCode} — ${hydrated.name}`,
        },
        session
      );

      return hydrated;
    });

    return NextResponse.json({ product });
  } catch (error) {
    return handleApiError(error);
  }
}

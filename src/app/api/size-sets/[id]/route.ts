import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";
import { dbConnect, withTransaction } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { standaloneSizeSetSchema } from "@/lib/validation/phase2";
import { SizeSet } from "@/models/SizeSet";
import { recordAuditLog } from "@/models/AuditLog";
import {
  hydrateSingleSizeSet,
  upsertStandaloneSizeSet,
} from "@/services/size-set.service";

const toggleOnlySchema = z
  .object({
    isActive: z.boolean(),
  })
  .strict();

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission("sizeSets:view");
    await dbConnect();
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid size set identifier");
    }

    const sizeSet = await hydrateSingleSizeSet(new Types.ObjectId(id));
    return NextResponse.json(
      { sizeSet },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("sizeSets:manage");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid size set identifier");
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new ApiError(400, "Invalid JSON request body");
    }

    const toggleCheck = toggleOnlySchema.safeParse(rawBody);
    if (toggleCheck.success) {
      const sizeSet = await withTransaction(async (session) => {
        const doc = await SizeSet.findOne({
          _id: id,
          isDeleted: false,
        }).session(session);
        if (!doc) {
          throw new ApiError(404, "Size set not found");
        }
        doc.isActive = toggleCheck.data.isActive;
        doc.updatedBy = new Types.ObjectId(actor.id);
        await doc.save({ session });

        const hydrated = await hydrateSingleSizeSet(doc._id, session);
        await recordAuditLog(
          {
            actor,
            action: "SIZE_SET_UPDATED",
            entityType: "SIZE_SET",
            entityId: hydrated._id,
            entityLabel: `${hydrated.styleCode} / ${hydrated.color} / ${hydrated.code}`,
            summary: `${hydrated.isActive ? "Activated" : "Paused"} size set "${hydrated.name}" (${hydrated.styleCode} · ${hydrated.color})`,
          },
          session
        );
        return hydrated;
      });

      return NextResponse.json({ sizeSet });
    }

    const parsedFull = standaloneSizeSetSchema.safeParse(rawBody);
    if (!parsedFull.success) {
      throw new ApiError(400, "Validation failed", parsedFull.error.flatten());
    }

    const sizeSet = await withTransaction(async (session) => {
      const updated = await upsertStandaloneSizeSet({
        setId: id,
        input: parsedFull.data,
        actorId: new Types.ObjectId(actor.id),
        session,
      });

      await recordAuditLog(
        {
          actor,
          action: "SIZE_SET_UPDATED",
          entityType: "SIZE_SET",
          entityId: updated._id,
          entityLabel: `${updated.styleCode} / ${updated.color} / ${updated.code}`,
          summary: `Updated size set "${updated.name}" (${updated.code}) for ${updated.styleCode} (${updated.color})`,
        },
        session
      );

      return updated;
    });

    return NextResponse.json({ sizeSet });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("sizeSets:manage");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid size set identifier");
    }

    await withTransaction(async (session) => {
      const doc = await SizeSet.findOne({
        _id: id,
        isDeleted: false,
      }).session(session);
      if (!doc) {
        throw new ApiError(404, "Size set not found");
      }

      doc.isActive = false;
      doc.isDeleted = true;
      doc.deletedAt = new Date();
      doc.deletedBy = new Types.ObjectId(actor.id);
      doc.updatedBy = new Types.ObjectId(actor.id);
      await doc.save({ session });

      await recordAuditLog(
        {
          actor,
          action: "SIZE_SET_ARCHIVED",
          entityType: "SIZE_SET",
          entityId: doc._id.toString(),
          entityLabel: `${doc.color} / ${doc.setCode || doc.setName}`,
          summary: `Archived size set "${doc.setName}" (${doc.color})`,
        },
        session
      );
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}

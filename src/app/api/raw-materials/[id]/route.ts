import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { dbConnect, withTransaction } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { rawMaterialUpdateSchema } from "@/lib/validation/phase2";
import { RawMaterial } from "@/models/RawMaterial";
import { StockMovement } from "@/models/StockMovement";
import { FabricPurchase } from "@/models/FabricPurchase";
import { recordAuditLog } from "@/models/AuditLog";
import { rupeesToPaise } from "@/lib/format";
import {
  getRawMaterialDetail,
  listHydratedRawMaterials,
} from "@/services/raw-material.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission("rawMaterials:view");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid raw material identifier");
    }

    await dbConnect();
    const { searchParams } = new URL(request.url);
    const detail = await getRawMaterialDetail(id, {
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      movementType: searchParams.get("movementType"),
    });

    return NextResponse.json(detail, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("rawMaterials:manage");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid raw material identifier");
    }

    let rawJson: unknown;
    try {
      rawJson = await request.json();
    } catch {
      throw new ApiError(400, "Invalid JSON request body");
    }

    if (rawJson && typeof rawJson === "object") {
      const rec = rawJson as Record<string, unknown>;
      if ("currentStock" in rec || "openingStock" in rec) {
        throw new ApiError(
          400,
          "Stock levels cannot be edited directly. Record a Fabric Purchase or Stock Adjustment instead."
        );
      }
    }

    const parsed = rawMaterialUpdateSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new ApiError(400, "Validation failed", parsed.error.flatten());
    }
    const input = parsed.data;

    await withTransaction(async (session) => {
      const actorId = new Types.ObjectId(actor.id);
      const doc = await RawMaterial.findOne({ _id: id, isDeleted: false }).session(
        session
      );
      if (!doc) {
        throw new ApiError(404, "Raw material not found");
      }

      if (input.avgCostPerUnit !== undefined) {
        const nextAvgPaise = rupeesToPaise(input.avgCostPerUnit);
        if (nextAvgPaise !== doc.avgCostPerUnitPaise && doc.currentStock > 0) {
          throw new ApiError(
            400,
            "Average cost cannot be overwritten manually while stock is available. Record a Fabric Purchase or Stock Adjustment to update weighted cost."
          );
        }
        doc.avgCostPerUnitPaise = nextAvgPaise;
      }

      if (input.code !== undefined) doc.code = input.code;
      if (input.name !== undefined) doc.name = input.name;
      if (input.materialType !== undefined) doc.materialType = input.materialType;
      if (input.fabricType !== undefined) doc.fabricType = input.fabricType;
      if (input.color !== undefined) doc.color = input.color;
      if (input.gsm !== undefined) doc.gsm = input.gsm;
      if (input.widthInches !== undefined) doc.widthInches = input.widthInches;
      if (input.unit !== undefined) doc.unit = input.unit;
      if (input.reorderLevel !== undefined) doc.reorderLevel = input.reorderLevel;
      if (input.hsnCode !== undefined) doc.hsnCode = input.hsnCode;
      if (input.gstRate !== undefined) doc.gstRate = input.gstRate;
      if (input.isActive !== undefined) doc.isActive = input.isActive;
      doc.updatedBy = actorId;

      await doc.save({ session });

      await recordAuditLog(
        {
          actor,
          action: "RAW_MATERIAL_UPDATED",
          entityType: "RAW_MATERIAL",
          entityId: doc._id.toString(),
          entityLabel: doc.code,
          summary: `Updated raw material ${doc.code} — ${doc.name}`,
        },
        session
      );
    });

    const [material] = await listHydratedRawMaterials({
      id,
      includeInactive: true,
    });
    return NextResponse.json({ material });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("rawMaterials:manage");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid raw material identifier");
    }

    const result = await withTransaction(async (session) => {
      const actorId = new Types.ObjectId(actor.id);
      const doc = await RawMaterial.findOne({ _id: id, isDeleted: false }).session(
        session
      );
      if (!doc) {
        throw new ApiError(404, "Raw material not found");
      }

      if (doc.currentStock > 0) {
        throw new ApiError(
          400,
          `Cannot archive/delete "${doc.code}" while ${doc.currentStock} ${doc.unit} remains in stock. Adjust stock to 0 first or mark inactive via Edit.`
        );
      }

      const [movementCount, purchaseCount] = await Promise.all([
        StockMovement.countDocuments({ rawMaterialId: doc._id }).session(session),
        FabricPurchase.countDocuments({
          "items.rawMaterialId": doc._id,
        }).session(session),
      ]);

      const hasHistory = movementCount > 0 || purchaseCount > 0;
      doc.isActive = false;
      if (!hasHistory) {
        doc.isDeleted = true;
        doc.deletedAt = new Date();
        doc.deletedBy = actorId;
      }
      doc.updatedBy = actorId;
      await doc.save({ session });

      await recordAuditLog(
        {
          actor,
          action: hasHistory ? "RAW_MATERIAL_ARCHIVED" : "RAW_MATERIAL_DELETED",
          entityType: "RAW_MATERIAL",
          entityId: doc._id.toString(),
          entityLabel: doc.code,
          summary: `${hasHistory ? "Archived" : "Soft-deleted"} raw material ${doc.code} — ${doc.name}`,
        },
        session
      );

      return { archived: true, softDeleted: !hasHistory };
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

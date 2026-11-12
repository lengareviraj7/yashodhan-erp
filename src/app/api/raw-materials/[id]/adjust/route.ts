import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { rawMaterialAdjustSchema } from "@/lib/validation/phase2";
import { RawMaterial } from "@/models/RawMaterial";
import { StockMovement } from "@/models/StockMovement";
import { recordAuditLog } from "@/models/AuditLog";
import { round2, rupeesToPaise } from "@/lib/format";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("rawMaterials:manage");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid raw material identifier");
    }
    const input = await parseBody(request, rawMaterialAdjustSchema);

    const result = await withTransaction(async (session) => {
      const actorId = new Types.ObjectId(actor.id);
      const qty = round2(input.quantity);
      const isOut = input.adjustmentType === "ADJUSTMENT_OUT";
      const delta = isOut ? -qty : qty;

      const updated = await RawMaterial.findOneAndUpdate(
        {
          _id: id,
          isDeleted: false,
          ...(isOut ? { currentStock: { $gte: qty } } : {}),
        },
        {
          $inc: { currentStock: delta },
          $set: { updatedBy: actorId },
        },
        {
          returnDocument: "after",
          session,
        }
      );

      if (!updated) {
        const exists = await RawMaterial.findOne({
          _id: id,
          isDeleted: false,
        }).session(session);
        if (!exists) {
          throw new ApiError(404, "Raw material not found");
        }
        throw new ApiError(
          400,
          `Insufficient stock for ${exists.name}. Available: ${exists.currentStock} ${exists.unit}, requested deduction: ${qty} ${exists.unit}`
        );
      }

      if (updated.currentStock < 0) {
        throw new ApiError(400, "Stock cannot become negative");
      }

      const unitCostPaise =
        input.unitCost !== undefined
          ? rupeesToPaise(input.unitCost)
          : (updated.avgCostPerUnitPaise ?? 0);

      if (!isOut && input.unitCost !== undefined && updated.currentStock > 0) {
        const prevStock = round2(updated.currentStock - qty);
        const prevValPaise = prevStock * (updated.avgCostPerUnitPaise || 0);
        const newValPaise = qty * unitCostPaise;
        updated.avgCostPerUnitPaise = Math.round(
          (prevValPaise + newValPaise) / updated.currentStock
        );
        await updated.save({ session });
      }

      const [movement] = await StockMovement.create(
        [
          {
            itemType: "RAW_MATERIAL",
            rawMaterialId: updated._id,
            skuLabel: `${updated.code} (${updated.name})`,
            movementType: input.adjustmentType,
            quantityDelta: delta,
            balanceAfter: round2(updated.currentStock),
            unit: updated.unit,
            unitCostPaise,
            totalValuePaise: Math.round(delta * unitCostPaise),
            referenceType: "STOCK_ADJUSTMENT",
            referenceId: updated._id,
            referenceNumber: updated.code,
            notes: input.notes,
            createdBy: actorId,
            createdByName: actor.name,
          },
        ],
        { session }
      );

      await recordAuditLog(
        {
          actor,
          action: "RAW_STOCK_ADJUSTED",
          entityType: "RAW_MATERIAL",
          entityId: updated._id.toString(),
          entityLabel: updated.code,
          summary: `${isOut ? "Deducted" : "Added"} ${qty} ${updated.unit} on ${updated.code}: ${input.notes}`,
          metadata: {
            delta,
            balanceAfter: updated.currentStock,
            movementId: movement._id.toString(),
          },
        },
        session
      );

      return { material: updated, movement };
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}

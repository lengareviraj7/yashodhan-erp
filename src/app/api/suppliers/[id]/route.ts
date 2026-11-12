import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { dbConnect, withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { supplierSchema } from "@/lib/validation/phase2";
import { Supplier } from "@/models/Supplier";
import { SupplierLedgerEntry } from "@/models/SupplierLedgerEntry";
import { recordAuditLog } from "@/models/AuditLog";
import { rupeesToPaise } from "@/lib/format";
import {
  getSupplierDetail,
  serializeSupplier,
} from "@/services/supplier.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission("suppliers:view");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid supplier identifier");
    }

    await dbConnect();
    const { searchParams } = new URL(request.url);
    const detail = await getSupplierDetail(id, {
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      entryType: searchParams.get("entryType"),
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
    const actor = await requirePermission("suppliers:manage");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid supplier identifier");
    }
    const input = await parseBody(request, supplierSchema.partial());

    const supplier = await withTransaction(async (session) => {
      const actorId = new Types.ObjectId(actor.id);
      const doc = await Supplier.findOne({ _id: id, isDeleted: false }).session(
        session
      );
      if (!doc) {
        throw new ApiError(404, "Supplier / Job-Worker not found");
      }

      if (input.name !== undefined) doc.name = input.name;
      if (input.partyType !== undefined) doc.partyType = input.partyType;
      if (input.contactPerson !== undefined) doc.contactPerson = input.contactPerson;
      if (input.phone !== undefined) doc.phone = input.phone;
      if (input.email !== undefined) doc.email = input.email;
      if (input.city !== undefined) doc.city = input.city;
      if (input.address !== undefined) doc.address = input.address;
      if (input.gstin !== undefined) doc.gstin = input.gstin;
      if (input.stateCode !== undefined) doc.stateCode = input.stateCode;
      if (input.defaultStitchingRate !== undefined) {
        doc.defaultStitchingRatePaise = rupeesToPaise(input.defaultStitchingRate);
      }

      if (input.openingBalance !== undefined) {
        const nextOpeningPaise = rupeesToPaise(input.openingBalance);
        if (nextOpeningPaise !== doc.openingBalancePaise) {
          const txnCount = await SupplierLedgerEntry.countDocuments({
            supplierId: doc._id,
            entryType: { $ne: "OPENING_BALANCE" },
          }).session(session);
          if (txnCount > 0) {
            throw new ApiError(
              400,
              "Cannot change opening balance after financial transactions exist. Record a ledger adjustment instead."
            );
          }

          doc.openingBalancePaise = nextOpeningPaise;
          doc.outstandingPayablePaise =
            doc.openingBalancePaise + doc.totalBilledPaise - doc.totalPaidPaise;

          await SupplierLedgerEntry.deleteMany({
            supplierId: doc._id,
            entryType: "OPENING_BALANCE",
          }).session(session);

          if (nextOpeningPaise !== 0) {
            await SupplierLedgerEntry.create(
              [
                {
                  supplierId: doc._id,
                  entryDate: new Date(),
                  entryType: "OPENING_BALANCE",
                  creditPaise: nextOpeningPaise > 0 ? nextOpeningPaise : 0,
                  debitPaise:
                    nextOpeningPaise < 0 ? Math.abs(nextOpeningPaise) : 0,
                  runningBalancePaise: nextOpeningPaise,
                  referenceType: "SUPPLIER",
                  referenceId: doc._id,
                  referenceNumber: `OPEN-${doc._id.toString().slice(-6).toUpperCase()}`,
                  description: `Updated opening balance for ${doc.name}`,
                  createdBy: actorId,
                },
              ],
              { session }
            );
          }
        }
      }

      if (input.notes !== undefined) doc.notes = input.notes;
      if (input.isActive !== undefined) doc.isActive = input.isActive;
      doc.updatedBy = actorId;

      await doc.save({ session });

      await recordAuditLog(
        {
          actor,
          action: "SUPPLIER_UPDATED",
          entityType: "SUPPLIER",
          entityId: doc._id.toString(),
          entityLabel: doc.name,
          summary: `Updated party "${doc.name}"`,
        },
        session
      );

      return serializeSupplier(doc);
    });

    return NextResponse.json({ supplier });
  } catch (error) {
    return handleApiError(error);
  }
}

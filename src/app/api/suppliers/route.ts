import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { dbConnect, withTransaction } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { escapeRegex } from "@/lib/validation/common";
import { supplierSchema } from "@/lib/validation/phase2";
import { Supplier, type ISupplier } from "@/models/Supplier";
import { SupplierLedgerEntry } from "@/models/SupplierLedgerEntry";
import { recordAuditLog } from "@/models/AuditLog";
import { rupeesToPaise } from "@/lib/format";
import { serializeSupplier } from "@/services/supplier.service";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("suppliers:view");
    await dbConnect();

    const { searchParams } = new URL(request.url);
    const partyType = searchParams.get("partyType");
    const activeOnly = searchParams.get("activeOnly") === "true";
    const status = searchParams.get("status");
    const search = searchParams.get("search")?.trim();

    const filter: Record<string, unknown> = { isDeleted: false };
    if (partyType && partyType !== "ALL") {
      if (partyType === "FABRIC_SUPPLIER") {
        filter.partyType = { $in: ["FABRIC_SUPPLIER", "BOTH"] };
      } else if (partyType === "JOB_WORKER") {
        filter.partyType = { $in: ["JOB_WORKER", "BOTH"] };
      } else {
        filter.partyType = partyType;
      }
    }
    if (activeOnly || status === "ACTIVE") {
      filter.isActive = true;
    } else if (status === "INACTIVE") {
      filter.isActive = false;
    }
    if (search) {
      const safeQ = new RegExp(escapeRegex(search), "i");
      filter.$or = [
        { name: safeQ },
        { contactPerson: safeQ },
        { city: safeQ },
        { phone: safeQ },
        { gstin: safeQ },
      ];
    }

    const docs = await Supplier.find(filter)
      .sort({ isActive: -1, name: 1 })
      .lean();

    return NextResponse.json(
      { suppliers: docs.map((s) => serializeSupplier(s as ISupplier)) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("suppliers:manage");
    const input = await parseBody(request, supplierSchema);

    const supplier = await withTransaction(async (session) => {
      const actorId = new Types.ObjectId(actor.id);
      const openingBalancePaise = rupeesToPaise(input.openingBalance);
      const defaultStitchingRatePaise = rupeesToPaise(
        input.defaultStitchingRate
      );

      const [created] = await Supplier.create(
        [
          {
            name: input.name,
            partyType: input.partyType,
            contactPerson: input.contactPerson,
            phone: input.phone,
            email: input.email,
            city: input.city,
            address: input.address,
            gstin: input.gstin,
            stateCode: input.stateCode,
            defaultStitchingRatePaise,
            openingBalancePaise,
            totalBilledPaise: 0,
            totalPaidPaise: 0,
            outstandingPayablePaise: openingBalancePaise,
            notes: input.notes,
            isActive: input.isActive,
            createdBy: actorId,
          },
        ],
        { session }
      );

      if (openingBalancePaise !== 0) {
        await SupplierLedgerEntry.create(
          [
            {
              supplierId: created._id,
              entryDate: new Date(),
              entryType: "OPENING_BALANCE",
              creditPaise: openingBalancePaise > 0 ? openingBalancePaise : 0,
              debitPaise:
                openingBalancePaise < 0 ? Math.abs(openingBalancePaise) : 0,
              runningBalancePaise: openingBalancePaise,
              referenceType: "SUPPLIER",
              referenceId: created._id,
              referenceNumber: `OPEN-${created._id.toString().slice(-6).toUpperCase()}`,
              description: `Opening balance for ${created.name}`,
              createdBy: actorId,
            },
          ],
          { session }
        );
      }

      await recordAuditLog(
        {
          actor,
          action: "SUPPLIER_CREATED",
          entityType: "SUPPLIER",
          entityId: created._id.toString(),
          entityLabel: created.name,
          summary: `Added ${created.partyType} party "${created.name}"`,
          metadata: {
            partyType: created.partyType,
            openingBalancePaise,
          },
        },
        session
      );

      return serializeSupplier(created);
    });

    return NextResponse.json({ supplier }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

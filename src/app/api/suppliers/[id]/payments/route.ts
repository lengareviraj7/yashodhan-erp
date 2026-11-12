import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { dbConnect, withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { supplierPaymentSchema } from "@/lib/validation/phase2";
import { Supplier } from "@/models/Supplier";
import { FabricPurchase, type IFabricPurchase } from "@/models/FabricPurchase";
import {
  ProductionReceipt,
  type IProductionReceipt,
} from "@/models/ProductionReceipt";
import {
  SupplierPayment,
  type ISupplierPayment,
} from "@/models/SupplierPayment";
import { serializeFabricPurchase } from "@/services/purchase.service";
import { serializeProductionReceipt } from "@/services/job-work.service";
import {
  recordSeparateSupplierPayment,
  serializeSupplierPayment,
} from "@/services/supplier.service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission("suppliers:view");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid supplier identifier");
    }

    await dbConnect();
    const supplier = await Supplier.findOne({ _id: id, isDeleted: false })
      .select("_id name outstandingPayablePaise totalBilledPaise totalPaidPaise")
      .lean();
    if (!supplier) {
      throw new ApiError(404, "Supplier not found");
    }

    const supplierObjId = new Types.ObjectId(id);
    const [payments, openPurchases, openReceipts] = await Promise.all([
      SupplierPayment.find({ supplierId: supplierObjId })
        .sort({ paymentDate: -1, createdAt: -1 })
        .limit(100)
        .lean(),
      FabricPurchase.find({
        supplierId: supplierObjId,
        status: "POSTED",
        balancePayablePaise: { $gt: 0 },
      })
        .sort({ purchaseDate: 1, createdAt: 1, _id: 1 })
        .lean(),
      ProductionReceipt.find({
        jobWorkerId: supplierObjId,
        status: "POSTED",
        balancePayablePaise: { $gt: 0 },
      })
        .sort({ receiptDate: 1, createdAt: 1, _id: 1 })
        .lean(),
    ]);

    return NextResponse.json(
      {
        payments: payments.map((p) =>
          serializeSupplierPayment(p as ISupplierPayment)
        ),
        openPurchases: openPurchases.map((b) =>
          serializeFabricPurchase(b as IFabricPurchase)
        ),
        openReceipts: openReceipts.map((r) =>
          serializeProductionReceipt(r as IProductionReceipt)
        ),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("suppliers:manage");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid supplier identifier");
    }

    const input = await parseBody(request, supplierPaymentSchema);

    const result = await withTransaction(async (session) =>
      recordSeparateSupplierPayment({
        supplierId: id,
        actor,
        input,
        session,
      })
    );

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

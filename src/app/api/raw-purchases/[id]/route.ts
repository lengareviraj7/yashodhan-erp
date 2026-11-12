import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { dbConnect } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { SupplierPayment, type ISupplierPayment } from "@/models/SupplierPayment";
import { getFabricPurchaseById } from "@/services/purchase.service";
import { serializeSupplierPayment } from "@/services/supplier.service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission("purchases:view");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid purchase identifier");
    }

    await dbConnect();
    const [purchase, paymentDocs] = await Promise.all([
      getFabricPurchaseById(id),
      SupplierPayment.find({
        "allocations.fabricPurchaseId": new Types.ObjectId(id),
      })
        .sort({ paymentDate: -1, createdAt: -1 })
        .lean(),
    ]);

    return NextResponse.json(
      {
        purchase,
        payments: paymentDocs.map((p) =>
          serializeSupplierPayment(p as ISupplierPayment)
        ),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

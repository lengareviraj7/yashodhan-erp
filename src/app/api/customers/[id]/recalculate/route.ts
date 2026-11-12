import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { withTransaction } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { recordAuditLog } from "@/models/AuditLog";
import {
  recalculateCustomerLedger,
  serializeCustomer,
} from "@/services/customer.service";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requirePermission("customers:manage");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid customer identifier");
    }

    const customer = await withTransaction(async (session) => {
      const updated = await recalculateCustomerLedger(
        id,
        session,
        new Types.ObjectId(actor.id)
      );

      await recordAuditLog(
        {
          actor,
          action: "CUSTOMER_LEDGER_RECALCULATED",
          entityType: "CUSTOMER",
          entityId: updated._id.toString(),
          entityLabel: `${updated.shopName} (${updated.customerCode})`,
          summary: `Recalculated running ledger for "${updated.shopName}"`,
          metadata: {
            outstandingBalancePaise: updated.outstandingBalancePaise,
            totalInvoicedPaise: updated.totalInvoicedPaise,
            totalPaidPaise: updated.totalPaidPaise,
            totalReturnedPaise: updated.totalReturnedPaise,
          },
        },
        session
      );

      return serializeCustomer(updated);
    });

    return NextResponse.json({ customer });
  } catch (error) {
    return handleApiError(error);
  }
}

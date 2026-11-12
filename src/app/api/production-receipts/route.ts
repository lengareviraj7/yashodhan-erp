import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { dbConnect } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema, parseDateRangeFilter } from "@/lib/validation/common";
import {
  ProductionReceipt,
  type IProductionReceipt,
} from "@/models/ProductionReceipt";
import { serializeProductionReceipt } from "@/services/job-work.service";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("jobWork:view");
    await dbConnect();

    const { searchParams } = new URL(request.url);
    const jobWorkOrderId = searchParams.get("jobWorkOrderId");
    const jobWorkerId = searchParams.get("jobWorkerId");
    const rawLimit = Number(searchParams.get("limit") || 150);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 300)
      : 150;

    if (
      jobWorkOrderId &&
      !objectIdSchema.safeParse(jobWorkOrderId).success
    ) {
      throw new ApiError(400, "Invalid jobWorkOrderId filter");
    }
    if (
      jobWorkerId &&
      jobWorkerId !== "ALL" &&
      !objectIdSchema.safeParse(jobWorkerId).success
    ) {
      throw new ApiError(400, "Invalid jobWorkerId filter");
    }

    const filter: Record<string, unknown> = { status: "POSTED" };
    if (jobWorkOrderId) filter.jobWorkOrderId = new Types.ObjectId(jobWorkOrderId);
    if (jobWorkerId && jobWorkerId !== "ALL") {
      filter.jobWorkerId = new Types.ObjectId(jobWorkerId);
    }

    const dateRange = parseDateRangeFilter(
      searchParams.get("from"),
      searchParams.get("to")
    );
    if (dateRange) {
      filter.receiptDate = dateRange;
    }

    const docs = await ProductionReceipt.find(filter)
      .sort({ receiptDate: -1, createdAt: -1 })
      .limit(limit)
      .lean();

    return NextResponse.json(
      {
        receipts: docs.map((d) =>
          serializeProductionReceipt(d as IProductionReceipt)
        ),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { dbConnect, withTransaction } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import {
  jobWorkStatusSchema,
  jobWorkUpdateSchema,
} from "@/lib/validation/phase2";
import {
  getJobWorkOrderDetail,
  updateDraftJobWorkOrder,
  updateJobWorkOrderStatus,
} from "@/services/job-work.service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermission("jobWork:view");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid job work order identifier");
    }

    await dbConnect();
    const detail = await getJobWorkOrderDetail(id);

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
    const actor = await requirePermission("jobWork:manage");
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid job work order identifier");
    }

    let raw: unknown;
    try {
      raw = await request.json();
    } catch {
      throw new ApiError(400, "Invalid JSON request body");
    }

    if (
      typeof raw === "object" &&
      raw !== null &&
      "status" in raw &&
      (raw as { status?: unknown }).status !== undefined
    ) {
      const parsed = jobWorkStatusSchema.safeParse(raw);
      if (!parsed.success) {
        throw new ApiError(400, "Validation failed", parsed.error.flatten());
      }
      const order = await withTransaction(async (session) =>
        updateJobWorkOrderStatus({
          orderId: id,
          targetStatus: parsed.data.status,
          reason: parsed.data.reason,
          actor,
          session,
        })
      );
      return NextResponse.json({ order });
    }

    const parsed = jobWorkUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ApiError(400, "Validation failed", parsed.error.flatten());
    }

    const order = await withTransaction(async (session) =>
      updateDraftJobWorkOrder({
        orderId: id,
        input: parsed.data,
        actor,
        session,
      })
    );

    return NextResponse.json({ order });
  } catch (error) {
    return handleApiError(error);
  }
}

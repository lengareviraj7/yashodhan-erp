import { NextRequest, NextResponse } from "next/server";
import { dbConnect, withTransaction } from "@/lib/db";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { jobWorkCreateSchema } from "@/lib/validation/phase2";
import {
  createJobWorkOrder,
  listJobWorkDashboardData,
} from "@/services/job-work.service";

export async function GET(request: NextRequest) {
  try {
    await requirePermission("jobWork:view");
    await dbConnect();

    const { searchParams } = new URL(request.url);
    const jobWorkerId = searchParams.get("jobWorkerId");
    if (
      jobWorkerId &&
      jobWorkerId !== "ALL" &&
      !objectIdSchema.safeParse(jobWorkerId).success
    ) {
      throw new ApiError(400, "Invalid jobWorkerId filter");
    }

    const data = await listJobWorkDashboardData({
      status: searchParams.get("status"),
      jobWorkerId,
      search: searchParams.get("search"),
      from: searchParams.get("from"),
      to: searchParams.get("to"),
    });

    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requirePermission("jobWork:manage");
    const input = await parseBody(request, jobWorkCreateSchema);

    const order = await withTransaction(async (session) =>
      createJobWorkOrder({ input, actor, session })
    );

    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

import { NextRequest, NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { ApiError, handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { listJobWorkDashboardData } from "@/services/job-work.service";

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
      jobWorkerId,
      from: searchParams.get("from"),
      to: searchParams.get("to"),
    });

    return NextResponse.json(
      {
        report: data.report,
        jobWorkers: data.jobWorkers,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

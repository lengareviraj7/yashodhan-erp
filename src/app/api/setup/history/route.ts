import { NextResponse } from "next/server";
import { dbConnect } from "@/lib/db";
import { handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";
import { DataImportBatch } from "@/models/DataImportBatch";

export async function GET() {
  try {
    await requirePermission("setup:manage");
    await dbConnect();

    const batches = await DataImportBatch.find()
      .sort({ completedAt: -1 })
      .limit(50)
      .lean();

    return NextResponse.json(
      {
        batches: batches.map((b) => ({
          _id: b._id.toString(),
          batchNumber: b.batchNumber,
          importScope: b.importScope,
          sourceMode: b.sourceMode,
          status: b.status,
          fileNames: b.fileNames,
          summary: b.summary,
          validationWarnings: b.validationWarnings,
          notes: b.notes,
          importedByName: b.importedByName,
          completedAt: b.completedAt.toISOString(),
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

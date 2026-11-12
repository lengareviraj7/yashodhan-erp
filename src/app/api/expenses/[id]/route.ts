import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-utils";
import { requirePermission } from "@/lib/auth-guards";

async function rejectDirectMutation() {
  try {
    await requirePermission("expenses:manage");
    return NextResponse.json(
      {
        error:
          "Direct editing or deletion of posted expense vouchers is prohibited. Use a controlled correction or reversal entry.",
      },
      { status: 405, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH() {
  return rejectDirectMutation();
}

export async function PUT() {
  return rejectDirectMutation();
}

export async function DELETE() {
  return rejectDirectMutation();
}

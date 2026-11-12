import { dbConnect } from "@/lib/db";
import { escapeRegex } from "@/lib/validation/common";
import { AuditLog, recordAuditLog, type RecordAuditInput } from "@/models/AuditLog";
import type { ClientSession } from "mongoose";

export async function writeAuditEvent(
  input: RecordAuditInput,
  session?: ClientSession
): Promise<void> {
  return recordAuditLog(input, session);
}

export async function queryRecentAuditEvents(params?: {
  action?: string;
  entityType?: string;
  search?: string;
  limit?: number;
}) {
  await dbConnect();
  const limit = Math.min(Math.max(params?.limit ?? 50, 1), 200);
  const filter: Record<string, unknown> = {};
  if (params?.action && params.action !== "ALL") filter.action = params.action;
  if (params?.entityType && params.entityType !== "ALL") {
    filter.entityType = params.entityType;
  }
  if (params?.search?.trim()) {
    const q = escapeRegex(params.search.trim());
    filter.$or = [
      { summary: { $regex: q, $options: "i" } },
      { actorName: { $regex: q, $options: "i" } },
      { actorUsername: { $regex: q, $options: "i" } },
      { entityLabel: { $regex: q, $options: "i" } },
    ];
  }

  return AuditLog.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
}

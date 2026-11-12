import { dbConnect } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth-guards";
import { AuditLog } from "@/models/AuditLog";
import {
  AuditLogsClient,
  type AuditLogDTO,
} from "@/components/audit/audit-logs-client";

export const dynamic = "force-dynamic";

export default async function AuditLogsPage() {
  await requirePagePermission("audit:view");

  await dbConnect();
  const docs = await AuditLog.find().sort({ createdAt: -1 }).limit(100).lean();

  const initialLogs: AuditLogDTO[] = docs.map((d) => ({
    _id: d._id.toString(),
    actorUsername: d.actorUsername,
    actorName: d.actorName,
    actorRole: d.actorRole,
    action: d.action,
    entityType: d.entityType,
    entityLabel: d.entityLabel,
    summary: d.summary,
    createdAt: d.createdAt.toISOString(),
  }));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
          System Audit Logs
        </h1>
        <p className="text-sm text-slate-500">
          Security and operational traceability across all ERP modules.
        </p>
      </div>
      <AuditLogsClient initialLogs={initialLogs} />
    </div>
  );
}

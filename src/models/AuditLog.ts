import mongoose, { Schema, Types, type ClientSession } from "mongoose";

export interface IAuditLog {
  _id: Types.ObjectId;
  actorId: string;
  actorUsername: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string;
  entityLabel?: string;
  summary: string;
  beforeSnapshot?: Record<string, unknown>;
  afterSnapshot?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  createdAt: Date;
  updatedAt: Date;
}

const AuditLogSchema = new Schema<IAuditLog>(
  {
    actorId: { type: String, required: true, index: true },
    actorUsername: { type: String, required: true },
    actorName: { type: String, required: true },
    actorRole: { type: String, required: true },
    action: { type: String, required: true, index: true },
    entityType: { type: String, required: true, index: true },
    entityId: { type: String, index: true },
    entityLabel: { type: String },
    summary: { type: String, required: true },
    beforeSnapshot: { type: Schema.Types.Mixed },
    afterSnapshot: { type: Schema.Types.Mixed },
    metadata: { type: Schema.Types.Mixed },
    ipAddress: { type: String, trim: true },
  },
  {
    timestamps: true,
  }
);

AuditLogSchema.index({ createdAt: -1 });
AuditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
AuditLogSchema.index({ actorId: 1, createdAt: -1 });

export const AuditLog =
  (mongoose.models.AuditLog as mongoose.Model<IAuditLog>) ||
  mongoose.model<IAuditLog>("AuditLog", AuditLogSchema);

export interface RecordAuditInput {
  actor: {
    id: string;
    username: string;
    name: string;
    role: string;
  };
  action: string;
  entityType: string;
  entityId?: string;
  entityLabel?: string;
  summary: string;
  beforeSnapshot?: Record<string, unknown>;
  afterSnapshot?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}

const SENSITIVE_KEYS = new Set([
  "password",
  "passwordhash",
  "secret",
  "token",
  "authorization",
  "cookie",
]);

function sanitizeRecord(
  obj?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!obj) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(k.toLowerCase())) continue;
    clean[k] = v;
  }
  return clean;
}

export async function recordAuditLog(
  input: RecordAuditInput,
  session?: ClientSession
): Promise<void> {
  await AuditLog.create(
    [
      {
        actorId: input.actor.id,
        actorUsername: input.actor.username,
        actorName: input.actor.name,
        actorRole: input.actor.role,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        entityLabel: input.entityLabel,
        summary: input.summary,
        beforeSnapshot: sanitizeRecord(input.beforeSnapshot),
        afterSnapshot: sanitizeRecord(input.afterSnapshot),
        metadata: sanitizeRecord(input.metadata),
        ipAddress: input.ipAddress,
      },
    ],
    session ? { session } : undefined
  );
}

import { db, type Database } from "@/server/db";
import { auditLogs } from "@/server/db/schema";

export type AuditAction =
  | "ROLE_CREATED"
  | "ROLE_UPDATED"
  | "ROLE_CLONED"
  | "ROLE_DELETED"
  | "ROLE_ASSIGNED"
  | "ACCOUNT_CREATED"
  | "ACCOUNT_UPDATED"
  | "ACCOUNT_SUSPENDED"
  | "ACCOUNT_REACTIVATED"
  | "LOGIN_SUCCESS"
  | "LOGIN_FAILED"
  | "SENSITIVE_OVERRIDE"
  | "DOCUMENT_UPLOADED"
  | "DOCUMENT_REPLACED"
  | "DOCUMENT_DELETED"
  | "DOCUMENT_DOWNLOADED"
  | "ATTENDANCE_OVERRIDDEN"
  | "SHIFT_UPSERTED"
  | "LOCATION_EMERGENCY_REVOKED"
  | "LOCATION_TRACKING_RESTORED";

export interface RecordAuditEventInput {
  actorId?: string | null;
  action: AuditAction | string;
  targetType: "role" | "user" | "auth" | string;
  targetId?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
}

export async function recordAuditEvent(
  input: RecordAuditEventInput,
  database: Database = db,
) {
  const [created] = await database
    .insert(auditLogs)
    .values({
      actorId: input.actorId ?? null,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      summary: input.summary,
      metadata: input.metadata ?? {},
    })
    .returning();

  return created;
}

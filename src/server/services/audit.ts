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
  | "LOCATION_TRACKING_RESTORED"
  | "CRM_STAGE_UPSERTED"
  | "CRM_LEAD_CREATED"
  | "CRM_LEAD_STAGE_UPDATED"
  | "CRM_LEAD_CONVERTED"
  | "CRM_CUSTOMER_CREATED"
  | "CRM_DEAL_CREATED"
  | "CRM_DEAL_WON"
  | "CRM_INTERACTION_LOGGED"
  | "CRM_CUSTOMER_DOCUMENT_ATTACHED"
  | "FLEET_VEHICLE_UPSERTED"
  | "FLEET_VEHICLE_ASSIGNED"
  | "FLEET_VEHICLE_RETURNED"
  | "FLEET_ODOMETER_LOGGED"
  | "FLEET_FUEL_LOGGED"
  | "LOAN_ISSUED"
  | "LOAN_SCHEDULE_ADJUSTED"
  | "LOAN_MANUAL_REPAYMENT"
  | "SHARE_RULE_UPSERTED"
  | "SHARE_ACCRUED"
  | "SHARE_APPROVED"
  | "SALARY_STRUCTURE_UPSERTED"
  | "PAYROLL_FINALIZED"
  | "GEOFENCE_UPSERTED"
  | "SYSTEM_SETTINGS_UPDATED"
  | "BILL_SYNCED"
  | "BILL_CREATED"
  | "BILL_PAYMENT_RECORDED";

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

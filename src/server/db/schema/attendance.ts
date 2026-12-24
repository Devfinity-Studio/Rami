import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";

export const ATTENDANCE_STATUSES = [
  "PRESENT",
  "LATE",
  "HALF_DAY",
  "ABSENT",
  "LEAVE",
] as const;

export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const LEAVE_TYPES = [
  "PAID_LEAVE",
  "UNPAID_LEAVE",
  "SICK_LEAVE",
] as const;

export type LeaveType = (typeof LEAVE_TYPES)[number];

export const attendanceStatusEnum = pgEnum(
  "attendance_status",
  ATTENDANCE_STATUSES,
);

export const leaveTypeEnum = pgEnum("leave_type", LEAVE_TYPES);

export const shifts = pgTable("shifts", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 80 }).notNull().unique(),
  startTime: varchar("start_time", { length: 5 }).notNull(),
  endTime: varchar("end_time", { length: 5 }).notNull(),
  graceMinutes: integer("grace_minutes").notNull().default(15),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const officeGeofences = pgTable("office_geofences", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  centerLat: doublePrecision("center_lat").notNull(),
  centerLng: doublePrecision("center_lng").notNull(),
  radiusMeters: integer("radius_meters").notNull().default(200),
  isActive: boolean("is_active").notNull().default(true),
  createdById: uuid("created_by_id").references(() => users.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const attendanceRecords = pgTable(
  "attendance_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    shiftId: uuid("shift_id").references(() => shifts.id, {
      onDelete: "set null",
    }),
    workDate: varchar("work_date", { length: 10 }).notNull(),
    status: attendanceStatusEnum("status").notNull().default("PRESENT"),
    leaveType: leaveTypeEnum("leave_type"),
    checkInAt: timestamp("check_in_at", { withTimezone: true }),
    checkOutAt: timestamp("check_out_at", { withTimezone: true }),
    checkInLat: doublePrecision("check_in_lat"),
    checkInLng: doublePrecision("check_in_lng"),
    checkInAccuracy: doublePrecision("check_in_accuracy"),
    checkOutLat: doublePrecision("check_out_lat"),
    checkOutLng: doublePrecision("check_out_lng"),
    checkOutAccuracy: doublePrecision("check_out_accuracy"),
    selfieDataUrl: text("selfie_data_url"),
    geofenceId: uuid("geofence_id").references(() => officeGeofences.id, {
      onDelete: "set null",
    }),
    geofenceDistanceMeters: integer("geofence_distance_meters"),
    withinGeofence: boolean("within_geofence"),
    workedMinutes: integer("worked_minutes").notNull().default(0),
    isManualOverride: boolean("is_manual_override").notNull().default(false),
    overriddenById: uuid("overridden_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    auditReason: text("audit_reason"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("attendance_records_user_work_date_idx").on(
      table.userId,
      table.workDate,
    ),
    index("attendance_records_work_date_idx").on(table.workDate),
    index("attendance_records_status_idx").on(table.status),
  ],
);

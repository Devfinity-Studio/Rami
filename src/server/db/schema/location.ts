import {
  boolean,
  doublePrecision,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";

export const TRACKING_STATUSES = [
  "ONLINE_TRACKING",
  "STALE",
  "OFFLINE",
  "REVOKED",
] as const;

export type TrackingStatus = (typeof TRACKING_STATUSES)[number];

export const trackingStatusEnum = pgEnum(
  "tracking_status",
  TRACKING_STATUSES,
);

export const employeeLocations = pgTable(
  "employee_locations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clientPingId: varchar("client_ping_id", { length: 128 }).notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    accuracy: doublePrecision("accuracy"),
    speed: doublePrecision("speed"),
    heading: doublePrecision("heading"),
    source: varchar("source", { length: 32 }).notNull().default("web"),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("employee_locations_employee_ping_idx").on(
      table.employeeId,
      table.clientPingId,
    ),
    index("employee_locations_employee_recorded_idx").on(
      table.employeeId,
      table.recordedAt,
    ),
  ],
);

export const employeeTrackingStatus = pgTable("employee_tracking_status", {
  employeeId: uuid("employee_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  status: trackingStatusEnum("status").notNull().default("OFFLINE"),
  isRevoked: boolean("is_revoked").notNull().default(false),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  revokedById: uuid("revoked_by_id").references(() => users.id, {
    onDelete: "set null",
  }),
  revokeReason: text("revoke_reason"),
  lastPingAt: timestamp("last_ping_at", { withTimezone: true }),
  lastLat: doublePrecision("last_lat"),
  lastLng: doublePrecision("last_lng"),
  lastAccuracy: doublePrecision("last_accuracy"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

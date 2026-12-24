import {
  bigint,
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";

export const VEHICLE_FUEL_TYPES = [
  "PETROL",
  "DIESEL",
  "ELECTRIC",
  "HYBRID",
] as const;

export type VehicleFuelType = (typeof VEHICLE_FUEL_TYPES)[number];

export const vehicleFuelTypeEnum = pgEnum(
  "vehicle_fuel_type",
  VEHICLE_FUEL_TYPES,
);

export const VEHICLE_STATUSES = [
  "ACTIVE",
  "MAINTENANCE",
  "RETIRED",
] as const;

export type VehicleStatus = (typeof VEHICLE_STATUSES)[number];

export const vehicleStatusEnum = pgEnum("vehicle_status", VEHICLE_STATUSES);

export const vehicles = pgTable(
  "vehicles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    plateNumber: varchar("plate_number", { length: 32 }).notNull().unique(),
    model: varchar("model", { length: 120 }).notNull(),
    fuelType: vehicleFuelTypeEnum("fuel_type").notNull().default("PETROL"),
    tankCapacityLiters: integer("tank_capacity_liters").notNull().default(50),
    currentOdometerKm: integer("current_odometer_km").notNull().default(0),
    status: vehicleStatusEnum("status").notNull().default("ACTIVE"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("vehicles_status_idx").on(table.status)],
);

export const vehicleAssignments = pgTable(
  "vehicle_assignments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    assignedById: uuid("assigned_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    assignedAt: timestamp("assigned_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    returnedAt: timestamp("returned_at", { withTimezone: true }),
    startOdometerKm: integer("start_odometer_km").notNull().default(0),
    endOdometerKm: integer("end_odometer_km"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("vehicle_assignments_vehicle_id_idx").on(table.vehicleId),
    index("vehicle_assignments_employee_id_idx").on(table.employeeId),
    index("vehicle_assignments_returned_at_idx").on(table.returnedAt),
  ],
);

export const odometerLogs = pgTable(
  "odometer_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    loggedById: uuid("logged_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    startOdometerKm: integer("start_odometer_km").notNull(),
    endOdometerKm: integer("end_odometer_km").notNull(),
    distanceKm: integer("distance_km").notNull(),
    hasGap: boolean("has_gap").notNull().default(false),
    gapKm: integer("gap_km").notNull().default(0),
    tripPurpose: varchar("trip_purpose", { length: 160 }),
    loggedAt: timestamp("logged_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("odometer_logs_vehicle_id_idx").on(table.vehicleId),
    index("odometer_logs_employee_id_idx").on(table.employeeId),
    index("odometer_logs_logged_at_idx").on(table.loggedAt),
  ],
);

export const fuelLogs = pgTable(
  "fuel_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    loggedById: uuid("logged_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    odometerKm: integer("odometer_km").notNull(),
    litersMl: integer("liters_ml").notNull(),
    totalCostMinor: bigint("total_cost_minor", { mode: "number" }).notNull(),
    isFullTank: boolean("is_full_tank").notNull().default(true),
    receiptKey: text("receipt_key"),
    notes: text("notes"),
    filledAt: timestamp("filled_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("fuel_logs_vehicle_id_idx").on(table.vehicleId),
    index("fuel_logs_employee_id_idx").on(table.employeeId),
    index("fuel_logs_filled_at_idx").on(table.filledAt),
  ],
);

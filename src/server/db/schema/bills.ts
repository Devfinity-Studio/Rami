import {
  bigint,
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
import { customers } from "./crm";

export const BILL_STATUSES = [
  "OPEN",
  "PARTIAL",
  "PAID",
  "OVERDUE",
  "VOID",
] as const;
export type BillStatus = (typeof BILL_STATUSES)[number];
export const billStatusEnum = pgEnum("bill_status", BILL_STATUSES);

export const BILL_PAYMENT_METHODS = [
  "BANK_TRANSFER",
  "UPI",
  "CASH",
  "CARD",
  "CHEQUE",
] as const;
export type BillPaymentMethod = (typeof BILL_PAYMENT_METHODS)[number];

export const bills = pgTable(
  "bills",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    externalBillId: varchar("external_bill_id", { length: 120 }).unique(),
    billNumber: varchar("bill_number", { length: 64 }).notNull(),
    customerId: uuid("customer_id").references(() => customers.id, {
      onDelete: "set null",
    }),
    customerName: varchar("customer_name", { length: 160 }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    paidAmountMinor: bigint("paid_amount_minor", { mode: "number" })
      .notNull()
      .default(0),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    overdueLimitDays: integer("overdue_limit_days"),
    status: billStatusEnum("status").notNull().default("OPEN"),
    source: varchar("source", { length: 40 }).notNull().default("LIVE_SYNC"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    notes: text("notes"),
    createdById: uuid("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("bills_status_idx").on(table.status),
    index("bills_customer_id_idx").on(table.customerId),
    index("bills_due_at_idx").on(table.dueAt),
  ],
);

export const billPayments = pgTable(
  "bill_payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    billId: uuid("bill_id")
      .notNull()
      .references(() => bills.id, { onDelete: "cascade" }),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    paymentMethod: varchar("payment_method", { length: 40 })
      .notNull()
      .default("BANK_TRANSFER"),
    referenceNumber: varchar("reference_number", { length: 120 }),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    recordedById: uuid("recorded_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("bill_payments_bill_id_idx").on(table.billId),
    index("bill_payments_received_at_idx").on(table.receivedAt),
  ],
);

import {
  bigint,
  doublePrecision,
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

export const BILL_TYPES = ["RECEIVABLE", "PAYABLE"] as const;
export type BillType = (typeof BILL_TYPES)[number];
export const billTypeEnum = pgEnum("bill_type", BILL_TYPES);

export const MATERIAL_TRANSACTION_TYPES = ["BOUGHT", "SOLD"] as const;
export type MaterialTransactionType =
  (typeof MATERIAL_TRANSACTION_TYPES)[number];
export const materialTransactionTypeEnum = pgEnum(
  "material_transaction_type",
  MATERIAL_TRANSACTION_TYPES,
);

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
    billType: billTypeEnum("bill_type").notNull().default("RECEIVABLE"),
    billNumber: varchar("bill_number", { length: 64 }).notNull(),
    customerId: uuid("customer_id").references(() => customers.id, {
      onDelete: "set null",
    }),
    customerName: varchar("customer_name", { length: 160 }).notNull(),
    partyGstin: varchar("party_gstin", { length: 32 }),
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
    index("bills_bill_type_idx").on(table.billType),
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

export const materialTransactions = pgTable(
  "material_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    billId: uuid("bill_id").references(() => bills.id, {
      onDelete: "set null",
    }),
    transactionType: materialTransactionTypeEnum("transaction_type").notNull(),
    materialName: varchar("material_name", { length: 160 }).notNull(),
    skuOrHsn: varchar("sku_or_hsn", { length: 64 }),
    unit: varchar("unit", { length: 32 }).notNull().default("PCS"),
    quantity: doublePrecision("quantity").notNull(),
    unitPriceMinor: bigint("unit_price_minor", { mode: "number" }).notNull(),
    taxMinor: bigint("tax_minor", { mode: "number" }).notNull().default(0),
    totalMinor: bigint("total_minor", { mode: "number" }).notNull(),
    partyName: varchar("party_name", { length: 160 }).notNull(),
    source: varchar("source", { length: 40 }).notNull().default("MANUAL"),
    transactedAt: timestamp("transacted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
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
    index("material_transactions_type_idx").on(table.transactionType),
    index("material_transactions_bill_id_idx").on(table.billId),
    index("material_transactions_transacted_at_idx").on(table.transactedAt),
  ],
);

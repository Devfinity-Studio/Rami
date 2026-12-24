import {
  bigint,
  boolean,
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
import { crmDeals } from "./crm";

export const LOAN_TYPES = ["LOAN", "ADVANCE"] as const;
export type LoanType = (typeof LOAN_TYPES)[number];
export const loanTypeEnum = pgEnum("loan_type", LOAN_TYPES);

export const LOAN_STATUSES = [
  "ACTIVE",
  "PAUSED",
  "PAID_OFF",
  "CANCELLED",
] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];
export const loanStatusEnum = pgEnum("loan_status", LOAN_STATUSES);

export const LOAN_LEDGER_ENTRY_TYPES = [
  "DISBURSEMENT",
  "PAYROLL_EMI",
  "MANUAL_REPAYMENT",
  "ADJUSTMENT",
] as const;
export type LoanLedgerEntryType = (typeof LOAN_LEDGER_ENTRY_TYPES)[number];
export const loanLedgerEntryTypeEnum = pgEnum(
  "loan_ledger_entry_type",
  LOAN_LEDGER_ENTRY_TYPES,
);

export const SHARE_RULE_TYPES = ["DEAL_COMMISSION", "PROFIT_POOL"] as const;
export type ShareRuleType = (typeof SHARE_RULE_TYPES)[number];
export const shareRuleTypeEnum = pgEnum("share_rule_type", SHARE_RULE_TYPES);

export const SHARE_LEDGER_STATUSES = [
  "ACCRUED",
  "APPROVED",
  "PAID",
  "VOID",
] as const;
export type ShareLedgerStatus = (typeof SHARE_LEDGER_STATUSES)[number];
export const shareLedgerStatusEnum = pgEnum(
  "share_ledger_status",
  SHARE_LEDGER_STATUSES,
);

export const employeeLoans = pgTable(
  "employee_loans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    issuedById: uuid("issued_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    loanType: loanTypeEnum("loan_type").notNull().default("LOAN"),
    principalMinor: bigint("principal_minor", { mode: "number" }).notNull(),
    scheduledEmiMinor: bigint("scheduled_emi_minor", {
      mode: "number",
    }).notNull(),
    remainingBalanceMinor: bigint("remaining_balance_minor", {
      mode: "number",
    }).notNull(),
    startPeriod: varchar("start_period", { length: 7 }).notNull(),
    status: loanStatusEnum("status").notNull().default("ACTIVE"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("employee_loans_employee_id_idx").on(table.employeeId),
    index("employee_loans_status_idx").on(table.status),
  ],
);

export const loanLedgerEntries = pgTable(
  "loan_ledger_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    loanId: uuid("loan_id")
      .notNull()
      .references(() => employeeLoans.id, { onDelete: "cascade" }),
    payrollRunId: uuid("payroll_run_id"),
    actorId: uuid("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    entryType: loanLedgerEntryTypeEnum("entry_type").notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    balanceAfterMinor: bigint("balance_after_minor", {
      mode: "number",
    }).notNull(),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("loan_ledger_entries_loan_id_idx").on(table.loanId),
    uniqueIndex("loan_ledger_loan_payroll_run_idx").on(
      table.loanId,
      table.payrollRunId,
    ),
  ],
);

export const shareRules = pgTable(
  "share_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    employeeId: uuid("employee_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    name: varchar("name", { length: 120 }).notNull(),
    ruleType: shareRuleTypeEnum("rule_type")
      .notNull()
      .default("DEAL_COMMISSION"),
    rateBps: integer("rate_bps").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    effectiveFrom: timestamp("effective_from", { withTimezone: true })
      .notNull()
      .defaultNow(),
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
    index("share_rules_employee_id_idx").on(table.employeeId),
    index("share_rules_active_idx").on(table.isActive),
  ],
);

export const shareLedger = pgTable(
  "share_ledger",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    dealId: uuid("deal_id").references(() => crmDeals.id, {
      onDelete: "set null",
    }),
    ruleId: uuid("rule_id").references(() => shareRules.id, {
      onDelete: "set null",
    }),
    payrollRunId: uuid("payroll_run_id"),
    basisAmountMinor: bigint("basis_amount_minor", {
      mode: "number",
    }).notNull(),
    rateBps: integer("rate_bps").notNull(),
    shareAmountMinor: bigint("share_amount_minor", {
      mode: "number",
    }).notNull(),
    status: shareLedgerStatusEnum("status").notNull().default("ACCRUED"),
    description: text("description").notNull(),
    approvedById: uuid("approved_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("share_ledger_employee_id_idx").on(table.employeeId),
    index("share_ledger_status_idx").on(table.status),
    uniqueIndex("share_ledger_deal_employee_idx").on(
      table.dealId,
      table.employeeId,
    ),
  ],
);

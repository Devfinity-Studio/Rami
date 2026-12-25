import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";

export const LOAN_DEDUCTION_MODES = [
  "SCHEDULED_EMI",
  "FIXED_AMOUNT",
  "PERCENT_OF_NET",
] as const;
export type LoanDeductionMode = (typeof LOAN_DEDUCTION_MODES)[number];
export const loanDeductionModeEnum = pgEnum(
  "loan_deduction_mode",
  LOAN_DEDUCTION_MODES,
);

export const PAY_TYPES = ["MONTHLY", "DAILY"] as const;
export type PayType = (typeof PAY_TYPES)[number];
export const payTypeEnum = pgEnum("pay_type", PAY_TYPES);

export const PAYROLL_RUN_STATUSES = ["DRAFT", "FINALIZED"] as const;
export type PayrollRunStatus = (typeof PAYROLL_RUN_STATUSES)[number];
export const payrollRunStatusEnum = pgEnum(
  "payroll_run_status",
  PAYROLL_RUN_STATUSES,
);

export const salaryStructures = pgTable(
  "salary_structures",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    employeeId: uuid("employee_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    payType: payTypeEnum("pay_type").notNull().default("MONTHLY"),
    baseAmountMinor: bigint("base_amount_minor", { mode: "number" }).notNull(),
    standardDeductionMinor: bigint("standard_deduction_minor", {
      mode: "number",
    })
      .notNull()
      .default(0),
    pfEnabled: boolean("pf_enabled").notNull().default(false),
    pfAmountMinor: bigint("pf_amount_minor", { mode: "number" })
      .notNull()
      .default(0),
    esiEnabled: boolean("esi_enabled").notNull().default(false),
    esiAmountMinor: bigint("esi_amount_minor", { mode: "number" })
      .notNull()
      .default(0),
    updatedById: uuid("updated_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("salary_structures_employee_id_idx").on(table.employeeId)],
);

export const payrollRuns = pgTable(
  "payroll_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    period: varchar("period", { length: 7 }).notNull().unique(),
    status: payrollRunStatusEnum("status").notNull().default("DRAFT"),
    employeeCount: integer("employee_count").notNull().default(0),
    totalGrossMinor: bigint("total_gross_minor", { mode: "number" })
      .notNull()
      .default(0),
    totalNetMinor: bigint("total_net_minor", { mode: "number" })
      .notNull()
      .default(0),
    createdById: uuid("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    finalizedById: uuid("finalized_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    finalizedAt: timestamp("finalized_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("payroll_runs_status_idx").on(table.status)],
);

export interface PayslipSnapshotBreakdown {
  basePayMinor: number;
  sharesMinor: number;
  standardDeductionMinor: number;
  pfDeductionMinor?: number;
  esiDeductionMinor?: number;
  loanDeductions: Array<{
    loanId: string;
    deductedMinor: number;
  }>;
  shareEntryIds: string[];
}

export const payslips = pgTable(
  "payslips",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    payrollRunId: uuid("payroll_run_id")
      .notNull()
      .references(() => payrollRuns.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    employeeNameSnapshot: varchar("employee_name_snapshot", {
      length: 120,
    }).notNull(),
    employeeCodeSnapshot: varchar("employee_code_snapshot", { length: 32 }),
    period: varchar("period", { length: 7 }).notNull(),
    payType: payTypeEnum("pay_type").notNull(),
    workedDays: integer("worked_days").notNull().default(0),
    absentDays: integer("absent_days").notNull().default(0),
    baseSalaryMinor: bigint("base_salary_minor", { mode: "number" }).notNull(),
    sharesMinor: bigint("shares_minor", { mode: "number" })
      .notNull()
      .default(0),
    grossPayMinor: bigint("gross_pay_minor", { mode: "number" }).notNull(),
    standardDeductionMinor: bigint("standard_deduction_minor", {
      mode: "number",
    })
      .notNull()
      .default(0),
    loanDeductionMinor: bigint("loan_deduction_minor", { mode: "number" })
      .notNull()
      .default(0),
    netPayMinor: bigint("net_pay_minor", { mode: "number" }).notNull(),
    breakdown: jsonb("breakdown")
      .$type<PayslipSnapshotBreakdown>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("payslips_run_employee_idx").on(
      table.payrollRunId,
      table.employeeId,
    ),
    index("payslips_employee_id_idx").on(table.employeeId),
    index("payslips_period_idx").on(table.period),
  ],
);

export const systemSettings = pgTable("system_settings", {
  id: uuid("id").defaultRandom().primaryKey(),
  companyName: varchar("company_name", { length: 120 })
    .notNull()
    .default("Rami Operations"),
  currencyCode: varchar("currency_code", { length: 8 })
    .notNull()
    .default("INR"),
  currencySymbol: varchar("currency_symbol", { length: 8 })
    .notNull()
    .default("₹"),
  defaultPayType: payTypeEnum("default_pay_type").notNull().default("MONTHLY"),
  defaultStandardDeductionMinor: bigint("default_standard_deduction_minor", {
    mode: "number",
  })
    .notNull()
    .default(0),
  autoDeductLoansInPayroll: boolean("auto_deduct_loans_in_payroll")
    .notNull()
    .default(true),
  loanDeductionMode: loanDeductionModeEnum("loan_deduction_mode")
    .notNull()
    .default("SCHEDULED_EMI"),
  defaultLoanDeductionFixedMinor: bigint(
    "default_loan_deduction_fixed_minor",
    { mode: "number" },
  )
    .notNull()
    .default(0),
  defaultLoanDeductionPercentBps: integer("default_loan_deduction_percent_bps")
    .notNull()
    .default(1000),
  maxLoanDeductionPercentBps: integer("max_loan_deduction_percent_bps")
    .notNull()
    .default(5000),
  defaultGraceMinutes: integer("default_grace_minutes").notNull().default(15),
  defaultGeofenceRadiusMeters: integer("default_geofence_radius_meters")
    .notNull()
    .default(250),
  defaultBillOverdueDays: integer("default_bill_overdue_days")
    .notNull()
    .default(30),
  salaryPayoutDay: integer("salary_payout_day").notNull().default(1),
  pfEsiDueDay: integer("pf_esi_due_day").notNull().default(15),
  updatedById: uuid("updated_by_id").references(() => users.id, {
    onDelete: "set null",
  }),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

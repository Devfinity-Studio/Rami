import {
  bigint,
  boolean,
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

export const CRM_INTERACTION_TYPES = [
  "CALL",
  "NOTE",
  "EMAIL",
  "MEETING",
  "VISIT",
] as const;

export type CrmInteractionType = (typeof CRM_INTERACTION_TYPES)[number];

export const crmInteractionTypeEnum = pgEnum(
  "crm_interaction_type",
  CRM_INTERACTION_TYPES,
);

export const CRM_DEAL_STATUSES = ["OPEN", "WON", "LOST"] as const;

export type CrmDealStatus = (typeof CRM_DEAL_STATUSES)[number];

export const crmDealStatusEnum = pgEnum("crm_deal_status", CRM_DEAL_STATUSES);

export const crmPipelineStages = pgTable(
  "crm_pipeline_stages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: varchar("code", { length: 40 }).notNull().unique(),
    name: varchar("name", { length: 80 }).notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    isWonStage: boolean("is_won_stage").notNull().default(false),
    isLostStage: boolean("is_lost_stage").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("crm_pipeline_stages_sort_order_idx").on(table.sortOrder)],
);

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    firstName: varchar("first_name", { length: 80 }),
    lastName: varchar("last_name", { length: 80 }),
    fullName: varchar("full_name", { length: 160 }).notNull(),
    companyName: varchar("company_name", { length: 160 }),
    companyEmail: varchar("company_email", { length: 255 }),
    companyAddress: text("company_address"),
    pincode: varchar("pincode", { length: 12 }),
    gstNumber: varchar("gst_number", { length: 20 }),
    panNumber: varchar("pan_number", { length: 16 }),
    email: varchar("email", { length: 255 }),
    phone: varchar("phone", { length: 40 }),
    address: text("address"),
    notes: text("notes"),
    assignedToId: uuid("assigned_to_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdById: uuid("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    convertedFromLeadId: uuid("converted_from_lead_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("customers_assigned_to_id_idx").on(table.assignedToId),
    index("customers_created_by_id_idx").on(table.createdById),
  ],
);

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    fullName: varchar("full_name", { length: 160 }).notNull(),
    companyName: varchar("company_name", { length: 160 }),
    email: varchar("email", { length: 255 }),
    phone: varchar("phone", { length: 40 }),
    source: varchar("source", { length: 80 }),
    notes: text("notes"),
    stageId: uuid("stage_id")
      .notNull()
      .references(() => crmPipelineStages.id, { onDelete: "restrict" }),
    estimatedValueMinor: bigint("estimated_value_minor", { mode: "number" })
      .notNull()
      .default(0),
    assignedToId: uuid("assigned_to_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdById: uuid("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    nextFollowUpAt: timestamp("next_follow_up_at", { withTimezone: true }),
    convertedCustomerId: uuid("converted_customer_id").references(
      () => customers.id,
      { onDelete: "set null" },
    ),
    convertedAt: timestamp("converted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("leads_stage_id_idx").on(table.stageId),
    index("leads_assigned_to_id_idx").on(table.assignedToId),
    index("leads_converted_customer_id_idx").on(table.convertedCustomerId),
  ],
);

export const crmDeals = pgTable(
  "crm_deals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    leadId: uuid("lead_id").references(() => leads.id, {
      onDelete: "set null",
    }),
    title: varchar("title", { length: 180 }).notNull(),
    dealValueMinor: bigint("deal_value_minor", { mode: "number" })
      .notNull()
      .default(0),
    status: crmDealStatusEnum("status").notNull().default("OPEN"),
    attributedEmployeeId: uuid("attributed_employee_id").references(
      () => users.id,
      { onDelete: "set null" },
    ),
    createdById: uuid("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    wonAt: timestamp("won_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("crm_deals_customer_id_idx").on(table.customerId),
    index("crm_deals_status_idx").on(table.status),
    index("crm_deals_attributed_employee_id_idx").on(
      table.attributedEmployeeId,
    ),
  ],
);

export const crmInteractions = pgTable(
  "crm_interactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").references(() => customers.id, {
      onDelete: "cascade",
    }),
    createdById: uuid("created_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    type: crmInteractionTypeEnum("type").notNull().default("NOTE"),
    summary: text("summary").notNull(),
    nextFollowUpAt: timestamp("next_follow_up_at", { withTimezone: true }),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    accuracyMeters: doublePrecision("accuracy_meters"),
    visitedAt: timestamp("visited_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("crm_interactions_lead_id_idx").on(table.leadId),
    index("crm_interactions_customer_id_idx").on(table.customerId),
    index("crm_interactions_created_at_idx").on(table.createdAt),
  ],
);

export const customerDocuments = pgTable(
  "customer_documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    uploadedById: uuid("uploaded_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    category: varchar("category", { length: 80 })
      .notNull()
      .default("CONTRACT"),
    storageKey: text("storage_key").notNull(),
    mimeType: varchar("mime_type", { length: 120 })
      .notNull()
      .default("application/pdf"),
    fileSizeBytes: integer("file_size_bytes").notNull().default(0),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("customer_documents_customer_id_idx").on(table.customerId),
  ],
);

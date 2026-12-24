import {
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

export const DOCUMENT_CATEGORIES = [
  "NATIONAL_ID",
  "PASSPORT",
  "DRIVERS_LICENSE",
  "EMPLOYMENT_CONTRACT",
  "MEDICAL_INSURANCE",
  "AADHAR_CARD",
  "PAN_CARD",
  "TENTH_MARKSHEET",
  "TWELFTH_MARKSHEET",
  "HEALTH_REPORT",
  "OTHER",
] as const;

export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export const documentCategoryEnum = pgEnum(
  "document_category",
  DOCUMENT_CATEGORIES,
);

export const employeeDocuments = pgTable(
  "employee_documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    uploadedById: uuid("uploaded_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    category: documentCategoryEnum("category").notNull(),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    storageKey: text("storage_key").notNull().unique(),
    mimeType: varchar("mime_type", { length: 120 }).notNull(),
    fileSizeBytes: integer("file_size_bytes").notNull(),
    version: integer("version").notNull().default(1),
    isLatest: boolean("is_latest").notNull().default(true),
    replacedById: uuid("replaced_by_id"),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("employee_documents_employee_id_idx").on(table.employeeId),
    index("employee_documents_category_idx").on(table.category),
    index("employee_documents_expires_at_idx").on(table.expiresAt),
    index("employee_documents_is_latest_idx").on(table.isLatest),
  ],
);

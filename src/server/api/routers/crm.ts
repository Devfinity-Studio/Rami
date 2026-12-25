import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, ilike, inArray, isNull, or } from "drizzle-orm";
import { z } from "zod";
import type { RbacScope } from "@/server/auth/rbac";
import { loadOrDefaultSystemSettings } from "@/server/api/routers/settings";
import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import { db } from "@/server/db";
import {
  CRM_INTERACTION_TYPES,
  billPayments,
  bills,
  crmDeals,
  crmInteractions,
  crmPipelineStages,
  customerDocuments,
  customers,
  leads,
  users,
} from "@/server/db/schema";
import { computeBillOverdueState } from "@/server/lib/bills-calc";
import { recordAuditEvent } from "@/server/services/audit";
import { accrueShareForWonDeal } from "@/server/api/routers/shares";

export interface CrmScopedRecord {
  assignedToId?: string | null;
  createdById?: string | null;
  attributedEmployeeId?: string | null;
}

export function canAccessCrmRecord(
  scope: RbacScope,
  actorId: string,
  record: CrmScopedRecord,
): boolean {
  if (scope === "all") return true;
  return (
    record.assignedToId === actorId ||
    record.createdById === actorId ||
    record.attributedEmployeeId === actorId
  );
}

export function assertCrmRecordScope(
  scope: RbacScope,
  actorId: string,
  record: CrmScopedRecord,
): void {
  if (!canAccessCrmRecord(scope, actorId, record)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You do not have permission to access this CRM record.",
    });
  }
}

const gpsFieldsSchema = z
  .object({
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    accuracyMeters: z.number().nonnegative().optional(),
  })
  .superRefine((val, ctx) => {
    const hasLat = val.latitude !== undefined;
    const hasLng = val.longitude !== undefined;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Both latitude and longitude must be provided together.",
      });
    }
  });

export const crmRouter = createTRPCRouter({
  listStages: permissionProcedure("crm", "view").query(async () => {
    return db
      .select()
      .from(crmPipelineStages)
      .orderBy(asc(crmPipelineStages.sortOrder), asc(crmPipelineStages.name));
  }),

  upsertStage: permissionProcedure("crm", "edit")
    .input(
      z.object({
        id: z.string().uuid().optional(),
        code: z
          .string()
          .trim()
          .min(2)
          .max(40)
          .regex(/^[A-Z0-9_]+$/, "Stage code must be uppercase alphanumeric/underscores"),
        name: z.string().trim().min(1).max(80),
        sortOrder: z.number().int().min(0).max(1000).default(0),
        isWonStage: z.boolean().default(false),
        isLostStage: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.scope !== "all") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only administrators with all-scope CRM access can configure pipeline stages.",
        });
      }

      if (input.isWonStage && input.isLostStage) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "A stage cannot be both a Won stage and a Lost stage.",
        });
      }

      let stage;
      if (input.id) {
        const [updated] = await db
          .update(crmPipelineStages)
          .set({
            code: input.code,
            name: input.name,
            sortOrder: input.sortOrder,
            isWonStage: input.isWonStage,
            isLostStage: input.isLostStage,
            updatedAt: new Date(),
          })
          .where(eq(crmPipelineStages.id, input.id))
          .returning();
        stage = updated;
      } else {
        const [inserted] = await db
          .insert(crmPipelineStages)
          .values({
            code: input.code,
            name: input.name,
            sortOrder: input.sortOrder,
            isWonStage: input.isWonStage,
            isLostStage: input.isLostStage,
          })
          .returning();
        stage = inserted;
      }

      if (!stage) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Pipeline stage not found.",
        });
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "CRM_STAGE_UPSERTED",
        targetType: "crm_pipeline_stage",
        targetId: stage.id,
        summary: `Upserted CRM pipeline stage ${stage.code} (${stage.name})`,
        metadata: {
          code: stage.code,
          sortOrder: stage.sortOrder,
          isWonStage: stage.isWonStage,
          isLostStage: stage.isLostStage,
        },
      });

      return stage;
    }),

  listLeads: permissionProcedure("crm", "view")
    .input(
      z
        .object({
          stageId: z.string().uuid().optional(),
          search: z.string().trim().optional(),
          includeConverted: z.boolean().default(false),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const filters = [];

      if (ctx.scope === "own") {
        filters.push(
          or(
            eq(leads.assignedToId, ctx.user.id),
            eq(leads.createdById, ctx.user.id),
          ),
        );
      }

      if (input?.stageId) {
        filters.push(eq(leads.stageId, input.stageId));
      }

      if (!input?.includeConverted) {
        filters.push(isNull(leads.convertedCustomerId));
      }

      if (input?.search) {
        const q = `%${input.search}%`;
        filters.push(
          or(
            ilike(leads.fullName, q),
            ilike(leads.companyName, q),
            ilike(leads.email, q),
            ilike(leads.phone, q),
          ),
        );
      }

      const rows = await db
        .select({
          id: leads.id,
          fullName: leads.fullName,
          companyName: leads.companyName,
          email: leads.email,
          phone: leads.phone,
          source: leads.source,
          notes: leads.notes,
          stageId: leads.stageId,
          stageCode: crmPipelineStages.code,
          stageName: crmPipelineStages.name,
          isWonStage: crmPipelineStages.isWonStage,
          isLostStage: crmPipelineStages.isLostStage,
          estimatedValueMinor: leads.estimatedValueMinor,
          assignedToId: leads.assignedToId,
          assignedToName: users.fullName,
          createdById: leads.createdById,
          nextFollowUpAt: leads.nextFollowUpAt,
          convertedCustomerId: leads.convertedCustomerId,
          convertedAt: leads.convertedAt,
          createdAt: leads.createdAt,
          updatedAt: leads.updatedAt,
        })
        .from(leads)
        .innerJoin(crmPipelineStages, eq(leads.stageId, crmPipelineStages.id))
        .leftJoin(users, eq(leads.assignedToId, users.id))
        .where(filters.length > 0 ? and(...filters) : undefined)
        .orderBy(desc(leads.updatedAt));

      return rows;
    }),

  createLead: permissionProcedure("crm", "create")
    .input(
      z.object({
        fullName: z.string().trim().min(1).max(160),
        companyName: z.string().trim().max(160).optional(),
        email: z.string().trim().email().optional().or(z.literal("")),
        phone: z.string().trim().max(40).optional(),
        source: z.string().trim().max(80).optional(),
        notes: z.string().trim().max(2000).optional(),
        stageId: z.string().uuid(),
        estimatedValueMinor: z.number().int().nonnegative().default(0),
        assignedToId: z.string().uuid().optional(),
        nextFollowUpAt: z.coerce.date().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const assignedToId =
        ctx.scope === "all" ? (input.assignedToId ?? ctx.user.id) : ctx.user.id;

      const [created] = await db
        .insert(leads)
        .values({
          fullName: input.fullName,
          companyName: input.companyName || null,
          email: input.email || null,
          phone: input.phone || null,
          source: input.source || null,
          notes: input.notes || null,
          stageId: input.stageId,
          estimatedValueMinor: input.estimatedValueMinor,
          assignedToId,
          createdById: ctx.user.id,
          nextFollowUpAt: input.nextFollowUpAt ?? null,
        })
        .returning();

      if (!created) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to create lead.",
        });
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "CRM_LEAD_CREATED",
        targetType: "lead",
        targetId: created.id,
        summary: `Created lead ${created.fullName}`,
        metadata: {
          stageId: created.stageId,
          estimatedValueMinor: created.estimatedValueMinor,
          assignedToId: created.assignedToId,
        },
      });

      return created;
    }),

  updateLeadStage: permissionProcedure("crm", "edit")
    .input(
      z.object({
        leadId: z.string().uuid(),
        stageId: z.string().uuid(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [existing] = await db
        .select()
        .from(leads)
        .where(eq(leads.id, input.leadId))
        .limit(1);

      if (!existing) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Lead not found.",
        });
      }

      assertCrmRecordScope(ctx.scope, ctx.user.id, existing);

      const [updated] = await db
        .update(leads)
        .set({
          stageId: input.stageId,
          updatedAt: new Date(),
        })
        .where(eq(leads.id, input.leadId))
        .returning();

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "CRM_LEAD_STAGE_UPDATED",
        targetType: "lead",
        targetId: existing.id,
        summary: `Updated stage for lead ${existing.fullName}`,
        metadata: {
          fromStageId: existing.stageId,
          toStageId: input.stageId,
        },
      });

      return updated;
    }),

  convertLeadToCustomer: permissionProcedure("crm", "edit")
    .input(
      z.object({
        leadId: z.string().uuid(),
        address: z.string().trim().max(500).optional(),
        createInitialDeal: z.boolean().default(true),
        dealTitle: z.string().trim().max(180).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const result = await db.transaction(async (tx) => {
        const [existingLead] = await tx
          .select()
          .from(leads)
          .where(eq(leads.id, input.leadId))
          .limit(1);

        if (!existingLead) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Lead not found.",
          });
        }

        assertCrmRecordScope(ctx.scope, ctx.user.id, existingLead);

        if (existingLead.convertedCustomerId) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "This lead has already been converted to a customer.",
          });
        }

        const now = new Date();
        const [customer] = await tx
          .insert(customers)
          .values({
            fullName: existingLead.fullName,
            companyName: existingLead.companyName,
            email: existingLead.email,
            phone: existingLead.phone,
            address: input.address || null,
            notes: existingLead.notes,
            assignedToId: existingLead.assignedToId,
            createdById: ctx.user.id,
            convertedFromLeadId: existingLead.id,
          })
          .returning();

        if (!customer) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to create customer from lead.",
          });
        }

        const [wonStage] = await tx
          .select()
          .from(crmPipelineStages)
          .where(eq(crmPipelineStages.isWonStage, true))
          .limit(1);

        await tx
          .update(leads)
          .set({
            convertedCustomerId: customer.id,
            convertedAt: now,
            stageId: wonStage ? wonStage.id : existingLead.stageId,
            updatedAt: now,
          })
          .where(eq(leads.id, existingLead.id));

        await tx
          .update(crmInteractions)
          .set({
            customerId: customer.id,
          })
          .where(
            and(
              eq(crmInteractions.leadId, existingLead.id),
              isNull(crmInteractions.customerId),
            ),
          );

        let initialDeal = null;
        if (input.createInitialDeal || existingLead.estimatedValueMinor > 0) {
          const [deal] = await tx
            .insert(crmDeals)
            .values({
              customerId: customer.id,
              leadId: existingLead.id,
              title:
                input.dealTitle?.trim() ||
                `${existingLead.companyName || existingLead.fullName} Deal`,
              dealValueMinor: existingLead.estimatedValueMinor,
              status: "OPEN",
              attributedEmployeeId: existingLead.assignedToId ?? ctx.user.id,
              createdById: ctx.user.id,
            })
            .returning();
          initialDeal = deal ?? null;
        }

        return { customer, initialDeal, lead: existingLead };
      });

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "CRM_LEAD_CONVERTED",
        targetType: "customer",
        targetId: result.customer.id,
        summary: `Converted lead ${result.lead.fullName} to customer`,
        metadata: {
          leadId: result.lead.id,
          customerId: result.customer.id,
          initialDealId: result.initialDeal?.id ?? null,
        },
      });

      return result;
    }),

  listCustomers: permissionProcedure("crm", "view")
    .input(
      z
        .object({
          search: z.string().trim().optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const filters = [];

      if (ctx.scope === "own") {
        filters.push(
          or(
            eq(customers.assignedToId, ctx.user.id),
            eq(customers.createdById, ctx.user.id),
          ),
        );
      }

      if (input?.search) {
        const q = `%${input.search}%`;
        filters.push(
          or(
            ilike(customers.fullName, q),
            ilike(customers.companyName, q),
            ilike(customers.email, q),
            ilike(customers.phone, q),
          ),
        );
      }

      return db
        .select({
          id: customers.id,
          firstName: customers.firstName,
          lastName: customers.lastName,
          fullName: customers.fullName,
          companyName: customers.companyName,
          companyEmail: customers.companyEmail,
          companyAddress: customers.companyAddress,
          pincode: customers.pincode,
          gstNumber: customers.gstNumber,
          panNumber: customers.panNumber,
          email: customers.email,
          phone: customers.phone,
          address: customers.address,
          notes: customers.notes,
          assignedToId: customers.assignedToId,
          assignedToName: users.fullName,
          createdById: customers.createdById,
          convertedFromLeadId: customers.convertedFromLeadId,
          createdAt: customers.createdAt,
          updatedAt: customers.updatedAt,
        })
        .from(customers)
        .leftJoin(users, eq(customers.assignedToId, users.id))
        .where(filters.length > 0 ? and(...filters) : undefined)
        .orderBy(desc(customers.updatedAt));
    }),

  createCustomer: permissionProcedure("crm", "create")
    .input(
      z.object({
        firstName: z.string().trim().min(1, "First name is required").max(80),
        lastName: z.string().trim().max(80).optional().or(z.literal("")),
        email: z
          .string()
          .trim()
          .email("Invalid email address")
          .optional()
          .or(z.literal("")),
        phone: z
          .string()
          .trim()
          .regex(/^[+\d\s()-]{7,20}$/, "Invalid phone number")
          .optional()
          .or(z.literal("")),
        address: z.string().trim().max(500).optional().or(z.literal("")),
        companyName: z.string().trim().max(160).optional().or(z.literal("")),
        companyEmail: z
          .string()
          .trim()
          .email("Invalid company email address")
          .optional()
          .or(z.literal("")),
        companyAddress: z
          .string()
          .trim()
          .max(500)
          .optional()
          .or(z.literal("")),
        pincode: z
          .string()
          .trim()
          .regex(/^\d{6}$/, "Pincode must be 6 digits")
          .optional()
          .or(z.literal("")),
        gstNumber: z
          .string()
          .trim()
          .transform((v) => v.toUpperCase())
          .refine(
            (v) =>
              v === "" ||
              /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(
                v,
              ),
            "GSTIN must be 15 characters (e.g. 22AAAAA0000A1Z5)",
          )
          .optional()
          .or(z.literal("")),
        panNumber: z
          .string()
          .trim()
          .transform((v) => v.toUpperCase())
          .refine(
            (v) => v === "" || /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(v),
            "PAN must be 10 characters (e.g. ABCDE1234F)",
          )
          .optional()
          .or(z.literal("")),
        notes: z.string().trim().max(2000).optional().or(z.literal("")),
        assignedToId: z.string().uuid().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const fullName = [input.firstName, input.lastName]
        .map((s) => s?.trim())
        .filter(Boolean)
        .join(" ");

      const assignedToId =
        ctx.scope === "all" ? (input.assignedToId ?? ctx.user.id) : ctx.user.id;

      const [created] = await db
        .insert(customers)
        .values({
          firstName: input.firstName,
          lastName: input.lastName || null,
          fullName,
          email: input.email || null,
          phone: input.phone || null,
          address: input.address || null,
          companyName: input.companyName || null,
          companyEmail: input.companyEmail || null,
          companyAddress: input.companyAddress || null,
          pincode: input.pincode || null,
          gstNumber: input.gstNumber || null,
          panNumber: input.panNumber || null,
          notes: input.notes || null,
          assignedToId,
          createdById: ctx.user.id,
        })
        .returning();

      if (!created) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to create customer.",
        });
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "CRM_CUSTOMER_CREATED",
        targetType: "customer",
        targetId: created.id,
        summary: `Created customer ${created.fullName}`,
        metadata: {
          companyName: created.companyName,
          gstNumber: created.gstNumber,
          panNumber: created.panNumber,
        },
      });

      return created;
    }),

  getCustomerDetail: permissionProcedure("crm", "view")
    .input(z.object({ customerId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const [customer] = await db
        .select()
        .from(customers)
        .where(eq(customers.id, input.customerId))
        .limit(1);

      if (!customer) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Customer not found.",
        });
      }

      assertCrmRecordScope(ctx.scope, ctx.user.id, customer);

      const [interactions, deals, documents, rawBills, settings] =
        await Promise.all([
          db
            .select()
            .from(crmInteractions)
            .where(eq(crmInteractions.customerId, customer.id))
            .orderBy(desc(crmInteractions.createdAt)),
          db
            .select()
            .from(crmDeals)
            .where(eq(crmDeals.customerId, customer.id))
            .orderBy(desc(crmDeals.createdAt)),
          db
            .select()
            .from(customerDocuments)
            .where(eq(customerDocuments.customerId, customer.id))
            .orderBy(desc(customerDocuments.createdAt)),
          db
            .select()
            .from(bills)
            .where(
              customer.companyName
                ? or(
                    eq(bills.customerId, customer.id),
                    ilike(bills.customerName, customer.companyName),
                  )
                : eq(bills.customerId, customer.id),
            )
            .orderBy(desc(bills.issuedAt)),
          loadOrDefaultSystemSettings(),
        ]);

      const now = new Date();
      const evaluatedBills = rawBills.map((b) => ({
        ...b,
        ...computeBillOverdueState({
          amountMinor: b.amountMinor,
          paidAmountMinor: b.paidAmountMinor,
          issuedAt: b.issuedAt,
          dueAt: b.dueAt,
          overdueLimitDays: b.overdueLimitDays,
          defaultLimitDays: settings.defaultBillOverdueDays,
          status: b.status,
          now,
        }),
      }));

      const billIds = evaluatedBills.map((b) => b.id);
      const payments =
        billIds.length > 0
          ? await db
              .select({
                id: billPayments.id,
                billId: billPayments.billId,
                amountMinor: billPayments.amountMinor,
                paymentMethod: billPayments.paymentMethod,
                referenceNumber: billPayments.referenceNumber,
                receivedAt: billPayments.receivedAt,
                notes: billPayments.notes,
              })
              .from(billPayments)
              .where(inArray(billPayments.billId, billIds))
              .orderBy(desc(billPayments.receivedAt))
          : [];

      let totalBilledMinor = 0;
      let totalPaidMinor = 0;
      let totalDueMinor = 0;
      let overdueMinor = 0;
      let overdueCount = 0;

      for (const b of evaluatedBills) {
        if (b.computedStatus === "VOID") continue;
        totalBilledMinor += b.amountMinor;
        totalPaidMinor += b.paidAmountMinor;
        totalDueMinor += b.remainingMinor;
        if (b.isOverdue) {
          overdueMinor += b.remainingMinor;
          overdueCount += 1;
        }
      }

      return {
        customer,
        interactions,
        deals,
        documents,
        bills: evaluatedBills,
        payments,
        billingSummary: {
          totalBilledMinor,
          totalPaidMinor,
          totalDueMinor,
          overdueMinor,
          overdueCount,
        },
      };
    }),

  createDeal: permissionProcedure("crm", "create")
    .input(
      z.object({
        customerId: z.string().uuid(),
        title: z.string().trim().min(1).max(180),
        dealValueMinor: z.number().int().nonnegative(),
        attributedEmployeeId: z.string().uuid().optional(),
        notes: z.string().trim().max(2000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [customer] = await db
        .select()
        .from(customers)
        .where(eq(customers.id, input.customerId))
        .limit(1);

      if (!customer) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Customer not found.",
        });
      }

      assertCrmRecordScope(ctx.scope, ctx.user.id, customer);

      const attributedEmployeeId =
        ctx.scope === "all"
          ? (input.attributedEmployeeId ?? customer.assignedToId ?? ctx.user.id)
          : ctx.user.id;

      const [deal] = await db
        .insert(crmDeals)
        .values({
          customerId: customer.id,
          title: input.title,
          dealValueMinor: input.dealValueMinor,
          status: "OPEN",
          attributedEmployeeId,
          createdById: ctx.user.id,
          notes: input.notes || null,
        })
        .returning();

      if (!deal) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to create deal.",
        });
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "CRM_DEAL_CREATED",
        targetType: "crm_deal",
        targetId: deal.id,
        summary: `Created deal ${deal.title} for customer ${customer.fullName}`,
        metadata: {
          customerId: customer.id,
          dealValueMinor: deal.dealValueMinor,
          attributedEmployeeId: deal.attributedEmployeeId,
        },
      });

      return deal;
    }),

  markDealWon: permissionProcedure("crm", "edit")
    .input(
      z.object({
        dealId: z.string().uuid(),
        attributedEmployeeId: z.string().uuid().optional(),
        dealValueMinor: z.number().int().nonnegative().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [deal] = await db
        .select()
        .from(crmDeals)
        .where(eq(crmDeals.id, input.dealId))
        .limit(1);

      if (!deal) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Deal not found.",
        });
      }

      const [customer] = await db
        .select()
        .from(customers)
        .where(eq(customers.id, deal.customerId))
        .limit(1);

      assertCrmRecordScope(ctx.scope, ctx.user.id, {
        assignedToId: customer?.assignedToId ?? null,
        createdById: deal.createdById ?? customer?.createdById ?? null,
        attributedEmployeeId: deal.attributedEmployeeId,
      });

      const now = new Date();
      const attributedEmployeeId =
        ctx.scope === "all"
          ? (input.attributedEmployeeId ?? deal.attributedEmployeeId ?? ctx.user.id)
          : (deal.attributedEmployeeId ?? ctx.user.id);
      const dealValueMinor = input.dealValueMinor ?? deal.dealValueMinor;

      const [updated] = await db
        .update(crmDeals)
        .set({
          status: "WON",
          attributedEmployeeId,
          dealValueMinor,
          wonAt: now,
          updatedAt: now,
        })
        .where(eq(crmDeals.id, deal.id))
        .returning();

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "CRM_DEAL_WON",
        targetType: "crm_deal",
        targetId: deal.id,
        summary: `Marked deal ${deal.title} as WON`,
        metadata: {
          customerId: deal.customerId,
          attributedEmployeeId,
          dealValueMinor,
          wonAt: now.toISOString(),
        },
      });

      await accrueShareForWonDeal({
        dealId: deal.id,
        dealTitle: deal.title,
        dealValueMinor,
        attributedEmployeeId,
        actorId: ctx.user.id,
      });

      return updated;
    }),

  logInteraction: permissionProcedure("crm", "create")
    .input(
      z
        .object({
          leadId: z.string().uuid().optional(),
          customerId: z.string().uuid().optional(),
          type: z.enum(CRM_INTERACTION_TYPES).default("NOTE"),
          summary: z.string().trim().min(1).max(2000),
          nextFollowUpAt: z.coerce.date().optional(),
        })
        .and(gpsFieldsSchema)
        .superRefine((val, ctx) => {
          if (!val.leadId && !val.customerId) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: "Either leadId or customerId must be provided.",
            });
          }
        }),
    )
    .mutation(async ({ ctx, input }) => {
      let resolvedCustomerId = input.customerId ?? null;

      if (input.leadId) {
        const [lead] = await db
          .select()
          .from(leads)
          .where(eq(leads.id, input.leadId))
          .limit(1);

        if (!lead) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Lead not found.",
          });
        }

        assertCrmRecordScope(ctx.scope, ctx.user.id, lead);
        if (!resolvedCustomerId && lead.convertedCustomerId) {
          resolvedCustomerId = lead.convertedCustomerId;
        }
      }

      if (resolvedCustomerId) {
        const [customer] = await db
          .select()
          .from(customers)
          .where(eq(customers.id, resolvedCustomerId))
          .limit(1);

        if (!customer) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Customer not found.",
          });
        }

        assertCrmRecordScope(ctx.scope, ctx.user.id, customer);
      }

      const hasGps =
        input.latitude !== undefined && input.longitude !== undefined;
      const visitedAt =
        hasGps || input.type === "VISIT" ? new Date() : null;

      const [interaction] = await db
        .insert(crmInteractions)
        .values({
          leadId: input.leadId ?? null,
          customerId: resolvedCustomerId,
          createdById: ctx.user.id,
          type: input.type,
          summary: input.summary,
          nextFollowUpAt: input.nextFollowUpAt ?? null,
          latitude: input.latitude ?? null,
          longitude: input.longitude ?? null,
          accuracyMeters: input.accuracyMeters ?? null,
          visitedAt,
        })
        .returning();

      if (!interaction) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to log interaction.",
        });
      }

      if (input.leadId && input.nextFollowUpAt) {
        await db
          .update(leads)
          .set({
            nextFollowUpAt: input.nextFollowUpAt,
            updatedAt: new Date(),
          })
          .where(eq(leads.id, input.leadId));
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "CRM_INTERACTION_LOGGED",
        targetType: input.leadId ? "lead" : "customer",
        targetId: input.leadId ?? resolvedCustomerId ?? interaction.id,
        summary: `Logged ${input.type} interaction${hasGps ? " with GPS check-in" : ""}`,
        metadata: {
          interactionId: interaction.id,
          type: input.type,
          hasGps,
          latitude: input.latitude ?? null,
          longitude: input.longitude ?? null,
        },
      });

      return interaction;
    }),

  attachCustomerDocument: permissionProcedure("crm", "create")
    .input(
      z.object({
        customerId: z.string().uuid(),
        fileName: z.string().trim().min(1).max(255),
        category: z.string().trim().min(1).max(80).default("CONTRACT"),
        storageKey: z.string().trim().min(1),
        mimeType: z.string().trim().min(1).max(120).default("application/pdf"),
        fileSizeBytes: z.number().int().nonnegative().default(0),
        notes: z.string().trim().max(1000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [customer] = await db
        .select()
        .from(customers)
        .where(eq(customers.id, input.customerId))
        .limit(1);

      if (!customer) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Customer not found.",
        });
      }

      assertCrmRecordScope(ctx.scope, ctx.user.id, customer);

      const [doc] = await db
        .insert(customerDocuments)
        .values({
          customerId: customer.id,
          uploadedById: ctx.user.id,
          fileName: input.fileName,
          category: input.category,
          storageKey: input.storageKey,
          mimeType: input.mimeType,
          fileSizeBytes: input.fileSizeBytes,
          notes: input.notes || null,
        })
        .returning();

      if (!doc) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to attach customer document.",
        });
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "CRM_CUSTOMER_DOCUMENT_ATTACHED",
        targetType: "customer_document",
        targetId: doc.id,
        summary: `Attached document ${doc.fileName} to customer ${customer.fullName}`,
        metadata: {
          customerId: customer.id,
          category: doc.category,
          fileSizeBytes: doc.fileSizeBytes,
        },
      });

      return doc;
    }),
});

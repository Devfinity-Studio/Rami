import { TRPCError } from "@trpc/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { loadOrDefaultSystemSettings } from "@/server/api/routers/settings";
import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import { db, type Database } from "@/server/db";
import {
  BILL_PAYMENT_METHODS,
  BILL_STATUSES,
  BILL_TYPES,
  MATERIAL_TRANSACTION_TYPES,
  billPayments,
  bills,
  materialTransactions,
  users,
} from "@/server/db/schema";
import {
  computeBillOverdueState,
  computeMaterialTotalMinor,
  summarizeAccountingLedger,
} from "@/server/lib/bills-calc";
import { recordAuditEvent } from "@/server/services/audit";

export const liveBillMaterialSchema = z.object({
  materialName: z.string().trim().min(1).max(160),
  skuOrHsn: z.string().trim().max(64).optional().nullable(),
  unit: z.string().trim().min(1).max(32).default("PCS"),
  quantity: z.number().positive(),
  unitPriceMinor: z.number().int().nonnegative(),
  taxMinor: z.number().int().nonnegative().default(0),
});

export const liveBillSyncItemSchema = z.object({
  externalBillId: z.string().trim().min(1).max(120),
  billType: z.enum(BILL_TYPES).default("RECEIVABLE"),
  billNumber: z.string().trim().min(1).max(64),
  customerId: z.string().uuid().optional().nullable(),
  customerName: z.string().trim().min(1).max(160),
  partyGstin: z.string().trim().max(32).optional().nullable(),
  amountMinor: z.number().int().positive(),
  paidAmountMinor: z.number().int().nonnegative().optional(),
  issuedAt: z.coerce.date(),
  dueAt: z.coerce.date().optional(),
  overdueLimitDays: z.number().int().min(1).max(365).optional().nullable(),
  source: z.string().trim().min(1).max(40).default("LIVEKEEPING"),
  notes: z.string().trim().max(1000).optional(),
  materials: z.array(liveBillMaterialSchema).optional(),
});

export async function syncLiveBillsBatch(
  params: {
    items: Array<z.infer<typeof liveBillSyncItemSchema>>;
    actorId: string | null;
  },
  database: Database = db,
) {
  const settings = await loadOrDefaultSystemSettings(database);
  const now = new Date();
  const results = [];

  for (const item of params.items) {
    const limitDays = item.overdueLimitDays ?? settings.defaultBillOverdueDays;
    const dueAt =
      item.dueAt ??
      new Date(item.issuedAt.getTime() + limitDays * 86_400_000);
    const paidMinor = item.paidAmountMinor ?? 0;

    const evalState = computeBillOverdueState({
      amountMinor: item.amountMinor,
      paidAmountMinor: paidMinor,
      issuedAt: item.issuedAt,
      dueAt,
      overdueLimitDays: item.overdueLimitDays ?? null,
      defaultLimitDays: settings.defaultBillOverdueDays,
      now,
    });

    const [upserted] = await database
      .insert(bills)
      .values({
        externalBillId: item.externalBillId,
        billType: item.billType,
        billNumber: item.billNumber,
        customerId: item.customerId ?? null,
        customerName: item.customerName,
        partyGstin: item.partyGstin ?? null,
        amountMinor: item.amountMinor,
        paidAmountMinor: paidMinor,
        issuedAt: item.issuedAt,
        dueAt,
        overdueLimitDays: item.overdueLimitDays ?? null,
        status: evalState.computedStatus,
        source: item.source,
        lastSyncedAt: now,
        notes: item.notes || null,
        createdById: params.actorId,
      })
      .onConflictDoUpdate({
        target: bills.externalBillId,
        set: {
          billType: item.billType,
          billNumber: item.billNumber,
          customerName: item.customerName,
          partyGstin: item.partyGstin ?? null,
          amountMinor: item.amountMinor,
          dueAt,
          overdueLimitDays: item.overdueLimitDays ?? null,
          source: item.source,
          lastSyncedAt: now,
          updatedAt: now,
        },
      })
      .returning();

    if (upserted) {
      if (item.materials && item.materials.length > 0) {
        await database
          .delete(materialTransactions)
          .where(
            and(
              eq(materialTransactions.billId, upserted.id),
              eq(materialTransactions.source, item.source),
            ),
          );

        const txType = item.billType === "PAYABLE" ? "BOUGHT" : "SOLD";
        await database.insert(materialTransactions).values(
          item.materials.map((m) => ({
            billId: upserted.id,
            transactionType: txType as "BOUGHT" | "SOLD",
            materialName: m.materialName,
            skuOrHsn: m.skuOrHsn ?? null,
            unit: m.unit,
            quantity: m.quantity,
            unitPriceMinor: m.unitPriceMinor,
            taxMinor: m.taxMinor,
            totalMinor: computeMaterialTotalMinor({
              quantity: m.quantity,
              unitPriceMinor: m.unitPriceMinor,
              taxMinor: m.taxMinor,
            }),
            partyName: item.customerName,
            source: item.source,
            transactedAt: item.issuedAt,
            notes: `Synced from ${item.source} (${item.billNumber})`,
            createdById: params.actorId,
          })),
        );
      }
      results.push(upserted);
    }
  }

  if (results.length > 0) {
    await recordAuditEvent(
      {
        actorId: params.actorId,
        action: "BILL_SYNCED",
        targetType: "bill",
        targetId: results[0]!.id,
        summary: `Synced ${results.length} live bill(s)`,
        metadata: { count: results.length },
      },
      database,
    );
  }

  return results;
}

export const billsRouter = createTRPCRouter({
  listBills: permissionProcedure("crm", "view")
    .input(
      z
        .object({
          billType: z.enum(BILL_TYPES).optional(),
          status: z.enum(BILL_STATUSES).optional(),
          overdueOnly: z.boolean().default(false),
          search: z.string().trim().optional(),
        })
        .optional(),
    )
    .query(async ({ input }) => {
      const [rows, settings] = await Promise.all([
        db.select().from(bills).orderBy(desc(bills.issuedAt)),
        loadOrDefaultSystemSettings(),
      ]);

      const now = new Date();
      const enriched = rows.map((b) => {
        const evalState = computeBillOverdueState({
          amountMinor: b.amountMinor,
          paidAmountMinor: b.paidAmountMinor,
          issuedAt: b.issuedAt,
          dueAt: b.dueAt,
          overdueLimitDays: b.overdueLimitDays,
          defaultLimitDays: settings.defaultBillOverdueDays,
          status: b.status,
          now,
        });
        return {
          ...b,
          ...evalState,
        };
      });

      const q = input?.search?.toLowerCase();
      return enriched.filter((b) => {
        if (input?.billType && b.billType !== input.billType) return false;
        if (input?.status && b.computedStatus !== input.status) return false;
        if (input?.overdueOnly && !b.isOverdue) return false;
        if (
          q &&
          !b.billNumber.toLowerCase().includes(q) &&
          !b.customerName.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
    }),

  getOverdueAlerts: permissionProcedure("crm", "view").query(async () => {
    const [rows, settings] = await Promise.all([
      db.select().from(bills).orderBy(desc(bills.issuedAt)),
      loadOrDefaultSystemSettings(),
    ]);

    const now = new Date();
    const overdue = rows
      .map((b) => {
        const evalState = computeBillOverdueState({
          amountMinor: b.amountMinor,
          paidAmountMinor: b.paidAmountMinor,
          issuedAt: b.issuedAt,
          dueAt: b.dueAt,
          overdueLimitDays: b.overdueLimitDays,
          defaultLimitDays: settings.defaultBillOverdueDays,
          status: b.status,
          now,
        });
        return { ...b, ...evalState };
      })
      .filter((b) => b.isOverdue)
      .sort((a, b) => b.daysOverdue - a.daysOverdue);

    return {
      defaultLimitDays: settings.defaultBillOverdueDays,
      overdueCount: overdue.length,
      totalOverdueMinor: overdue.reduce((acc, b) => acc + b.remainingMinor, 0),
      items: overdue,
    };
  }),

  createBill: permissionProcedure("crm", "create")
    .input(
      z.object({
        billType: z.enum(BILL_TYPES).default("RECEIVABLE"),
        billNumber: z.string().trim().min(1).max(64),
        customerId: z.string().uuid().optional(),
        customerName: z.string().trim().min(1).max(160),
        partyGstin: z.string().trim().max(32).optional().nullable(),
        amountMinor: z.number().int().positive(),
        issuedAt: z.coerce.date().default(() => new Date()),
        overdueLimitDays: z.number().int().min(1).max(365).optional(),
        notes: z.string().trim().max(1000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const settings = await loadOrDefaultSystemSettings();
      const limitDays = input.overdueLimitDays ?? settings.defaultBillOverdueDays;
      const dueAt = new Date(
        input.issuedAt.getTime() + limitDays * 86_400_000,
      );

      const [created] = await db
        .insert(bills)
        .values({
          billType: input.billType,
          billNumber: input.billNumber,
          customerId: input.customerId ?? null,
          customerName: input.customerName,
          partyGstin: input.partyGstin ?? null,
          amountMinor: input.amountMinor,
          paidAmountMinor: 0,
          issuedAt: input.issuedAt,
          dueAt,
          overdueLimitDays: input.overdueLimitDays ?? null,
          status: "OPEN",
          source: "MANUAL",
          notes: input.notes || null,
          createdById: ctx.user.id,
        })
        .returning();

      if (!created) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to create bill.",
        });
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "BILL_CREATED",
        targetType: "bill",
        targetId: created.id,
        summary: `Created bill ${created.billNumber} for ${created.customerName}`,
        metadata: { amountMinor: created.amountMinor },
      });

      return created;
    }),

  syncLiveBills: permissionProcedure("crm", "create")
    .input(
      z.object({
        bills: z.array(liveBillSyncItemSchema).min(1).max(200),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const synced = await syncLiveBillsBatch({
        items: input.bills,
        actorId: ctx.user.id,
      });
      return { syncedCount: synced.length, bills: synced };
    }),

  recordPayment: permissionProcedure("crm", "edit")
    .input(
      z.object({
        billId: z.string().uuid(),
        amountMinor: z.number().int().positive(),
        paymentMethod: z.enum(BILL_PAYMENT_METHODS).default("BANK_TRANSFER"),
        referenceNumber: z.string().trim().max(120).optional(),
        receivedAt: z.coerce.date().default(() => new Date()),
        notes: z.string().trim().max(500).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const result = await db.transaction(async (tx) => {
        const [bill] = await tx
          .select()
          .from(bills)
          .where(eq(bills.id, input.billId))
          .limit(1);

        if (!bill) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Bill not found." });
        }

        const remaining = Math.max(0, bill.amountMinor - bill.paidAmountMinor);
        if (remaining === 0 || bill.status === "PAID") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Bill is already fully paid.",
          });
        }

        const appliedMinor = Math.min(input.amountMinor, remaining);
        const nextPaidMinor = bill.paidAmountMinor + appliedMinor;
        const nextStatus = nextPaidMinor >= bill.amountMinor ? "PAID" : "PARTIAL";

        const [payment] = await tx
          .insert(billPayments)
          .values({
            billId: bill.id,
            amountMinor: appliedMinor,
            paymentMethod: input.paymentMethod,
            referenceNumber: input.referenceNumber || null,
            receivedAt: input.receivedAt,
            recordedById: ctx.user.id,
            notes: input.notes || null,
          })
          .returning();

        const [updatedBill] = await tx
          .update(bills)
          .set({
            paidAmountMinor: nextPaidMinor,
            status: nextStatus,
            updatedAt: new Date(),
          })
          .where(eq(bills.id, bill.id))
          .returning();

        return { payment, bill: updatedBill, appliedMinor };
      });

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "BILL_PAYMENT_RECORDED",
        targetType: "bill",
        targetId: input.billId,
        summary: `Recorded payment of ${result.appliedMinor} minor units`,
        metadata: {
          paymentId: result.payment?.id ?? null,
          appliedMinor: result.appliedMinor,
          paymentMethod: input.paymentMethod,
          referenceNumber: input.referenceNumber ?? null,
        },
      });

      return result;
    }),

  listPayments: permissionProcedure("crm", "view").query(async () => {
    return db
      .select({
        id: billPayments.id,
        billId: billPayments.billId,
        billType: bills.billType,
        billNumber: bills.billNumber,
        customerName: bills.customerName,
        amountMinor: billPayments.amountMinor,
        paymentMethod: billPayments.paymentMethod,
        referenceNumber: billPayments.referenceNumber,
        receivedAt: billPayments.receivedAt,
        recordedByName: users.fullName,
        notes: billPayments.notes,
      })
      .from(billPayments)
      .innerJoin(bills, eq(billPayments.billId, bills.id))
      .leftJoin(users, eq(billPayments.recordedById, users.id))
      .orderBy(desc(billPayments.receivedAt));
  }),

  getAccountingSummary: permissionProcedure("crm", "view").query(async () => {
    const [billRows, materialRows, settings] = await Promise.all([
      db.select().from(bills),
      db.select().from(materialTransactions),
      loadOrDefaultSystemSettings(),
    ]);

    const now = new Date();
    const evaluatedBills = billRows.map((b) => ({
      billType: b.billType,
      amountMinor: b.amountMinor,
      paidAmountMinor: b.paidAmountMinor,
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

    return summarizeAccountingLedger({
      bills: evaluatedBills,
      materials: materialRows,
    });
  }),

  listMaterials: permissionProcedure("crm", "view")
    .input(
      z
        .object({
          transactionType: z.enum(MATERIAL_TRANSACTION_TYPES).optional(),
          search: z.string().trim().optional(),
        })
        .optional(),
    )
    .query(async ({ input }) => {
      const rows = await db
        .select({
          id: materialTransactions.id,
          billId: materialTransactions.billId,
          billNumber: bills.billNumber,
          transactionType: materialTransactions.transactionType,
          materialName: materialTransactions.materialName,
          skuOrHsn: materialTransactions.skuOrHsn,
          unit: materialTransactions.unit,
          quantity: materialTransactions.quantity,
          unitPriceMinor: materialTransactions.unitPriceMinor,
          taxMinor: materialTransactions.taxMinor,
          totalMinor: materialTransactions.totalMinor,
          partyName: materialTransactions.partyName,
          source: materialTransactions.source,
          transactedAt: materialTransactions.transactedAt,
          notes: materialTransactions.notes,
        })
        .from(materialTransactions)
        .leftJoin(bills, eq(materialTransactions.billId, bills.id))
        .orderBy(desc(materialTransactions.transactedAt));

      const q = input?.search?.toLowerCase();
      return rows.filter((m) => {
        if (
          input?.transactionType &&
          m.transactionType !== input.transactionType
        ) {
          return false;
        }
        if (
          q &&
          !m.materialName.toLowerCase().includes(q) &&
          !m.partyName.toLowerCase().includes(q) &&
          !(m.skuOrHsn?.toLowerCase().includes(q) ?? false)
        ) {
          return false;
        }
        return true;
      });
    }),

  createMaterialTransaction: permissionProcedure("crm", "create")
    .input(
      z.object({
        billId: z.string().uuid().optional().nullable(),
        transactionType: z.enum(MATERIAL_TRANSACTION_TYPES),
        materialName: z.string().trim().min(1).max(160),
        skuOrHsn: z.string().trim().max(64).optional().nullable(),
        unit: z.string().trim().min(1).max(32).default("PCS"),
        quantity: z.number().positive(),
        unitPriceMinor: z.number().int().nonnegative(),
        taxMinor: z.number().int().nonnegative().default(0),
        partyName: z.string().trim().min(1).max(160),
        transactedAt: z.coerce.date().default(() => new Date()),
        notes: z.string().trim().max(1000).optional().nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const totalMinor = computeMaterialTotalMinor({
        quantity: input.quantity,
        unitPriceMinor: input.unitPriceMinor,
        taxMinor: input.taxMinor,
      });

      const [created] = await db
        .insert(materialTransactions)
        .values({
          billId: input.billId ?? null,
          transactionType: input.transactionType,
          materialName: input.materialName,
          skuOrHsn: input.skuOrHsn ?? null,
          unit: input.unit,
          quantity: input.quantity,
          unitPriceMinor: input.unitPriceMinor,
          taxMinor: input.taxMinor,
          totalMinor,
          partyName: input.partyName,
          source: "MANUAL",
          transactedAt: input.transactedAt,
          notes: input.notes ?? null,
          createdById: ctx.user.id,
        })
        .returning();

      if (!created) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to record material transaction.",
        });
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "MATERIAL_TRANSACTION_CREATED",
        targetType: "material_transaction",
        targetId: created.id,
        summary: `Recorded ${created.transactionType} ${created.quantity} ${created.unit} of ${created.materialName}`,
        metadata: { totalMinor, partyName: created.partyName },
      });

      return created;
    }),

  deleteMaterialTransaction: permissionProcedure("crm", "delete")
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ input }) => {
      const [deleted] = await db
        .delete(materialTransactions)
        .where(eq(materialTransactions.id, input.id))
        .returning({ id: materialTransactions.id });

      if (!deleted) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Material transaction not found.",
        });
      }
      return deleted;
    }),
});

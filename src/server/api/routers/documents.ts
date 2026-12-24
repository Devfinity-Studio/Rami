import { TRPCError } from "@trpc/server";
import { and, desc, eq, ilike, isNotNull, or } from "drizzle-orm";
import { z } from "zod";
import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import { db } from "@/server/db";
import {
  DOCUMENT_CATEGORIES,
  employeeDocuments,
  users,
} from "@/server/db/schema";
import {
  PRESIGNED_GET_TTL_SECONDS,
  PRESIGNED_PUT_TTL_SECONDS,
  buildDocumentStorageKey,
  classifyExpiryBucket,
  createPresignedDownloadUrl,
  createPresignedUploadUrl,
  getDaysUntilExpiry,
  isS3Configured,
  isValidStorageKey,
  validateDocumentUpload,
} from "@/server/lib/storage";
import { recordAuditEvent } from "@/server/services/audit";

const documentCategorySchema = z.enum(DOCUMENT_CATEGORIES);

export function resolveDocumentEmployeeScope(
  scope: "own" | "all",
  actorId: string,
  requestedEmployeeId?: string,
): string | undefined {
  if (scope === "own") {
    return actorId;
  }
  return requestedEmployeeId ?? undefined;
}

export function assertDocumentAccessScope(
  scope: "own" | "all",
  actorId: string,
  docEmployeeId: string,
): void {
  if (scope === "own" && docEmployeeId !== actorId) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You can only access your own documents.",
    });
  }
}

export const documentsRouter = createTRPCRouter({
  list: permissionProcedure("documents", "view")
    .input(
      z
        .object({
          employeeId: z.string().uuid().optional(),
          category: documentCategorySchema.optional(),
          expiryStatus: z
            .enum(["expired", "7d", "15d", "30d", "valid"])
            .optional(),
          search: z.string().trim().max(120).optional(),
          includeHistory: z.boolean().optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const scopedEmployeeId = resolveDocumentEmployeeScope(
        ctx.scope,
        ctx.user.id,
        input?.employeeId,
      );

      const conditions = [];

      if (scopedEmployeeId) {
        conditions.push(eq(employeeDocuments.employeeId, scopedEmployeeId));
      }

      if (input?.category) {
        conditions.push(eq(employeeDocuments.category, input.category));
      }

      if (!input?.includeHistory) {
        conditions.push(eq(employeeDocuments.isLatest, true));
      }

      if (input?.search) {
        const pattern = `%${input.search}%`;
        conditions.push(
          or(
            ilike(employeeDocuments.fileName, pattern),
            ilike(users.fullName, pattern),
            ilike(users.employeeCode, pattern),
          ),
        );
      }

      const whereClause =
        conditions.length > 0 ? and(...conditions) : undefined;

      const rows = await db
        .select({
          id: employeeDocuments.id,
          employeeId: employeeDocuments.employeeId,
          employeeName: users.fullName,
          employeeCode: users.employeeCode,
          uploadedById: employeeDocuments.uploadedById,
          category: employeeDocuments.category,
          fileName: employeeDocuments.fileName,
          storageKey: employeeDocuments.storageKey,
          mimeType: employeeDocuments.mimeType,
          fileSizeBytes: employeeDocuments.fileSizeBytes,
          version: employeeDocuments.version,
          isLatest: employeeDocuments.isLatest,
          replacedById: employeeDocuments.replacedById,
          issuedAt: employeeDocuments.issuedAt,
          expiresAt: employeeDocuments.expiresAt,
          notes: employeeDocuments.notes,
          createdAt: employeeDocuments.createdAt,
          updatedAt: employeeDocuments.updatedAt,
        })
        .from(employeeDocuments)
        .innerJoin(users, eq(employeeDocuments.employeeId, users.id))
        .where(whereClause)
        .orderBy(desc(employeeDocuments.createdAt));

      const enriched = rows.map((row) => ({
        ...row,
        expiryBucket: classifyExpiryBucket(row.expiresAt),
        daysUntilExpiry: getDaysUntilExpiry(row.expiresAt),
      }));

      if (input?.expiryStatus) {
        return enriched.filter(
          (item) => item.expiryBucket === input.expiryStatus,
        );
      }

      return enriched;
    }),

  getUploadUrl: permissionProcedure("documents", "create")
    .input(
      z.object({
        employeeId: z.string().uuid().optional(),
        fileName: z.string().trim().min(1).max(255),
        mimeType: z.string().trim().min(1).max(120),
        fileSizeBytes: z.number().int(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        validateDocumentUpload({
          fileName: input.fileName,
          mimeType: input.mimeType,
          fileSizeBytes: input.fileSizeBytes,
        });
      } catch (error) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            error instanceof Error
              ? error.message
              : "Invalid document upload parameters.",
        });
      }

      const targetEmployeeId =
        resolveDocumentEmployeeScope(
          ctx.scope,
          ctx.user.id,
          input.employeeId,
        ) ?? ctx.user.id;

      const storageKey = buildDocumentStorageKey(
        targetEmployeeId,
        input.fileName,
      );

      const uploadUrl = await createPresignedUploadUrl({
        storageKey,
        mimeType: input.mimeType,
        fileSizeBytes: input.fileSizeBytes,
      });

      return {
        uploadUrl,
        storageKey,
        expiresInSeconds: PRESIGNED_PUT_TTL_SECONDS,
        mode: isS3Configured() ? ("s3" as const) : ("local" as const),
      };
    }),

  confirmUpload: permissionProcedure("documents", "create")
    .input(
      z.object({
        employeeId: z.string().uuid().optional(),
        category: documentCategorySchema,
        fileName: z.string().trim().min(1).max(255),
        storageKey: z.string().trim().min(1),
        mimeType: z.string().trim().min(1).max(120),
        fileSizeBytes: z.number().int(),
        issuedAt: z.date().optional().nullable(),
        expiresAt: z.date().optional().nullable(),
        notes: z.string().trim().max(2000).optional().nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        validateDocumentUpload({
          fileName: input.fileName,
          mimeType: input.mimeType,
          fileSizeBytes: input.fileSizeBytes,
        });
      } catch (error) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            error instanceof Error
              ? error.message
              : "Invalid document metadata.",
        });
      }

      const targetEmployeeId =
        resolveDocumentEmployeeScope(
          ctx.scope,
          ctx.user.id,
          input.employeeId,
        ) ?? ctx.user.id;

      if (
        !isValidStorageKey(input.storageKey) ||
        !input.storageKey.startsWith(`documents/${targetEmployeeId}/`)
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Invalid storage key for target employee.",
        });
      }

      const [created] = await db
        .insert(employeeDocuments)
        .values({
          employeeId: targetEmployeeId,
          uploadedById: ctx.user.id,
          category: input.category,
          fileName: input.fileName,
          storageKey: input.storageKey,
          mimeType: input.mimeType,
          fileSizeBytes: input.fileSizeBytes,
          version: 1,
          isLatest: true,
          issuedAt: input.issuedAt ?? null,
          expiresAt: input.expiresAt ?? null,
          notes: input.notes ?? null,
        })
        .returning();

      if (!created) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to save document metadata.",
        });
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "DOCUMENT_UPLOADED",
        targetType: "document",
        targetId: created.id,
        summary: `Uploaded ${created.category} document "${created.fileName}"`,
        metadata: {
          employeeId: created.employeeId,
          category: created.category,
          version: created.version,
          fileSizeBytes: created.fileSizeBytes,
        },
      });

      return created;
    }),

  replaceDocument: permissionProcedure("documents", "edit")
    .input(
      z.object({
        documentId: z.string().uuid(),
        fileName: z.string().trim().min(1).max(255),
        storageKey: z.string().trim().min(1),
        mimeType: z.string().trim().min(1).max(120),
        fileSizeBytes: z.number().int(),
        issuedAt: z.date().optional().nullable(),
        expiresAt: z.date().optional().nullable(),
        notes: z.string().trim().max(2000).optional().nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        validateDocumentUpload({
          fileName: input.fileName,
          mimeType: input.mimeType,
          fileSizeBytes: input.fileSizeBytes,
        });
      } catch (error) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            error instanceof Error
              ? error.message
              : "Invalid replacement document.",
        });
      }

      if (!isValidStorageKey(input.storageKey)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Invalid storage key.",
        });
      }

      const result = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(employeeDocuments)
          .where(eq(employeeDocuments.id, input.documentId))
          .limit(1);

        if (!existing) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Document not found.",
          });
        }

        assertDocumentAccessScope(ctx.scope, ctx.user.id, existing.employeeId);

        if (!existing.isLatest) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Only the latest document version can be replaced.",
          });
        }

        if (!input.storageKey.startsWith(`documents/${existing.employeeId}/`)) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Storage key does not match document owner.",
          });
        }

        const [newDoc] = await tx
          .insert(employeeDocuments)
          .values({
            employeeId: existing.employeeId,
            uploadedById: ctx.user.id,
            category: existing.category,
            fileName: input.fileName,
            storageKey: input.storageKey,
            mimeType: input.mimeType,
            fileSizeBytes: input.fileSizeBytes,
            version: existing.version + 1,
            isLatest: true,
            issuedAt: input.issuedAt ?? null,
            expiresAt: input.expiresAt ?? null,
            notes: input.notes ?? null,
          })
          .returning();

        if (!newDoc) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to create new document version.",
          });
        }

        await tx
          .update(employeeDocuments)
          .set({
            isLatest: false,
            replacedById: newDoc.id,
            updatedAt: new Date(),
          })
          .where(eq(employeeDocuments.id, existing.id));

        return { existing, newDoc };
      });

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "DOCUMENT_REPLACED",
        targetType: "document",
        targetId: result.newDoc.id,
        summary: `Replaced ${result.newDoc.category} document "${result.existing.fileName}" with v${result.newDoc.version}`,
        metadata: {
          employeeId: result.newDoc.employeeId,
          previousDocumentId: result.existing.id,
          previousVersion: result.existing.version,
          newVersion: result.newDoc.version,
        },
      });

      return result.newDoc;
    }),

  getDownloadUrl: permissionProcedure("documents", "view")
    .input(
      z.object({
        id: z.string().uuid(),
        disposition: z.enum(["inline", "attachment"]).default("attachment"),
      }),
    )
    .query(async ({ ctx, input }) => {
      const [doc] = await db
        .select()
        .from(employeeDocuments)
        .where(eq(employeeDocuments.id, input.id))
        .limit(1);

      if (!doc) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Document not found.",
        });
      }

      assertDocumentAccessScope(ctx.scope, ctx.user.id, doc.employeeId);

      const downloadUrl = await createPresignedDownloadUrl({
        storageKey: doc.storageKey,
        fileName: doc.fileName,
        disposition: input.disposition,
      });

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "DOCUMENT_DOWNLOADED",
        targetType: "document",
        targetId: doc.id,
        summary: `Requested ${input.disposition} URL for "${doc.fileName}" (v${doc.version})`,
        metadata: {
          employeeId: doc.employeeId,
          disposition: input.disposition,
          version: doc.version,
        },
      });

      return {
        downloadUrl,
        expiresInSeconds: PRESIGNED_GET_TTL_SECONDS,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
      };
    }),

  delete: permissionProcedure("documents", "delete")
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const [doc] = await db
        .select()
        .from(employeeDocuments)
        .where(eq(employeeDocuments.id, input.id))
        .limit(1);

      if (!doc) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Document not found.",
        });
      }

      assertDocumentAccessScope(ctx.scope, ctx.user.id, doc.employeeId);

      await db
        .delete(employeeDocuments)
        .where(eq(employeeDocuments.id, input.id));

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "DOCUMENT_DELETED",
        targetType: "document",
        targetId: doc.id,
        summary: `Deleted ${doc.category} document "${doc.fileName}" (v${doc.version})`,
        metadata: {
          employeeId: doc.employeeId,
          category: doc.category,
          version: doc.version,
        },
      });

      return { deletedId: input.id };
    }),

  getExpiryAlerts: permissionProcedure("documents", "view")
    .input(
      z
        .object({
          employeeId: z.string().uuid().optional(),
          limit: z.number().int().min(1).max(50).default(10),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const scopedEmployeeId = resolveDocumentEmployeeScope(
        ctx.scope,
        ctx.user.id,
        input?.employeeId,
      );

      const conditions = [
        eq(employeeDocuments.isLatest, true),
        isNotNull(employeeDocuments.expiresAt),
      ];

      if (scopedEmployeeId) {
        conditions.push(eq(employeeDocuments.employeeId, scopedEmployeeId));
      }

      const rows = await db
        .select({
          id: employeeDocuments.id,
          employeeId: employeeDocuments.employeeId,
          employeeName: users.fullName,
          employeeCode: users.employeeCode,
          category: employeeDocuments.category,
          fileName: employeeDocuments.fileName,
          version: employeeDocuments.version,
          expiresAt: employeeDocuments.expiresAt,
        })
        .from(employeeDocuments)
        .innerJoin(users, eq(employeeDocuments.employeeId, users.id))
        .where(and(...conditions));

      let expired = 0;
      let expiring7d = 0;
      let expiring15d = 0;
      let expiring30d = 0;

      const urgentItems = [];

      for (const row of rows) {
        const expiryBucket = classifyExpiryBucket(row.expiresAt);
        const daysUntilExpiry = getDaysUntilExpiry(row.expiresAt);

        if (expiryBucket === "expired") {
          expired += 1;
        } else if (expiryBucket === "7d") {
          expiring7d += 1;
        } else if (expiryBucket === "15d") {
          expiring15d += 1;
        } else if (expiryBucket === "30d") {
          expiring30d += 1;
        } else {
          continue;
        }

        urgentItems.push({
          ...row,
          expiryBucket,
          daysUntilExpiry: daysUntilExpiry ?? 0,
        });
      }

      urgentItems.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);

      const limit = input?.limit ?? 10;

      return {
        counts: {
          expired,
          expiring7d,
          expiring15d,
          expiring30d,
          totalAlerts: expired + expiring7d + expiring15d + expiring30d,
        },
        items: urgentItems.slice(0, limit),
      };
    }),
});

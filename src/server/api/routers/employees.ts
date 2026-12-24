import { TRPCError } from "@trpc/server";
import bcrypt from "bcryptjs";
import { and, asc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { invalidateUserContext } from "@/server/auth/context";
import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import { db } from "@/server/db";
import { roles, users } from "@/server/db/schema";
import { recordAuditEvent } from "@/server/services/audit";

const SAFE_USER_SELECT = {
  id: users.id,
  employeeCode: users.employeeCode,
  fullName: users.fullName,
  email: users.email,
  roleId: users.roleId,
  supervisorId: users.supervisorId,
  roleName: roles.name,
  isSystemRole: roles.isSystem,
  status: users.status,
  tokenVersion: users.tokenVersion,
  lastLoginAt: users.lastLoginAt,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

export const employeesRouter = createTRPCRouter({
  list: permissionProcedure("admin_rbac", "view")
    .input(
      z
        .object({
          search: z.string().trim().max(120).optional(),
          roleId: z.string().uuid().optional(),
          status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
        })
        .optional(),
    )
    .query(async ({ input }) => {
      const conditions = [];

      if (input?.search) {
        const pattern = `%${input.search}%`;
        conditions.push(
          or(
            ilike(users.fullName, pattern),
            ilike(users.email, pattern),
            ilike(users.employeeCode, pattern),
          ),
        );
      }

      if (input?.roleId) {
        conditions.push(eq(users.roleId, input.roleId));
      }

      if (input?.status) {
        conditions.push(eq(users.status, input.status));
      }

      const whereClause =
        conditions.length > 0 ? and(...conditions) : undefined;

      return db
        .select(SAFE_USER_SELECT)
        .from(users)
        .innerJoin(roles, eq(users.roleId, roles.id))
        .where(whereClause)
        .orderBy(asc(users.fullName));
    }),

  create: permissionProcedure("admin_rbac", "create")
    .input(
      z.object({
        fullName: z.string().trim().min(2).max(120),
        email: z.string().trim().email().max(255),
        employeeCode: z.string().trim().max(32).optional().nullable(),
        password: z.string().min(6).max(128),
        roleId: z.string().uuid(),
        supervisorId: z.string().uuid().optional().nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const normalizedEmail = input.email.toLowerCase();
      const normalizedCode = input.employeeCode?.trim() || null;

      const [existingEmail] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      if (existingEmail) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `An account with email "${normalizedEmail}" already exists.`,
        });
      }

      if (normalizedCode) {
        const [existingCode] = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.employeeCode, normalizedCode))
          .limit(1);

        if (existingCode) {
          throw new TRPCError({
            code: "CONFLICT",
            message: `Employee code "${normalizedCode}" is already assigned.`,
          });
        }
      }

      const [role] = await db
        .select({ id: roles.id, name: roles.name, isSystem: roles.isSystem })
        .from(roles)
        .where(eq(roles.id, input.roleId))
        .limit(1);

      if (!role) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Selected role not found.",
        });
      }

      const passwordHash = await bcrypt.hash(input.password, 12);

      const [created] = await db
        .insert(users)
        .values({
          fullName: input.fullName,
          email: normalizedEmail,
          employeeCode: normalizedCode,
          passwordHash,
          roleId: role.id,
          supervisorId: input.supervisorId ?? null,
          status: "ACTIVE",
        })
        .returning({
          id: users.id,
          employeeCode: users.employeeCode,
          fullName: users.fullName,
          email: users.email,
          roleId: users.roleId,
          supervisorId: users.supervisorId,
          status: users.status,
          tokenVersion: users.tokenVersion,
          lastLoginAt: users.lastLoginAt,
          createdAt: users.createdAt,
          updatedAt: users.updatedAt,
        });

      if (!created) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to create employee account.",
        });
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "ACCOUNT_CREATED",
        targetType: "user",
        targetId: created.id,
        summary: `Created employee account "${created.fullName}"`,
        metadata: {
          email: created.email,
          employeeCode: created.employeeCode,
          roleId: role.id,
          roleName: role.name,
        },
      });

      return {
        ...created,
        roleName: role.name,
        isSystemRole: role.isSystem,
      };
    }),

  update: permissionProcedure("admin_rbac", "edit")
    .input(
      z.object({
        id: z.string().uuid(),
        fullName: z.string().trim().min(2).max(120),
        email: z.string().trim().email().max(255),
        employeeCode: z.string().trim().max(32).optional().nullable(),
        roleId: z.string().uuid(),
        supervisorId: z.string().uuid().optional().nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [existing] = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          employeeCode: users.employeeCode,
          roleId: users.roleId,
          status: users.status,
        })
        .from(users)
        .where(eq(users.id, input.id))
        .limit(1);

      if (!existing) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Employee not found.",
        });
      }

      const normalizedEmail = input.email.toLowerCase();
      const normalizedCode =
        input.employeeCode !== undefined
          ? input.employeeCode?.trim() || null
          : existing.employeeCode;

      if (normalizedEmail !== existing.email) {
        const [duplicateEmail] = await db
          .select({ id: users.id })
          .from(users)
          .where(
            and(eq(users.email, normalizedEmail), ne(users.id, existing.id)),
          )
          .limit(1);

        if (duplicateEmail) {
          throw new TRPCError({
            code: "CONFLICT",
            message: `An account with email "${normalizedEmail}" already exists.`,
          });
        }
      }

      if (normalizedCode && normalizedCode !== existing.employeeCode) {
        const [duplicateCode] = await db
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              eq(users.employeeCode, normalizedCode),
              ne(users.id, existing.id),
            ),
          )
          .limit(1);

        if (duplicateCode) {
          throw new TRPCError({
            code: "CONFLICT",
            message: `Employee code "${normalizedCode}" is already assigned.`,
          });
        }
      }

      const [role] = await db
        .select({ id: roles.id, name: roles.name, isSystem: roles.isSystem })
        .from(roles)
        .where(eq(roles.id, input.roleId))
        .limit(1);

      if (!role) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Selected role not found.",
        });
      }

      if (input.supervisorId && input.supervisorId === existing.id) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "An employee cannot be their own supervisor.",
        });
      }

      const [updated] = await db
        .update(users)
        .set({
          fullName: input.fullName,
          email: normalizedEmail,
          employeeCode: normalizedCode,
          roleId: role.id,
          ...(input.supervisorId !== undefined
            ? { supervisorId: input.supervisorId }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
        .returning({
          id: users.id,
          employeeCode: users.employeeCode,
          fullName: users.fullName,
          email: users.email,
          roleId: users.roleId,
          supervisorId: users.supervisorId,
          status: users.status,
          tokenVersion: users.tokenVersion,
          lastLoginAt: users.lastLoginAt,
          createdAt: users.createdAt,
          updatedAt: users.updatedAt,
        });

      if (!updated) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to update employee account.",
        });
      }

      await invalidateUserContext(existing.id);

      if (existing.roleId !== role.id) {
        await recordAuditEvent({
          actorId: ctx.user.id,
          action: "ROLE_ASSIGNED",
          targetType: "user",
          targetId: existing.id,
          summary: `Assigned role "${role.name}" to "${updated.fullName}"`,
          metadata: {
            previousRoleId: existing.roleId,
            newRoleId: role.id,
            newRoleName: role.name,
          },
        });
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "ACCOUNT_UPDATED",
        targetType: "user",
        targetId: existing.id,
        summary: `Updated employee account "${updated.fullName}"`,
        metadata: {
          before: {
            fullName: existing.fullName,
            email: existing.email,
            employeeCode: existing.employeeCode,
            roleId: existing.roleId,
          },
          after: {
            fullName: updated.fullName,
            email: updated.email,
            employeeCode: updated.employeeCode,
            roleId: updated.roleId,
          },
        },
      });

      return {
        ...updated,
        roleName: role.name,
        isSystemRole: role.isSystem,
      };
    }),

  assignRole: permissionProcedure("admin_rbac", "edit")
    .input(
      z.object({
        userId: z.string().uuid(),
        roleId: z.string().uuid(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [existing] = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          roleId: users.roleId,
        })
        .from(users)
        .where(eq(users.id, input.userId))
        .limit(1);

      if (!existing) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Employee not found.",
        });
      }

      const [role] = await db
        .select({ id: roles.id, name: roles.name, isSystem: roles.isSystem })
        .from(roles)
        .where(eq(roles.id, input.roleId))
        .limit(1);

      if (!role) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Selected role not found.",
        });
      }

      const [updated] = await db
        .update(users)
        .set({
          roleId: role.id,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
        .returning({
          id: users.id,
          employeeCode: users.employeeCode,
          fullName: users.fullName,
          email: users.email,
          roleId: users.roleId,
          status: users.status,
          tokenVersion: users.tokenVersion,
          lastLoginAt: users.lastLoginAt,
          createdAt: users.createdAt,
          updatedAt: users.updatedAt,
        });

      if (!updated) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to assign role.",
        });
      }

      await invalidateUserContext(existing.id);

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "ROLE_ASSIGNED",
        targetType: "user",
        targetId: existing.id,
        summary: `Assigned role "${role.name}" to "${updated.fullName}"`,
        metadata: {
          previousRoleId: existing.roleId,
          newRoleId: role.id,
          newRoleName: role.name,
        },
      });

      return {
        ...updated,
        roleName: role.name,
        isSystemRole: role.isSystem,
      };
    }),

  setStatus: permissionProcedure("admin_rbac", "edit")
    .input(
      z.object({
        userId: z.string().uuid(),
        status: z.enum(["ACTIVE", "SUSPENDED"]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (input.userId === ctx.user.id && input.status === "SUSPENDED") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "You cannot suspend your own active account.",
        });
      }

      const [existing] = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          email: users.email,
          status: users.status,
          tokenVersion: users.tokenVersion,
        })
        .from(users)
        .where(eq(users.id, input.userId))
        .limit(1);

      if (!existing) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Employee not found.",
        });
      }

      const isSuspending = input.status === "SUSPENDED";

      const [updated] = await db
        .update(users)
        .set({
          status: input.status,
          ...(isSuspending
            ? { tokenVersion: sql`${users.tokenVersion} + 1` }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
        .returning({
          id: users.id,
          employeeCode: users.employeeCode,
          fullName: users.fullName,
          email: users.email,
          roleId: users.roleId,
          status: users.status,
          tokenVersion: users.tokenVersion,
          lastLoginAt: users.lastLoginAt,
          createdAt: users.createdAt,
          updatedAt: users.updatedAt,
        });

      if (!updated) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to update employee status.",
        });
      }

      await invalidateUserContext(existing.id);

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: isSuspending ? "ACCOUNT_SUSPENDED" : "ACCOUNT_REACTIVATED",
        targetType: "user",
        targetId: existing.id,
        summary: isSuspending
          ? `Suspended employee account "${updated.fullName}"`
          : `Reactivated employee account "${updated.fullName}"`,
        metadata: {
          previousStatus: existing.status,
          newStatus: updated.status,
          tokenVersion: updated.tokenVersion,
        },
      });

      return updated;
    }),
});

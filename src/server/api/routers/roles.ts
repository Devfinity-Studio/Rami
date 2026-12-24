import { TRPCError } from "@trpc/server";
import { asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import {
  RBAC_MODULES,
  buildDefaultPermissionMatrix,
  invalidateRolePermissions,
  type RolePermissionMatrix,
} from "@/server/auth/rbac";
import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import { db } from "@/server/db";
import {
  rolePermissions,
  roles,
  users,
  type RbacModule,
} from "@/server/db/schema";
import { recordAuditEvent } from "@/server/services/audit";

const modulePermissionInputSchema = z.object({
  canView: z.boolean(),
  canCreate: z.boolean(),
  canEdit: z.boolean(),
  canDelete: z.boolean(),
  canExport: z.boolean(),
  scope: z.enum(["own", "all"]),
});

const permissionMatrixInputSchema = z.object({
  attendance: modulePermissionInputSchema,
  location: modulePermissionInputSchema,
  payroll: modulePermissionInputSchema,
  loans: modulePermissionInputSchema,
  shares: modulePermissionInputSchema,
  fleet: modulePermissionInputSchema,
  documents: modulePermissionInputSchema,
  crm: modulePermissionInputSchema,
  reports: modulePermissionInputSchema,
  admin_rbac: modulePermissionInputSchema,
});

function toMatrix(
  rows: Array<{
    module: RbacModule;
    canView: boolean;
    canCreate: boolean;
    canEdit: boolean;
    canDelete: boolean;
    canExport: boolean;
    scope: "own" | "all";
  }>,
): RolePermissionMatrix {
  const matrix = buildDefaultPermissionMatrix();
  for (const row of rows) {
    matrix[row.module] = {
      canView: row.canView,
      canCreate: row.canCreate,
      canEdit: row.canEdit,
      canDelete: row.canDelete,
      canExport: row.canExport,
      scope: row.scope,
    };
  }
  return matrix;
}

export const rolesRouter = createTRPCRouter({
  list: permissionProcedure("admin_rbac", "view").query(async () => {
    const [allRoles, allPermissions, userCounts] = await Promise.all([
      db.select().from(roles).orderBy(desc(roles.isSystem), asc(roles.name)),
      db.select().from(rolePermissions),
      db
        .select({
          roleId: users.roleId,
          count: sql<number>`count(*)::int`,
        })
        .from(users)
        .groupBy(users.roleId),
    ]);

    const countByRoleId = new Map<string, number>();
    for (const row of userCounts) {
      countByRoleId.set(row.roleId, Number(row.count));
    }

    const permsByRoleId = new Map<string, typeof allPermissions>();
    for (const perm of allPermissions) {
      const existing = permsByRoleId.get(perm.roleId) ?? [];
      existing.push(perm);
      permsByRoleId.set(perm.roleId, existing);
    }

    return allRoles.map((role) => ({
      id: role.id,
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      assignedCount: countByRoleId.get(role.id) ?? 0,
      permissions: toMatrix(permsByRoleId.get(role.id) ?? []),
      createdAt: role.createdAt,
      updatedAt: role.updatedAt,
    }));
  }),

  getById: permissionProcedure("admin_rbac", "view")
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ input }) => {
      const [role] = await db
        .select()
        .from(roles)
        .where(eq(roles.id, input.id))
        .limit(1);

      if (!role) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Role not found.",
        });
      }

      const [permRows, countRows] = await Promise.all([
        db
          .select()
          .from(rolePermissions)
          .where(eq(rolePermissions.roleId, role.id)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(users)
          .where(eq(users.roleId, role.id)),
      ]);

      return {
        id: role.id,
        name: role.name,
        description: role.description,
        isSystem: role.isSystem,
        assignedCount: Number(countRows[0]?.count ?? 0),
        permissions: toMatrix(permRows),
        createdAt: role.createdAt,
        updatedAt: role.updatedAt,
      };
    }),

  create: permissionProcedure("admin_rbac", "create")
    .input(
      z.object({
        name: z.string().trim().min(2).max(80),
        description: z.string().trim().max(255).optional().nullable(),
        permissions: permissionMatrixInputSchema.optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [existing] = await db
        .select({ id: roles.id })
        .from(roles)
        .where(eq(roles.name, input.name))
        .limit(1);

      if (existing) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `Role "${input.name}" already exists.`,
        });
      }

      const matrix = input.permissions ?? buildDefaultPermissionMatrix();

      const createdRole = await db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(roles)
          .values({
            name: input.name,
            description: input.description?.trim() || null,
            isSystem: false,
          })
          .returning();

        if (!inserted) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to create role.",
          });
        }

        await tx.insert(rolePermissions).values(
          RBAC_MODULES.map((mod) => ({
            roleId: inserted.id,
            module: mod,
            ...matrix[mod],
          })),
        );

        return inserted;
      });

      await invalidateRolePermissions(createdRole.id);

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "ROLE_CREATED",
        targetType: "role",
        targetId: createdRole.id,
        summary: `Created role "${createdRole.name}"`,
        metadata: {
          roleName: createdRole.name,
          permissions: matrix,
        },
      });

      return {
        ...createdRole,
        assignedCount: 0,
        permissions: matrix,
      };
    }),

  update: permissionProcedure("admin_rbac", "edit")
    .input(
      z.object({
        id: z.string().uuid(),
        name: z.string().trim().min(2).max(80).optional(),
        description: z.string().trim().max(255).optional().nullable(),
        permissions: permissionMatrixInputSchema,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [existing] = await db
        .select()
        .from(roles)
        .where(eq(roles.id, input.id))
        .limit(1);

      if (!existing) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Role not found.",
        });
      }

      if (
        existing.isSystem &&
        input.name !== undefined &&
        input.name !== existing.name
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "System role name cannot be modified.",
        });
      }

      if (input.name && input.name !== existing.name) {
        const [duplicate] = await db
          .select({ id: roles.id })
          .from(roles)
          .where(eq(roles.name, input.name))
          .limit(1);

        if (duplicate) {
          throw new TRPCError({
            code: "CONFLICT",
            message: `Role "${input.name}" already exists.`,
          });
        }
      }

      const previousPermRows = await db
        .select()
        .from(rolePermissions)
        .where(eq(rolePermissions.roleId, existing.id));
      const beforeMatrix = toMatrix(previousPermRows);

      const updatedRole = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(roles)
          .set({
            name: input.name ?? existing.name,
            description:
              input.description !== undefined
                ? input.description?.trim() || null
                : existing.description,
            updatedAt: new Date(),
          })
          .where(eq(roles.id, existing.id))
          .returning();

        if (!updated) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to update role.",
          });
        }

        for (const mod of RBAC_MODULES) {
          const entry = input.permissions[mod];
          await tx
            .insert(rolePermissions)
            .values({
              roleId: existing.id,
              module: mod,
              ...entry,
            })
            .onConflictDoUpdate({
              target: [rolePermissions.roleId, rolePermissions.module],
              set: {
                canView: entry.canView,
                canCreate: entry.canCreate,
                canEdit: entry.canEdit,
                canDelete: entry.canDelete,
                canExport: entry.canExport,
                scope: entry.scope,
              },
            });
        }

        return updated;
      });

      await invalidateRolePermissions(existing.id);

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "ROLE_UPDATED",
        targetType: "role",
        targetId: existing.id,
        summary: `Updated permissions for role "${updatedRole.name}"`,
        metadata: {
          before: {
            name: existing.name,
            description: existing.description,
            permissions: beforeMatrix,
          },
          after: {
            name: updatedRole.name,
            description: updatedRole.description,
            permissions: input.permissions,
          },
        },
      });

      return {
        ...updatedRole,
        permissions: input.permissions,
      };
    }),

  clone: permissionProcedure("admin_rbac", "create")
    .input(
      z.object({
        sourceRoleId: z.string().uuid(),
        name: z.string().trim().min(2).max(80),
        description: z.string().trim().max(255).optional().nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [sourceRole] = await db
        .select()
        .from(roles)
        .where(eq(roles.id, input.sourceRoleId))
        .limit(1);

      if (!sourceRole) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Source role not found.",
        });
      }

      const [duplicate] = await db
        .select({ id: roles.id })
        .from(roles)
        .where(eq(roles.name, input.name))
        .limit(1);

      if (duplicate) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `Role "${input.name}" already exists.`,
        });
      }

      const sourcePerms = await db
        .select()
        .from(rolePermissions)
        .where(eq(rolePermissions.roleId, sourceRole.id));
      const matrix = toMatrix(sourcePerms);

      const clonedRole = await db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(roles)
          .values({
            name: input.name,
            description:
              input.description?.trim() ||
              `Cloned from ${sourceRole.name}`,
            isSystem: false,
          })
          .returning();

        if (!inserted) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to clone role.",
          });
        }

        await tx.insert(rolePermissions).values(
          RBAC_MODULES.map((mod) => ({
            roleId: inserted.id,
            module: mod,
            ...matrix[mod],
          })),
        );

        return inserted;
      });

      await invalidateRolePermissions(clonedRole.id);

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "ROLE_CLONED",
        targetType: "role",
        targetId: clonedRole.id,
        summary: `Cloned role "${sourceRole.name}" into "${clonedRole.name}"`,
        metadata: {
          sourceRoleId: sourceRole.id,
          sourceRoleName: sourceRole.name,
          clonedRoleName: clonedRole.name,
        },
      });

      return {
        ...clonedRole,
        assignedCount: 0,
        permissions: matrix,
      };
    }),

  delete: permissionProcedure("admin_rbac", "delete")
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const [existing] = await db
        .select()
        .from(roles)
        .where(eq(roles.id, input.id))
        .limit(1);

      if (!existing) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Role not found.",
        });
      }

      if (existing.isSystem) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "System roles cannot be deleted.",
        });
      }

      const [countRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(users)
        .where(eq(users.roleId, existing.id));

      const assignedCount = Number(countRow?.count ?? 0);
      if (assignedCount > 0) {
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "This role still has assigned employees. Reassign affected employees before deleting.",
        });
      }

      await db.delete(roles).where(eq(roles.id, existing.id));
      await invalidateRolePermissions(existing.id);

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "ROLE_DELETED",
        targetType: "role",
        targetId: existing.id,
        summary: `Deleted role "${existing.name}"`,
        metadata: {
          roleName: existing.name,
        },
      });

      return { deletedId: existing.id };
    }),
});

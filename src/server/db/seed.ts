import "dotenv/config";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { env } from "@/env";
import { db } from "@/server/db";
import {
  RBAC_MODULES,
  crmPipelineStages,
  rolePermissions,
  roles,
  shifts,
  users,
  type RbacModule,
} from "@/server/db/schema";

const FIELD_EMPLOYEE_DEFAULT_MODULES = new Set<RbacModule>([
  "attendance",
  "location",
  "documents",
  "crm",
]);

async function ensureRole(name: string, description: string, isSystem: boolean) {
  const existing = await db.query.roles.findFirst({
    where: eq(roles.name, name),
  });
  if (existing) return existing;

  const [created] = await db
    .insert(roles)
    .values({ name, description, isSystem })
    .returning();

  if (!created) {
    throw new Error(`Failed to create role: ${name}`);
  }
  return created;
}

async function seed() {
  console.log("Seeding Rami Phase 1 roles and Super Admin account...");

  const superAdminRole = await ensureRole(
    "Super Admin",
    "Full system administrator with unrestricted access across all modules.",
    true,
  );

  for (const mod of RBAC_MODULES) {
    await db
      .insert(rolePermissions)
      .values({
        roleId: superAdminRole.id,
        module: mod,
        canView: true,
        canCreate: true,
        canEdit: true,
        canDelete: true,
        canExport: true,
        scope: "all",
      })
      .onConflictDoUpdate({
        target: [rolePermissions.roleId, rolePermissions.module],
        set: {
          canView: true,
          canCreate: true,
          canEdit: true,
          canDelete: true,
          canExport: true,
          scope: "all",
        },
      });
  }

  const fieldEmployeeRole = await ensureRole(
    "Field Employee",
    "Default field operations role with own-scoped attendance, location, documents, and CRM access.",
    false,
  );

  for (const mod of RBAC_MODULES) {
    const enabled = FIELD_EMPLOYEE_DEFAULT_MODULES.has(mod);
    await db
      .insert(rolePermissions)
      .values({
        roleId: fieldEmployeeRole.id,
        module: mod,
        canView: enabled,
        canCreate: enabled,
        canEdit: mod === "crm" || mod === "attendance",
        canDelete: false,
        canExport: false,
        scope: "own",
      })
      .onConflictDoNothing({
        target: [rolePermissions.roleId, rolePermissions.module],
      });
  }

  const supervisorRole = await ensureRole(
    "Supervisor",
    "Site/team supervisor who can mark photo attendance for linked employees only.",
    false,
  );

  const SUPERVISOR_MODULES = new Set<RbacModule>([
    "attendance",
    "location",
    "documents",
    "crm",
    "fleet",
  ]);

  for (const mod of RBAC_MODULES) {
    const enabled = SUPERVISOR_MODULES.has(mod);
    await db
      .insert(rolePermissions)
      .values({
        roleId: supervisorRole.id,
        module: mod,
        canView: enabled,
        canCreate: mod === "attendance" || mod === "crm",
        canEdit: mod === "attendance" || mod === "crm",
        canDelete: false,
        canExport: false,
        scope: "own",
      })
      .onConflictDoNothing({
        target: [rolePermissions.roleId, rolePermissions.module],
      });
  }

  const adminEmail = env.SEED_ADMIN_EMAIL.trim().toLowerCase();
  const existingAdmin = await db.query.users.findFirst({
    where: eq(users.email, adminEmail),
  });

  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(env.SEED_ADMIN_PASSWORD, 12);
    await db.insert(users).values({
      employeeCode: "EMP-001",
      fullName: "Super Admin",
      email: adminEmail,
      passwordHash,
      roleId: superAdminRole.id,
      status: "ACTIVE",
      tokenVersion: 1,
    });
    console.log(`Seeded Super Admin user: ${adminEmail}`);
  } else {
    console.log(`Super Admin user already exists: ${adminEmail}`);
  }

  await db
    .insert(shifts)
    .values({
      name: "Standard Day Shift",
      startTime: "09:00",
      endTime: "18:00",
      graceMinutes: 15,
      isDefault: true,
    })
    .onConflictDoNothing({ target: shifts.name });

  console.log("Seeded default shift: Standard Day Shift (09:00-18:00).");

  const defaultStages = [
    { code: "NEW", name: "New", sortOrder: 1, isWonStage: false, isLostStage: false },
    { code: "CONTACTED", name: "Contacted", sortOrder: 2, isWonStage: false, isLostStage: false },
    { code: "QUALIFIED", name: "Qualified", sortOrder: 3, isWonStage: false, isLostStage: false },
    { code: "PROPOSAL", name: "Proposal", sortOrder: 4, isWonStage: false, isLostStage: false },
    { code: "WON", name: "Won", sortOrder: 5, isWonStage: true, isLostStage: false },
    { code: "LOST", name: "Lost", sortOrder: 6, isWonStage: false, isLostStage: true },
  ];

  for (const stage of defaultStages) {
    await db
      .insert(crmPipelineStages)
      .values(stage)
      .onConflictDoNothing({ target: crmPipelineStages.code });
  }

  console.log("Seeded default CRM pipeline stages (NEW..LOST).");
  console.log("Seed complete.");
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});

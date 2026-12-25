import "dotenv/config";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { env } from "@/env";
import { db } from "@/server/db";
import {
  RBAC_MODULES,
  attendanceRecords,
  billPayments,
  bills,
  crmDeals,
  crmInteractions,
  crmPipelineStages,
  customers,
  employeeDocuments,
  employeeLoans,
  employeeLocations,
  employeeTrackingStatus,
  fuelLogs,
  leads,
  loanLedgerEntries,
  materialTransactions,
  odometerLogs,
  officeGeofences,
  payrollRuns,
  payslips,
  rolePermissions,
  roles,
  salaryStructures,
  shareLedger,
  shareRules,
  shifts,
  systemSettings,
  users,
  vehicleAssignments,
  vehicles,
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

  // ---------------------------------------------------------------------------
  // Comprehensive Demo Data (Admin -> Supervisors -> Linked Team, Bills, Loans,
  // Payroll, Fleet, CRM, Documents, Attendance & Nandesari Live Telemetry)
  // ---------------------------------------------------------------------------
  const demoPasswordHash = await bcrypt.hash("Demo@1234", 10);
  const adminUser = await db.query.users.findFirst({
    where: eq(users.email, adminEmail),
  });

  async function ensureDemoUser(input: {
    email: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    roleId: string;
    supervisorId?: string | null;
    phone: string;
    address: string;
    bloodGroup: string;
    workLocationType: "ON_SITE" | "REMOTE" | "HYBRID";
  }) {
    const existing = await db.query.users.findFirst({
      where: eq(users.email, input.email),
    });
    if (existing) {
      await db
        .update(users)
        .set({
          firstName: existing.firstName ?? input.firstName,
          lastName: existing.lastName ?? input.lastName,
          phone: existing.phone ?? input.phone,
          address: existing.address ?? input.address,
          bloodGroup: existing.bloodGroup ?? input.bloodGroup,
          workLocationType: existing.workLocationType ?? input.workLocationType,
          supervisorId: existing.supervisorId ?? input.supervisorId ?? null,
        })
        .where(eq(users.id, existing.id));
      return existing;
    }

    const [created] = await db
      .insert(users)
      .values({
        employeeCode: input.employeeCode,
        firstName: input.firstName,
        lastName: input.lastName,
        fullName: `${input.firstName} ${input.lastName}`,
        email: input.email,
        passwordHash: demoPasswordHash,
        roleId: input.roleId,
        supervisorId: input.supervisorId ?? null,
        phone: input.phone,
        address: input.address,
        bloodGroup: input.bloodGroup,
        workLocationType: input.workLocationType,
        status: "ACTIVE",
        tokenVersion: 1,
      })
      .returning();
    if (!created) throw new Error(`Failed to seed user ${input.email}`);
    return created;
  }

  // 1. Supervisors
  const supRohan = await ensureDemoUser({
    email: "rohan.patel@rami.local",
    employeeCode: "SUP-101",
    firstName: "Rohan",
    lastName: "Patel",
    roleId: supervisorRole.id,
    phone: "+91 98250 11223",
    address: "Plot 42, GIDC Colony, Nandesari, Vadodara, Gujarat 391340",
    bloodGroup: "O+",
    workLocationType: "ON_SITE",
  });

  const supPriya = await ensureDemoUser({
    email: "priya.nair@rami.local",
    employeeCode: "SUP-102",
    firstName: "Priya",
    lastName: "Nair",
    roleId: supervisorRole.id,
    phone: "+91 98250 44556",
    address: "18 Alkapuri Society, Vadodara, Gujarat 390007",
    bloodGroup: "A+",
    workLocationType: "ON_SITE",
  });

  // 2. Field Employees linked to Supervisors
  const empAarav = await ensureDemoUser({
    email: "aarav.sharma@rami.local",
    employeeCode: "EMP-201",
    firstName: "Aarav",
    lastName: "Sharma",
    roleId: fieldEmployeeRole.id,
    supervisorId: supRohan.id,
    phone: "+91 98980 22334",
    address: "B-12 Shivam Park, Nandesari, Vadodara, Gujarat 391340",
    bloodGroup: "B+",
    workLocationType: "ON_SITE",
  });

  const empVikram = await ensureDemoUser({
    email: "vikram.desai@rami.local",
    employeeCode: "EMP-202",
    firstName: "Vikram",
    lastName: "Desai",
    roleId: fieldEmployeeRole.id,
    supervisorId: supRohan.id,
    phone: "+91 98980 55667",
    address: "24 Koyali Road, Vadodara, Gujarat 391330",
    bloodGroup: "AB+",
    workLocationType: "ON_SITE",
  });

  const empNeha = await ensureDemoUser({
    email: "neha.joshi@rami.local",
    employeeCode: "EMP-203",
    firstName: "Neha",
    lastName: "Joshi",
    roleId: fieldEmployeeRole.id,
    supervisorId: supPriya.id,
    phone: "+91 98980 77889",
    address: "9 Gotri Main Road, Vadodara, Gujarat 390021",
    bloodGroup: "O-",
    workLocationType: "HYBRID",
  });

  const empKabir = await ensureDemoUser({
    email: "kabir.mehta@rami.local",
    employeeCode: "EMP-204",
    firstName: "Kabir",
    lastName: "Mehta",
    roleId: fieldEmployeeRole.id,
    supervisorId: supPriya.id,
    phone: "+91 98980 99001",
    address: "305 Akota Towers, Vadodara, Gujarat 390020",
    bloodGroup: "A-",
    workLocationType: "REMOTE",
  });

  const teamEmployees = [empAarav, empVikram, empNeha, empKabir];
  const allWorkforce = [supRohan, supPriya, ...teamEmployees];

  // 3. Linked Employee PDF Documents
  for (const emp of [empAarav, empVikram, empNeha]) {
    const docs = [
      {
        category: "AADHAR_CARD" as const,
        fileName: `${emp.firstName}_Aadhar.pdf`,
        storageKey: `documents/${emp.id}/demo-aadhar.pdf`,
      },
      {
        category: "PAN_CARD" as const,
        fileName: `${emp.firstName}_PAN.pdf`,
        storageKey: `documents/${emp.id}/demo-pan.pdf`,
      },
      {
        category: "HEALTH_REPORT" as const,
        fileName: `${emp.firstName}_Health_Report.pdf`,
        storageKey: `documents/${emp.id}/demo-health.pdf`,
      },
    ];
    for (const d of docs) {
      await db
        .insert(employeeDocuments)
        .values({
          employeeId: emp.id,
          uploadedById: adminUser?.id ?? supRohan.id,
          category: d.category,
          fileName: d.fileName,
          storageKey: d.storageKey,
          mimeType: "application/pdf",
          fileSizeBytes: 245_760,
          version: 1,
          isLatest: true,
          notes: "Seeded onboarding PDF document",
        })
        .onConflictDoNothing({ target: employeeDocuments.storageKey });
    }
  }

  // 4. Office Geofences near Nandesari, Vadodara, Gujarat
  const existingGeofences = await db.select().from(officeGeofences);
  let plantAGeofence = existingGeofences.find(
    (g) => g.name === "Nandesari GIDC Plant A",
  );
  if (!plantAGeofence) {
    const [created] = await db
      .insert(officeGeofences)
      .values({
        name: "Nandesari GIDC Plant A",
        centerLat: 22.4125,
        centerLng: 73.0942,
        radiusMeters: 350,
        isActive: true,
        createdById: adminUser?.id ?? null,
      })
      .returning();
    plantAGeofence = created;
  }
  if (
    !existingGeofences.some(
      (g) => g.name === "Nandesari Chemical Zone Gate 2",
    )
  ) {
    await db.insert(officeGeofences).values({
      name: "Nandesari Chemical Zone Gate 2",
      centerLat: 22.4085,
      centerLng: 73.089,
      radiusMeters: 250,
      isActive: true,
      createdById: adminUser?.id ?? null,
    });
  }

  // 5. Shifts & Attendance Records (Today + Recent Days)
  const defaultShift = await db.query.shifts.findFirst({
    where: eq(shifts.isDefault, true),
  });
  const now = new Date();
  const dayMs = 86_400_000;
  const formatDate = (d: Date) => d.toISOString().slice(0, 10);
  const demoPhoto =
    "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMjAiIGhlaWdodD0iMTIwIj48cmVjdCB3aWR0aD0iMTIwIiBoZWlnaHQ9IjEyMCIgZmlsbD0iIzI1NjNlYiIvPjxjaXJjbGUgY3g9IjYwIiBjeT0iNDQiIHI9IjIwIiBmaWxsPSIjZmZmIi8+PHBhdGggZD0iTTI0IDEwNGMwLTIwIDE2LTM0IDM2LTM0czM2IDE0IDM2IDM0IiBmaWxsPSIjZmZmIi8+PC9zdmc+";

  const todayStr = formatDate(now);
  const yesterdayStr = formatDate(new Date(now.getTime() - dayMs));
  const twoDaysAgoStr = formatDate(new Date(now.getTime() - 2 * dayMs));

  const attendanceSeeds: Array<{
    userId: string;
    workDate: string;
    status: "PRESENT" | "LATE" | "HALF_DAY" | "ABSENT" | "LEAVE";
    leaveType?: "PAID_LEAVE" | "SICK_LEAVE" | "UNPAID_LEAVE" | null;
    workedMinutes: number;
    overriddenById?: string | null;
    auditReason?: string | null;
    notes?: string | null;
  }> = [
    {
      userId: supRohan.id,
      workDate: todayStr,
      status: "PRESENT",
      workedMinutes: 480,
      notes: "On-site at Nandesari Plant A",
    },
    {
      userId: supPriya.id,
      workDate: todayStr,
      status: "PRESENT",
      workedMinutes: 480,
      notes: "Vadodara Hub supervision",
    },
    {
      userId: empAarav.id,
      workDate: todayStr,
      status: "PRESENT",
      workedMinutes: 495,
      overriddenById: supRohan.id,
      auditReason: "Supervisor photo check-in",
      notes: "Checked in by Supervisor Rohan",
    },
    {
      userId: empVikram.id,
      workDate: todayStr,
      status: "LATE",
      workedMinutes: 430,
      overriddenById: supRohan.id,
      auditReason: "Supervisor photo check-in",
      notes: "Traffic near NH-48",
    },
    {
      userId: empNeha.id,
      workDate: todayStr,
      status: "HALF_DAY",
      workedMinutes: 240,
      notes: "Field client visit",
    },
    {
      userId: empKabir.id,
      workDate: todayStr,
      status: "LEAVE",
      leaveType: "PAID_LEAVE",
      workedMinutes: 0,
      notes: "Approved casual leave",
    },
    {
      userId: empAarav.id,
      workDate: yesterdayStr,
      status: "PRESENT",
      workedMinutes: 510,
    },
    {
      userId: empVikram.id,
      workDate: yesterdayStr,
      status: "PRESENT",
      workedMinutes: 480,
    },
    {
      userId: empNeha.id,
      workDate: twoDaysAgoStr,
      status: "ABSENT",
      workedMinutes: 0,
    },
  ];

  for (const att of attendanceSeeds) {
    await db
      .insert(attendanceRecords)
      .values({
        userId: att.userId,
        shiftId: defaultShift?.id ?? null,
        workDate: att.workDate,
        status: att.status,
        leaveType: att.leaveType ?? null,
        checkInAt:
          att.status === "ABSENT" || att.status === "LEAVE"
            ? null
            : new Date(`${att.workDate}T09:05:00.000Z`),
        checkOutAt:
          att.workedMinutes > 0
            ? new Date(`${att.workDate}T17:30:00.000Z`)
            : null,
        checkInLat: 22.4125,
        checkInLng: 73.0942,
        selfieDataUrl:
          att.status === "ABSENT" || att.status === "LEAVE" ? null : demoPhoto,
        geofenceId: plantAGeofence?.id ?? null,
        geofenceDistanceMeters: 42,
        withinGeofence: true,
        workedMinutes: att.workedMinutes,
        overriddenById: att.overriddenById ?? null,
        auditReason: att.auditReason ?? null,
        notes: att.notes ?? null,
      })
      .onConflictDoNothing({
        target: [attendanceRecords.userId, attendanceRecords.workDate],
      });
  }

  // 6. Live Field Telemetry around Nandesari, Vadodara, Gujarat
  const telemetrySeeds = [
    {
      employeeId: supRohan.id,
      lat: 22.4126,
      lng: 73.0944,
      status: "ONLINE_TRACKING" as const,
      minutesAgo: 1,
    },
    {
      employeeId: empAarav.id,
      lat: 22.4112,
      lng: 73.0928,
      status: "ONLINE_TRACKING" as const,
      minutesAgo: 2,
    },
    {
      employeeId: empVikram.id,
      lat: 22.4088,
      lng: 73.0896,
      status: "ONLINE_TRACKING" as const,
      minutesAgo: 3,
    },
    {
      employeeId: empNeha.id,
      lat: 22.4148,
      lng: 73.0965,
      status: "STALE" as const,
      minutesAgo: 12,
    },
  ];

  for (const t of telemetrySeeds) {
    const pingTime = new Date(now.getTime() - t.minutesAgo * 60_000);
    await db
      .insert(employeeTrackingStatus)
      .values({
        employeeId: t.employeeId,
        status: t.status,
        isRevoked: false,
        lastPingAt: pingTime,
        lastLat: t.lat,
        lastLng: t.lng,
        lastAccuracy: 12,
      })
      .onConflictDoUpdate({
        target: employeeTrackingStatus.employeeId,
        set: {
          status: t.status,
          lastPingAt: pingTime,
          lastLat: t.lat,
          lastLng: t.lng,
          lastAccuracy: 12,
        },
      });

    await db
      .insert(employeeLocations)
      .values({
        employeeId: t.employeeId,
        clientPingId: `demo-nandesari-${t.employeeId.slice(0, 8)}-1`,
        lat: t.lat,
        lng: t.lng,
        accuracy: 12,
        source: "seed",
        recordedAt: pingTime,
      })
      .onConflictDoNothing({
        target: [
          employeeLocations.employeeId,
          employeeLocations.clientPingId,
        ],
      });
  }

  // 7. CRM Customers, Leads & Deals
  const existingCustomers = await db.select().from(customers);
  let custApex = existingCustomers.find(
    (c) => c.companyName === "Apex Infra Builders Pvt Ltd",
  );
  if (!custApex) {
    const [c] = await db
      .insert(customers)
      .values({
        firstName: "Suresh",
        lastName: "Patel",
        fullName: "Suresh Patel",
        companyName: "Apex Infra Builders Pvt Ltd",
        companyEmail: "accounts@apexinfra.in",
        companyAddress: "Plot 108, GIDC Nandesari, Vadodara, Gujarat",
        pincode: "391340",
        gstNumber: "24AABCA1234D1Z5",
        panNumber: "AABCA1234D",
        email: "suresh@apexinfra.in",
        phone: "+91 98251 33445",
        assignedToId: empAarav.id,
        createdById: adminUser?.id ?? null,
      })
      .returning();
    custApex = c;
  }

  let custGujaratChem = existingCustomers.find(
    (c) => c.companyName === "Gujarat Specialty Chemicals",
  );
  if (!custGujaratChem) {
    const [c] = await db
      .insert(customers)
      .values({
        firstName: "Meera",
        lastName: "Deshmukh",
        fullName: "Meera Deshmukh",
        companyName: "Gujarat Specialty Chemicals",
        companyEmail: "procurement@gujchem.co.in",
        companyAddress: "Phase II, Nandesari Chemical Zone, Vadodara",
        pincode: "391340",
        gstNumber: "24AAACG7788E1Z2",
        panNumber: "AAACG7788E",
        email: "meera@gujchem.co.in",
        phone: "+91 98251 77880",
        assignedToId: empNeha.id,
        createdById: adminUser?.id ?? null,
      })
      .returning();
    custGujaratChem = c;
  }

  const stageRows = await db.select().from(crmPipelineStages);
  const stageByCode = new Map(stageRows.map((s) => [s.code, s.id]));
  const existingLeads = await db.select().from(leads);
  if (existingLeads.length === 0) {
    const leadSeeds = [
      {
        fullName: "Kiran Solanki",
        companyName: "Vadodara Polymer Works",
        email: "kiran@vadodarapolymer.in",
        phone: "+91 98791 11220",
        stageCode: "NEW",
        estimatedValueMinor: 450_000,
        assignedToId: empAarav.id,
      },
      {
        fullName: "Hetal Joshi",
        companyName: "Baroda Agro Chem",
        email: "hetal@barodaagro.in",
        phone: "+91 98791 22331",
        stageCode: "CONTACTED",
        estimatedValueMinor: 780_000,
        assignedToId: empVikram.id,
      },
      {
        fullName: "Nikhil Rana",
        companyName: "Nandesari Metal Alloys",
        email: "nikhil@nandesarialloys.com",
        phone: "+91 98791 33442",
        stageCode: "QUALIFIED",
        estimatedValueMinor: 1_250_000,
        assignedToId: empNeha.id,
      },
      {
        fullName: "Devanshi Shah",
        companyName: "Western Industrial Supply",
        email: "devanshi@westernsupply.in",
        phone: "+91 98791 44553",
        stageCode: "PROPOSAL",
        estimatedValueMinor: 1_900_000,
        assignedToId: empAarav.id,
      },
      {
        fullName: "Rajeshwari Trivedi",
        companyName: "Sardar Logistics Park",
        email: "rajeshwari@sardarlogistics.in",
        phone: "+91 98791 55664",
        stageCode: "WON",
        estimatedValueMinor: 2_400_000,
        assignedToId: empAarav.id,
      },
    ];

    for (const l of leadSeeds) {
      const stageId = stageByCode.get(l.stageCode);
      if (!stageId) continue;
      const [createdLead] = await db
        .insert(leads)
        .values({
          fullName: l.fullName,
          companyName: l.companyName,
          email: l.email,
          phone: l.phone,
          stageId,
          estimatedValueMinor: l.estimatedValueMinor,
          assignedToId: l.assignedToId,
          createdById: supRohan.id,
          source: "Field Visit",
        })
        .returning();
      if (createdLead) {
        await db.insert(crmInteractions).values({
          leadId: createdLead.id,
          customerId: custApex?.id ?? null,
          type: "VISIT",
          summary: `Initial site visit & requirement discovery with ${l.companyName}`,
          createdById: l.assignedToId,
        });
      }
    }
  }

  let wonDeal = (await db.select().from(crmDeals))[0];
  if (!wonDeal && custApex) {
    const [d] = await db
      .insert(crmDeals)
      .values({
        customerId: custApex.id,
        title: "Annual Plant A Material Supply Contract",
        dealValueMinor: 2_500_000,
        status: "WON",
        attributedEmployeeId: empAarav.id,
        createdById: supRohan.id,
        wonAt: new Date(now.getTime() - 10 * dayMs),
      })
      .returning();
    wonDeal = d;
  }

  // 8. Fleet Vehicles, Assignments, Odometer & Fuel Logs
  const existingVehicles = await db.select().from(vehicles);
  if (existingVehicles.length === 0) {
    const [v1] = await db
      .insert(vehicles)
      .values({
        plateNumber: "GJ-06-AB-4120",
        model: "Tata Ace Gold Diesel",
        fuelType: "DIESEL",
        tankCapacityLiters: 40,
        currentOdometerKm: 18_420,
        status: "ACTIVE",
        notes: "Nandesari Plant A delivery utility",
      })
      .returning();

    const [v2] = await db
      .insert(vehicles)
      .values({
        plateNumber: "GJ-06-CD-8891",
        model: "Mahindra Bolero Pik-Up",
        fuelType: "DIESEL",
        tankCapacityLiters: 55,
        currentOdometerKm: 32_150,
        status: "ACTIVE",
        notes: "Vadodara regional logistics",
      })
      .returning();

    if (v1) {
      await db.insert(vehicleAssignments).values({
        vehicleId: v1.id,
        employeeId: empAarav.id,
        assignedById: supRohan.id,
        startOdometerKm: 18_100,
        notes: "Assigned for Nandesari site deliveries",
      });
      await db.insert(odometerLogs).values({
        vehicleId: v1.id,
        employeeId: empAarav.id,
        loggedById: empAarav.id,
        startOdometerKm: 18_100,
        endOdometerKm: 18_420,
        distanceKm: 320,
        tripPurpose: "Nandesari GIDC Plant A -> Makarpura Client Delivery",
      });
      await db.insert(fuelLogs).values({
        vehicleId: v1.id,
        employeeId: empAarav.id,
        loggedById: empAarav.id,
        odometerKm: 18_420,
        litersMl: 28_500,
        totalCostMinor: 265_000,
        isFullTank: true,
        notes: "IndianOil Nandesari Highway Pump",
      });
    }

    if (v2) {
      await db.insert(vehicleAssignments).values({
        vehicleId: v2.id,
        employeeId: empVikram.id,
        assignedById: supRohan.id,
        startOdometerKm: 31_900,
      });
      await db.insert(odometerLogs).values({
        vehicleId: v2.id,
        employeeId: empVikram.id,
        loggedById: empVikram.id,
        startOdometerKm: 31_900,
        endOdometerKm: 32_150,
        distanceKm: 250,
        tripPurpose: "Nandesari Chemical Zone Gate 2 -> Ankleshwar Pickup",
      });
      await db.insert(fuelLogs).values({
        vehicleId: v2.id,
        employeeId: empVikram.id,
        loggedById: empVikram.id,
        odometerKm: 32_150,
        litersMl: 35_000,
        totalCostMinor: 325_500,
        isFullTank: true,
      });
    }
  }

  // 9. System Settings, Loans, Shares & Payroll Run
  const existingSettings = await db.select().from(systemSettings);
  if (existingSettings.length === 0) {
    await db.insert(systemSettings).values({
      companyName: "Rami Operations (Nandesari)",
      currencyCode: "INR",
      currencySymbol: "₹",
      defaultPayType: "MONTHLY",
      defaultStandardDeductionMinor: 150_000,
      autoDeductLoansInPayroll: true,
      loanDeductionMode: "SCHEDULED_EMI",
      defaultGraceMinutes: 15,
      defaultGeofenceRadiusMeters: 300,
      defaultBillOverdueDays: 30,
      updatedById: adminUser?.id ?? null,
    });
  } else if (existingSettings[0] && existingSettings[0].currencyCode !== "INR") {
    await db
      .update(systemSettings)
      .set({
        currencyCode: "INR",
        currencySymbol: "₹",
        updatedAt: now,
      })
      .where(eq(systemSettings.id, existingSettings[0].id));
  }

  const currentPeriod = todayStr.slice(0, 7);
  for (const emp of allWorkforce) {
    await db
      .insert(salaryStructures)
      .values({
        employeeId: emp.id,
        payType: "MONTHLY",
        baseAmountMinor: emp.roleId === supervisorRole.id ? 4_500_000 : 2_800_000,
        standardDeductionMinor: 150_000,
        updatedById: adminUser?.id ?? null,
      })
      .onConflictDoNothing({ target: salaryStructures.employeeId });
  }

  const existingLoans = await db.select().from(employeeLoans);
  const ensureSeedLoan = async (loanSeed: {
    employeeId: string;
    loanType: "LOAN" | "ADVANCE";
    principalMinor: number;
    scheduledEmiMinor: number;
    remainingBalanceMinor: number;
    startPeriod: string;
    status: "ACTIVE" | "PAUSED" | "PAID_OFF" | "CANCELLED";
    notes: string;
    entries: Array<{
      entryType: "DISBURSEMENT" | "PAYROLL_EMI" | "MANUAL_REPAYMENT" | "ADJUSTMENT";
      amountMinor: number;
      balanceAfterMinor: number;
      reason: string;
    }>;
  }) => {
    const alreadyExists = existingLoans.some(
      (l) => l.employeeId === loanSeed.employeeId && l.notes === loanSeed.notes,
    );
    if (alreadyExists) return;

    const [createdLoan] = await db
      .insert(employeeLoans)
      .values({
        employeeId: loanSeed.employeeId,
        issuedById: adminUser?.id ?? null,
        loanType: loanSeed.loanType,
        principalMinor: loanSeed.principalMinor,
        scheduledEmiMinor: loanSeed.scheduledEmiMinor,
        remainingBalanceMinor: loanSeed.remainingBalanceMinor,
        startPeriod: loanSeed.startPeriod,
        status: loanSeed.status,
        notes: loanSeed.notes,
      })
      .returning();

    if (createdLoan) {
      for (const entry of loanSeed.entries) {
        await db.insert(loanLedgerEntries).values({
          loanId: createdLoan.id,
          actorId: adminUser?.id ?? null,
          entryType: entry.entryType,
          amountMinor: entry.amountMinor,
          balanceAfterMinor: entry.balanceAfterMinor,
          reason: entry.reason,
        });
      }
    }
  };

  await ensureSeedLoan({
    employeeId: empAarav.id,
    loanType: "LOAN",
    principalMinor: 3_000_000,
    scheduledEmiMinor: 500_000,
    remainingBalanceMinor: 2_000_000,
    startPeriod: currentPeriod,
    status: "ACTIVE",
    notes: "Two-wheeler & relocation loan (EMI auto-deducted)",
    entries: [
      {
        entryType: "DISBURSEMENT",
        amountMinor: 3_000_000,
        balanceAfterMinor: 3_000_000,
        reason: "Initial loan disbursement",
      },
      {
        entryType: "MANUAL_REPAYMENT",
        amountMinor: 1_000_000,
        balanceAfterMinor: 2_000_000,
        reason: "Initial NEFT installment received",
      },
    ],
  });

  await ensureSeedLoan({
    employeeId: empNeha.id,
    loanType: "LOAN",
    principalMinor: 2_500_000,
    scheduledEmiMinor: 500_000,
    remainingBalanceMinor: 2_500_000,
    startPeriod: currentPeriod,
    status: "ACTIVE",
    notes: "Not paid yet — freshly disbursed equipment loan",
    entries: [
      {
        entryType: "DISBURSEMENT",
        amountMinor: 2_500_000,
        balanceAfterMinor: 2_500_000,
        reason: "Disbursed via bank transfer",
      },
    ],
  });

  await ensureSeedLoan({
    employeeId: empKabir.id,
    loanType: "LOAN",
    principalMinor: 4_000_000,
    scheduledEmiMinor: 800_000,
    remainingBalanceMinor: 4_000_000,
    startPeriod: "2026-10",
    status: "ACTIVE",
    notes: "Overdue — 2 EMI installments pending from 2026-10",
    entries: [
      {
        entryType: "DISBURSEMENT",
        amountMinor: 4_000_000,
        balanceAfterMinor: 4_000_000,
        reason: "Emergency personal loan disbursed",
      },
    ],
  });

  await ensureSeedLoan({
    employeeId: supPriya.id,
    loanType: "ADVANCE",
    principalMinor: 5_000_000,
    scheduledEmiMinor: 1_000_000,
    remainingBalanceMinor: 2_500_000,
    startPeriod: "2026-10",
    status: "ACTIVE",
    notes: "Half paid — 50% settled via EMI & UPI",
    entries: [
      {
        entryType: "DISBURSEMENT",
        amountMinor: 5_000_000,
        balanceAfterMinor: 5_000_000,
        reason: "Salary advance disbursed",
      },
      {
        entryType: "PAYROLL_EMI",
        amountMinor: 1_000_000,
        balanceAfterMinor: 4_000_000,
        reason: "Payroll EMI deduction",
      },
      {
        entryType: "MANUAL_REPAYMENT",
        amountMinor: 1_500_000,
        balanceAfterMinor: 2_500_000,
        reason: "UPI transfer UTR-998124",
      },
    ],
  });

  await ensureSeedLoan({
    employeeId: empVikram.id,
    loanType: "ADVANCE",
    principalMinor: 1_000_000,
    scheduledEmiMinor: 500_000,
    remainingBalanceMinor: 0,
    startPeriod: "2026-10",
    status: "PAID_OFF",
    notes: "Full paid — Festival salary advance (settled)",
    entries: [
      {
        entryType: "DISBURSEMENT",
        amountMinor: 1_000_000,
        balanceAfterMinor: 1_000_000,
        reason: "Festival advance disbursed",
      },
      {
        entryType: "PAYROLL_EMI",
        amountMinor: 500_000,
        balanceAfterMinor: 500_000,
        reason: "Payroll EMI deduction",
      },
      {
        entryType: "MANUAL_REPAYMENT",
        amountMinor: 500_000,
        balanceAfterMinor: 0,
        reason: "Final settlement received",
      },
    ],
  });

  const existingRules = await db.select().from(shareRules);
  if (existingRules.length === 0) {
    const [rule] = await db
      .insert(shareRules)
      .values({
        employeeId: empAarav.id,
        name: "Field Sales Commission (5%)",
        ruleType: "DEAL_COMMISSION",
        rateBps: 500,
        isActive: true,
        createdById: adminUser?.id ?? null,
      })
      .returning();

    if (rule && wonDeal) {
      await db
        .insert(shareLedger)
        .values({
          employeeId: empAarav.id,
          dealId: wonDeal.id,
          ruleId: rule.id,
          basisAmountMinor: wonDeal.dealValueMinor,
          rateBps: 500,
          shareAmountMinor: 125_000,
          status: "APPROVED",
          description: "5% share on Annual Plant A Material Supply Contract",
          approvedById: adminUser?.id ?? null,
          approvedAt: now,
        })
        .onConflictDoNothing({
          target: [shareLedger.dealId, shareLedger.employeeId],
        });
    }
  }

  const existingRuns = await db.select().from(payrollRuns);
  if (existingRuns.length === 0) {
    const [run] = await db
      .insert(payrollRuns)
      .values({
        period: currentPeriod,
        status: "FINALIZED",
        employeeCount: 3,
        totalGrossMinor: 10_225_000,
        totalNetMinor: 9_275_000,
        createdById: adminUser?.id ?? null,
        finalizedById: adminUser?.id ?? null,
        finalizedAt: now,
      })
      .returning();

    if (run) {
      await db.insert(payslips).values([
        {
          payrollRunId: run.id,
          employeeId: supRohan.id,
          employeeNameSnapshot: supRohan.fullName,
          employeeCodeSnapshot: supRohan.employeeCode,
          period: currentPeriod,
          payType: "MONTHLY",
          workedDays: 24,
          absentDays: 0,
          baseSalaryMinor: 4_500_000,
          sharesMinor: 0,
          grossPayMinor: 4_500_000,
          standardDeductionMinor: 150_000,
          loanDeductionMinor: 0,
          netPayMinor: 4_350_000,
          breakdown: {
            basePayMinor: 4_500_000,
            sharesMinor: 0,
            standardDeductionMinor: 150_000,
            loanDeductions: [],
            shareEntryIds: [],
          },
        },
        {
          payrollRunId: run.id,
          employeeId: empAarav.id,
          employeeNameSnapshot: empAarav.fullName,
          employeeCodeSnapshot: empAarav.employeeCode,
          period: currentPeriod,
          payType: "MONTHLY",
          workedDays: 23,
          absentDays: 0,
          baseSalaryMinor: 2_800_000,
          sharesMinor: 125_000,
          grossPayMinor: 2_925_000,
          standardDeductionMinor: 150_000,
          loanDeductionMinor: 500_000,
          netPayMinor: 2_275_000,
          breakdown: {
            basePayMinor: 2_800_000,
            sharesMinor: 125_000,
            standardDeductionMinor: 150_000,
            loanDeductions: [],
            shareEntryIds: [],
          },
        },
        {
          payrollRunId: run.id,
          employeeId: empVikram.id,
          employeeNameSnapshot: empVikram.fullName,
          employeeCodeSnapshot: empVikram.employeeCode,
          period: currentPeriod,
          payType: "MONTHLY",
          workedDays: 22,
          absentDays: 1,
          baseSalaryMinor: 2_800_000,
          sharesMinor: 0,
          grossPayMinor: 2_800_000,
          standardDeductionMinor: 150_000,
          loanDeductionMinor: 0,
          netPayMinor: 2_650_000,
          breakdown: {
            basePayMinor: 2_800_000,
            sharesMinor: 0,
            standardDeductionMinor: 150_000,
            loanDeductions: [],
            shareEntryIds: [],
          },
        },
      ]);
    }
  }

  // 10. Bills (Receivable + Payable: Full Paid, Half Paid, Open, Overdue) & Materials
  const demoBills = [
    {
      externalBillId: "DEMO-REC-PAID-001",
      billType: "RECEIVABLE" as const,
      billNumber: "INV-2026-101",
      customerId: custApex?.id ?? null,
      customerName: "Apex Infra Builders Pvt Ltd",
      partyGstin: "24AABCA1234D1Z5",
      amountMinor: 1_200_000,
      paidAmountMinor: 1_200_000,
      issuedAt: new Date(now.getTime() - 18 * dayMs),
      dueAt: new Date(now.getTime() + 12 * dayMs),
      status: "PAID" as const,
      source: "LIVEKEEPING",
      notes: "Full paid customer bill",
      material: {
        materialName: "TMT Steel Bars 12mm",
        skuOrHsn: "7214",
        unit: "KG",
        quantity: 120,
        unitPriceMinor: 8500,
        taxMinor: 180_000,
      },
    },
    {
      externalBillId: "DEMO-REC-HALF-002",
      billType: "RECEIVABLE" as const,
      billNumber: "INV-2026-102",
      customerId: custGujaratChem?.id ?? null,
      customerName: "Gujarat Specialty Chemicals",
      partyGstin: "24AAACG7788E1Z2",
      amountMinor: 1_000_000,
      paidAmountMinor: 500_000,
      issuedAt: new Date(now.getTime() - 12 * dayMs),
      dueAt: new Date(now.getTime() + 18 * dayMs),
      status: "PARTIAL" as const,
      source: "LIVEKEEPING",
      notes: "Half-paid customer invoice",
      material: {
        materialName: "HDPE Chemical Drums 200L",
        skuOrHsn: "3923",
        unit: "PCS",
        quantity: 80,
        unitPriceMinor: 10_500,
        taxMinor: 160_000,
      },
    },
    {
      externalBillId: "DEMO-REC-OVERDUE-003",
      billType: "RECEIVABLE" as const,
      billNumber: "INV-2026-089",
      customerId: custApex?.id ?? null,
      customerName: "Apex Infra Builders Pvt Ltd",
      partyGstin: "24AABCA1234D1Z5",
      amountMinor: 1_450_000,
      paidAmountMinor: 0,
      issuedAt: new Date(now.getTime() - 39 * dayMs),
      dueAt: new Date(now.getTime() - 9 * dayMs),
      status: "OVERDUE" as const,
      source: "LIVEKEEPING",
      notes: "Overdue customer bill (>30 days)",
      material: {
        materialName: "Portland Cement 50kg",
        skuOrHsn: "2523",
        unit: "BAG",
        quantity: 300,
        unitPriceMinor: 4200,
        taxMinor: 190_000,
      },
    },
    {
      externalBillId: "DEMO-PAY-PAID-201",
      billType: "PAYABLE" as const,
      billNumber: "PUR-2026-201",
      customerId: null,
      customerName: "Bharat Steel Traders",
      partyGstin: "24AAACB9988F1Z9",
      amountMinor: 800_000,
      paidAmountMinor: 800_000,
      issuedAt: new Date(now.getTime() - 15 * dayMs),
      dueAt: new Date(now.getTime() + 15 * dayMs),
      status: "PAID" as const,
      source: "LIVEKEEPING",
      notes: "Full paid vendor payable bill",
      material: {
        materialName: "Raw Mild Steel Coils",
        skuOrHsn: "7208",
        unit: "KG",
        quantity: 100,
        unitPriceMinor: 6800,
        taxMinor: 120_000,
      },
    },
    {
      externalBillId: "DEMO-PAY-HALF-202",
      billType: "PAYABLE" as const,
      billNumber: "PUR-2026-202",
      customerId: null,
      customerName: "Narmada Solvents & Polymers",
      partyGstin: "24AAACN3344H1Z4",
      amountMinor: 900_000,
      paidAmountMinor: 450_000,
      issuedAt: new Date(now.getTime() - 8 * dayMs),
      dueAt: new Date(now.getTime() + 22 * dayMs),
      status: "PARTIAL" as const,
      source: "LIVEKEEPING",
      notes: "Half-paid vendor payable bill",
      material: {
        materialName: "Industrial Polymer Resin",
        skuOrHsn: "3901",
        unit: "KG",
        quantity: 90,
        unitPriceMinor: 8500,
        taxMinor: 135_000,
      },
    },
    {
      externalBillId: "DEMO-PAY-OVERDUE-203",
      billType: "PAYABLE" as const,
      billNumber: "PUR-2026-188",
      customerId: null,
      customerName: "Shree Cement Distributors",
      partyGstin: "24AAACS4422G1Z1",
      amountMinor: 620_000,
      paidAmountMinor: 0,
      issuedAt: new Date(now.getTime() - 36 * dayMs),
      dueAt: new Date(now.getTime() - 6 * dayMs),
      status: "OVERDUE" as const,
      source: "LIVEKEEPING",
      notes: "Overdue vendor payable bill (>30 days)",
      material: {
        materialName: "Bulk Clinker Cement",
        skuOrHsn: "2523",
        unit: "BAG",
        quantity: 160,
        unitPriceMinor: 3300,
        taxMinor: 92_000,
      },
    },
  ];

  for (const b of demoBills) {
    const existingBill = await db.query.bills.findFirst({
      where: eq(bills.externalBillId, b.externalBillId),
    });
    if (existingBill) continue;

    const [createdBill] = await db
      .insert(bills)
      .values({
        externalBillId: b.externalBillId,
        billType: b.billType,
        billNumber: b.billNumber,
        customerId: b.customerId,
        customerName: b.customerName,
        partyGstin: b.partyGstin,
        amountMinor: b.amountMinor,
        paidAmountMinor: b.paidAmountMinor,
        issuedAt: b.issuedAt,
        dueAt: b.dueAt,
        status: b.status,
        source: b.source,
        lastSyncedAt: now,
        notes: b.notes,
        createdById: adminUser?.id ?? null,
      })
      .returning();

    if (createdBill) {
      if (b.paidAmountMinor > 0) {
        await db.insert(billPayments).values({
          billId: createdBill.id,
          amountMinor: b.paidAmountMinor,
          paymentMethod: "BANK_TRANSFER",
          referenceNumber: `NEFT-${b.billNumber}`,
          receivedAt: new Date(b.issuedAt.getTime() + 3 * dayMs),
          recordedById: adminUser?.id ?? null,
          notes:
            b.paidAmountMinor >= b.amountMinor
              ? "Full settlement"
              : "50% partial payment",
        });
      }

      await db.insert(materialTransactions).values({
        billId: createdBill.id,
        transactionType: b.billType === "PAYABLE" ? "BOUGHT" : "SOLD",
        materialName: b.material.materialName,
        skuOrHsn: b.material.skuOrHsn,
        unit: b.material.unit,
        quantity: b.material.quantity,
        unitPriceMinor: b.material.unitPriceMinor,
        taxMinor: b.material.taxMinor,
        totalMinor:
          Math.round(b.material.quantity * b.material.unitPriceMinor) +
          b.material.taxMinor,
        partyName: b.customerName,
        source: "LIVEKEEPING",
        transactedAt: b.issuedAt,
        notes: `Synced with ${b.billNumber}`,
        createdById: adminUser?.id ?? null,
      });
    }
  }

  console.log(
    "Seeded comprehensive demo data (Admin -> Supervisors -> Team, Nandesari telemetry, CRM, Fleet, Loans, Payroll, Bills & Materials).",
  );
  console.log("Seed complete.");
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});

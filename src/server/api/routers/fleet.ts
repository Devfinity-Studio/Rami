import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import { db } from "@/server/db";
import {
  VEHICLE_FUEL_TYPES,
  VEHICLE_STATUSES,
  fuelLogs,
  odometerLogs,
  users,
  vehicleAssignments,
  vehicles,
} from "@/server/db/schema";
import {
  calculateFuelEfficiency,
  validateOdometerReading,
} from "@/server/lib/fleet-calc";
import { recordAuditEvent } from "@/server/services/audit";

export const fleetRouter = createTRPCRouter({
  listVehicles: permissionProcedure("fleet", "view").query(async ({ ctx }) => {
    const allVehicles = await db
      .select()
      .from(vehicles)
      .orderBy(desc(vehicles.updatedAt));

    const activeAssignments = await db
      .select({
        id: vehicleAssignments.id,
        vehicleId: vehicleAssignments.vehicleId,
        employeeId: vehicleAssignments.employeeId,
        employeeName: users.fullName,
        assignedAt: vehicleAssignments.assignedAt,
      })
      .from(vehicleAssignments)
      .innerJoin(users, eq(vehicleAssignments.employeeId, users.id))
      .where(isNull(vehicleAssignments.returnedAt));

    const assignmentByVehicle = new Map(
      activeAssignments.map((a) => [a.vehicleId, a]),
    );

    const enriched = allVehicles.map((v) => ({
      ...v,
      activeAssignment: assignmentByVehicle.get(v.id) ?? null,
    }));

    if (ctx.scope === "own") {
      return enriched.filter(
        (v) => v.activeAssignment?.employeeId === ctx.user.id,
      );
    }

    return enriched;
  }),

  upsertVehicle: permissionProcedure("fleet", "edit")
    .input(
      z.object({
        id: z.string().uuid().optional(),
        plateNumber: z.string().trim().min(2).max(32),
        model: z.string().trim().min(1).max(120),
        fuelType: z.enum(VEHICLE_FUEL_TYPES).default("PETROL"),
        tankCapacityLiters: z.number().int().positive().max(2000).default(50),
        currentOdometerKm: z.number().int().nonnegative().default(0),
        status: z.enum(VEHICLE_STATUSES).default("ACTIVE"),
        notes: z.string().trim().max(1000).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.scope !== "all") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only fleet administrators can manage the vehicle registry.",
        });
      }

      const normalizedPlate = input.plateNumber.toUpperCase();
      let vehicle;

      if (input.id) {
        const [updated] = await db
          .update(vehicles)
          .set({
            plateNumber: normalizedPlate,
            model: input.model,
            fuelType: input.fuelType,
            tankCapacityLiters: input.tankCapacityLiters,
            currentOdometerKm: input.currentOdometerKm,
            status: input.status,
            notes: input.notes || null,
            updatedAt: new Date(),
          })
          .where(eq(vehicles.id, input.id))
          .returning();
        vehicle = updated;
      } else {
        const [inserted] = await db
          .insert(vehicles)
          .values({
            plateNumber: normalizedPlate,
            model: input.model,
            fuelType: input.fuelType,
            tankCapacityLiters: input.tankCapacityLiters,
            currentOdometerKm: input.currentOdometerKm,
            status: input.status,
            notes: input.notes || null,
          })
          .returning();
        vehicle = inserted;
      }

      if (!vehicle) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Vehicle not found.",
        });
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "FLEET_VEHICLE_UPSERTED",
        targetType: "vehicle",
        targetId: vehicle.id,
        summary: `Upserted vehicle ${vehicle.plateNumber} (${vehicle.model})`,
        metadata: {
          plateNumber: vehicle.plateNumber,
          status: vehicle.status,
          fuelType: vehicle.fuelType,
        },
      });

      return vehicle;
    }),

  listAssignments: permissionProcedure("fleet", "view")
    .input(
      z
        .object({
          vehicleId: z.string().uuid().optional(),
          activeOnly: z.boolean().default(false),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const filters = [];
      if (ctx.scope === "own") {
        filters.push(eq(vehicleAssignments.employeeId, ctx.user.id));
      }
      if (input?.vehicleId) {
        filters.push(eq(vehicleAssignments.vehicleId, input.vehicleId));
      }
      if (input?.activeOnly) {
        filters.push(isNull(vehicleAssignments.returnedAt));
      }

      return db
        .select({
          id: vehicleAssignments.id,
          vehicleId: vehicleAssignments.vehicleId,
          plateNumber: vehicles.plateNumber,
          vehicleModel: vehicles.model,
          employeeId: vehicleAssignments.employeeId,
          employeeName: users.fullName,
          assignedAt: vehicleAssignments.assignedAt,
          returnedAt: vehicleAssignments.returnedAt,
          startOdometerKm: vehicleAssignments.startOdometerKm,
          endOdometerKm: vehicleAssignments.endOdometerKm,
          notes: vehicleAssignments.notes,
        })
        .from(vehicleAssignments)
        .innerJoin(vehicles, eq(vehicleAssignments.vehicleId, vehicles.id))
        .innerJoin(users, eq(vehicleAssignments.employeeId, users.id))
        .where(filters.length > 0 ? and(...filters) : undefined)
        .orderBy(desc(vehicleAssignments.assignedAt));
    }),

  assignVehicle: permissionProcedure("fleet", "create")
    .input(
      z.object({
        vehicleId: z.string().uuid(),
        employeeId: z.string().uuid(),
        startOdometerKm: z.number().int().nonnegative().optional(),
        notes: z.string().trim().max(500).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.scope !== "all") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only fleet administrators can assign vehicles.",
        });
      }

      const [vehicle] = await db
        .select()
        .from(vehicles)
        .where(eq(vehicles.id, input.vehicleId))
        .limit(1);

      if (!vehicle) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Vehicle not found.",
        });
      }

      const [existingActive] = await db
        .select()
        .from(vehicleAssignments)
        .where(
          and(
            eq(vehicleAssignments.vehicleId, input.vehicleId),
            isNull(vehicleAssignments.returnedAt),
          ),
        )
        .limit(1);

      if (existingActive) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Vehicle is already assigned. Return it before reassigning.",
        });
      }

      const startKm = input.startOdometerKm ?? vehicle.currentOdometerKm;

      const [assignment] = await db
        .insert(vehicleAssignments)
        .values({
          vehicleId: input.vehicleId,
          employeeId: input.employeeId,
          assignedById: ctx.user.id,
          startOdometerKm: startKm,
          notes: input.notes || null,
        })
        .returning();

      if (!assignment) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to assign vehicle.",
        });
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "FLEET_VEHICLE_ASSIGNED",
        targetType: "vehicle_assignment",
        targetId: assignment.id,
        summary: `Assigned vehicle ${vehicle.plateNumber} to employee ${input.employeeId}`,
        metadata: {
          vehicleId: vehicle.id,
          employeeId: input.employeeId,
          startOdometerKm: startKm,
        },
      });

      return assignment;
    }),

  returnVehicle: permissionProcedure("fleet", "edit")
    .input(
      z.object({
        assignmentId: z.string().uuid(),
        endOdometerKm: z.number().int().nonnegative(),
        notes: z.string().trim().max(500).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.scope !== "all") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only fleet administrators can record vehicle returns.",
        });
      }

      const [existing] = await db
        .select()
        .from(vehicleAssignments)
        .where(eq(vehicleAssignments.id, input.assignmentId))
        .limit(1);

      if (!existing) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Vehicle assignment not found.",
        });
      }

      if (existing.returnedAt) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Vehicle assignment has already been returned.",
        });
      }

      if (input.endOdometerKm < existing.startOdometerKm) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Return odometer cannot be less than start odometer.",
        });
      }

      const now = new Date();
      const [updated] = await db.transaction(async (tx) => {
        const res = await tx
          .update(vehicleAssignments)
          .set({
            returnedAt: now,
            endOdometerKm: input.endOdometerKm,
            notes: input.notes ?? existing.notes,
          })
          .where(eq(vehicleAssignments.id, existing.id))
          .returning();

        await tx
          .update(vehicles)
          .set({
            currentOdometerKm: input.endOdometerKm,
            updatedAt: now,
          })
          .where(eq(vehicles.id, existing.vehicleId));

        return res;
      });

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "FLEET_VEHICLE_RETURNED",
        targetType: "vehicle_assignment",
        targetId: existing.id,
        summary: `Returned vehicle assignment ${existing.id} at ${input.endOdometerKm} km`,
        metadata: {
          vehicleId: existing.vehicleId,
          endOdometerKm: input.endOdometerKm,
        },
      });

      return updated;
    }),

  listOdometerLogs: permissionProcedure("fleet", "view")
    .input(
      z
        .object({
          vehicleId: z.string().uuid().optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const filters = [];
      if (ctx.scope === "own") {
        filters.push(eq(odometerLogs.employeeId, ctx.user.id));
      }
      if (input?.vehicleId) {
        filters.push(eq(odometerLogs.vehicleId, input.vehicleId));
      }

      return db
        .select({
          id: odometerLogs.id,
          vehicleId: odometerLogs.vehicleId,
          plateNumber: vehicles.plateNumber,
          vehicleModel: vehicles.model,
          employeeId: odometerLogs.employeeId,
          employeeName: users.fullName,
          startOdometerKm: odometerLogs.startOdometerKm,
          endOdometerKm: odometerLogs.endOdometerKm,
          distanceKm: odometerLogs.distanceKm,
          hasGap: odometerLogs.hasGap,
          gapKm: odometerLogs.gapKm,
          tripPurpose: odometerLogs.tripPurpose,
          loggedAt: odometerLogs.loggedAt,
        })
        .from(odometerLogs)
        .innerJoin(vehicles, eq(odometerLogs.vehicleId, vehicles.id))
        .innerJoin(users, eq(odometerLogs.employeeId, users.id))
        .where(filters.length > 0 ? and(...filters) : undefined)
        .orderBy(desc(odometerLogs.loggedAt));
    }),

  logOdometer: permissionProcedure("fleet", "create")
    .input(
      z.object({
        vehicleId: z.string().uuid(),
        employeeId: z.string().uuid().optional(),
        startOdometerKm: z.number().int().nonnegative(),
        endOdometerKm: z.number().int().nonnegative(),
        tripPurpose: z.string().trim().max(160).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const employeeId =
        ctx.scope === "all" ? (input.employeeId ?? ctx.user.id) : ctx.user.id;

      const [vehicle] = await db
        .select()
        .from(vehicles)
        .where(eq(vehicles.id, input.vehicleId))
        .limit(1);

      if (!vehicle) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Vehicle not found.",
        });
      }

      const [lastLog] = await db
        .select()
        .from(odometerLogs)
        .where(eq(odometerLogs.vehicleId, input.vehicleId))
        .orderBy(desc(odometerLogs.loggedAt))
        .limit(1);

      const previousKm = lastLog?.endOdometerKm ?? vehicle.currentOdometerKm;
      const validation = validateOdometerReading({
        startOdometerKm: input.startOdometerKm,
        endOdometerKm: input.endOdometerKm,
        previousOdometerKm: previousKm,
      });

      if (!validation.valid) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: validation.reason ?? "Invalid odometer reading.",
        });
      }

      const [created] = await db.transaction(async (tx) => {
        const res = await tx
          .insert(odometerLogs)
          .values({
            vehicleId: input.vehicleId,
            employeeId,
            loggedById: ctx.user.id,
            startOdometerKm: input.startOdometerKm,
            endOdometerKm: input.endOdometerKm,
            distanceKm: validation.distanceKm,
            hasGap: validation.hasGap,
            gapKm: validation.gapKm,
            tripPurpose: input.tripPurpose || null,
          })
          .returning();

        if (input.endOdometerKm > vehicle.currentOdometerKm) {
          await tx
            .update(vehicles)
            .set({
              currentOdometerKm: input.endOdometerKm,
              updatedAt: new Date(),
            })
            .where(eq(vehicles.id, vehicle.id));
        }

        return res;
      });

      if (!created) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to log odometer reading.",
        });
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "FLEET_ODOMETER_LOGGED",
        targetType: "odometer_log",
        targetId: created.id,
        summary: `Logged odometer ${input.startOdometerKm} -> ${input.endOdometerKm} km for ${vehicle.plateNumber}${validation.hasGap ? ` (gap: ${validation.gapKm} km)` : ""}`,
        metadata: {
          vehicleId: vehicle.id,
          distanceKm: validation.distanceKm,
          hasGap: validation.hasGap,
          gapKm: validation.gapKm,
        },
      });

      return created;
    }),

  listFuelLogs: permissionProcedure("fleet", "view")
    .input(
      z
        .object({
          vehicleId: z.string().uuid().optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const filters = [];
      if (ctx.scope === "own") {
        filters.push(eq(fuelLogs.employeeId, ctx.user.id));
      }
      if (input?.vehicleId) {
        filters.push(eq(fuelLogs.vehicleId, input.vehicleId));
      }

      return db
        .select({
          id: fuelLogs.id,
          vehicleId: fuelLogs.vehicleId,
          plateNumber: vehicles.plateNumber,
          vehicleModel: vehicles.model,
          employeeId: fuelLogs.employeeId,
          employeeName: users.fullName,
          odometerKm: fuelLogs.odometerKm,
          litersMl: fuelLogs.litersMl,
          totalCostMinor: fuelLogs.totalCostMinor,
          isFullTank: fuelLogs.isFullTank,
          receiptKey: fuelLogs.receiptKey,
          notes: fuelLogs.notes,
          filledAt: fuelLogs.filledAt,
        })
        .from(fuelLogs)
        .innerJoin(vehicles, eq(fuelLogs.vehicleId, vehicles.id))
        .innerJoin(users, eq(fuelLogs.employeeId, users.id))
        .where(filters.length > 0 ? and(...filters) : undefined)
        .orderBy(desc(fuelLogs.filledAt));
    }),

  logFuelFillUp: permissionProcedure("fleet", "create")
    .input(
      z.object({
        vehicleId: z.string().uuid(),
        employeeId: z.string().uuid().optional(),
        odometerKm: z.number().int().nonnegative(),
        litersMl: z.number().int().positive(),
        totalCostMinor: z.number().int().nonnegative(),
        isFullTank: z.boolean().default(true),
        receiptKey: z.string().trim().max(500).optional(),
        notes: z.string().trim().max(500).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const employeeId =
        ctx.scope === "all" ? (input.employeeId ?? ctx.user.id) : ctx.user.id;

      const [vehicle] = await db
        .select()
        .from(vehicles)
        .where(eq(vehicles.id, input.vehicleId))
        .limit(1);

      if (!vehicle) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Vehicle not found.",
        });
      }

      const [created] = await db.transaction(async (tx) => {
        const res = await tx
          .insert(fuelLogs)
          .values({
            vehicleId: input.vehicleId,
            employeeId,
            loggedById: ctx.user.id,
            odometerKm: input.odometerKm,
            litersMl: input.litersMl,
            totalCostMinor: input.totalCostMinor,
            isFullTank: input.isFullTank,
            receiptKey: input.receiptKey || null,
            notes: input.notes || null,
          })
          .returning();

        if (input.odometerKm > vehicle.currentOdometerKm) {
          await tx
            .update(vehicles)
            .set({
              currentOdometerKm: input.odometerKm,
              updatedAt: new Date(),
            })
            .where(eq(vehicles.id, vehicle.id));
        }

        return res;
      });

      if (!created) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to log fuel fill-up.",
        });
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "FLEET_FUEL_LOGGED",
        targetType: "fuel_log",
        targetId: created.id,
        summary: `Logged ${(input.litersMl / 1000).toFixed(2)} L fuel fill-up for ${vehicle.plateNumber} at ${input.odometerKm} km`,
        metadata: {
          vehicleId: vehicle.id,
          litersMl: input.litersMl,
          totalCostMinor: input.totalCostMinor,
          isFullTank: input.isFullTank,
        },
      });

      return created;
    }),

  getFleetSummary: permissionProcedure("fleet", "view").query(async ({ ctx }) => {
    const vehicleRows = await db.select().from(vehicles);
    const activeAssignments = await db
      .select()
      .from(vehicleAssignments)
      .where(isNull(vehicleAssignments.returnedAt));

    const scopedVehicleIds =
      ctx.scope === "own"
        ? activeAssignments
            .filter((a) => a.employeeId === ctx.user.id)
            .map((a) => a.vehicleId)
        : vehicleRows.map((v) => v.id);

    const visibleVehicles =
      ctx.scope === "own"
        ? vehicleRows.filter((v) => scopedVehicleIds.includes(v.id))
        : vehicleRows;

    const allOdo =
      scopedVehicleIds.length > 0
        ? await db
            .select()
            .from(odometerLogs)
            .where(inArray(odometerLogs.vehicleId, scopedVehicleIds))
        : [];

    const allFuel =
      scopedVehicleIds.length > 0
        ? await db
            .select()
            .from(fuelLogs)
            .where(inArray(fuelLogs.vehicleId, scopedVehicleIds))
        : [];

    const perVehicle = visibleVehicles.map((v) => {
      const vOdo = allOdo.filter((o) => o.vehicleId === v.id);
      const vFuel = allFuel.filter((f) => f.vehicleId === v.id);
      const totalLoggedDistanceKm = vOdo.reduce(
        (acc, o) => acc + o.distanceKm,
        0,
      );
      const efficiency = calculateFuelEfficiency(vFuel);
      return {
        vehicleId: v.id,
        plateNumber: v.plateNumber,
        model: v.model,
        totalLoggedDistanceKm,
        ...efficiency,
      };
    });

    const totalDistanceKm = perVehicle.reduce(
      (acc, v) => acc + v.totalLoggedDistanceKm,
      0,
    );
    const totalFuelCostMinor = perVehicle.reduce(
      (acc, v) => acc + v.totalCostMinor,
      0,
    );
    const totalFullTankDist = perVehicle.reduce(
      (acc, v) => acc + v.fullTankDistanceKm,
      0,
    );
    const totalFullTankLitersMl = perVehicle.reduce(
      (acc, v) => acc + v.fullTankLitersMl,
      0,
    );

    const avgKmPerLiter =
      totalFullTankDist > 0 && totalFullTankLitersMl > 0
        ? Number((totalFullTankDist / (totalFullTankLitersMl / 1000)).toFixed(2))
        : null;

    const avgCostPerKmMinor =
      totalDistanceKm > 0
        ? Math.round(totalFuelCostMinor / totalDistanceKm)
        : totalFullTankDist > 0
          ? Math.round(totalFuelCostMinor / totalFullTankDist)
          : null;

    return {
      totalVehicles: visibleVehicles.length,
      activeAssignments:
        ctx.scope === "own"
          ? scopedVehicleIds.length
          : activeAssignments.length,
      totalDistanceKm,
      totalFuelCostMinor,
      avgKmPerLiter,
      avgCostPerKmMinor,
      perVehicle,
    };
  }),
});

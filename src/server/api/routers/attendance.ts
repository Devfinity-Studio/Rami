import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gte, ilike, inArray, lte, or } from "drizzle-orm";
import { z } from "zod";
import { createTRPCRouter, permissionProcedure } from "@/server/api/trpc";
import { db } from "@/server/db";
import {
  ATTENDANCE_STATUSES,
  LEAVE_TYPES,
  attendanceRecords,
  officeGeofences,
  shifts,
  users,
} from "@/server/db/schema";
import {
  computeWorkedMinutes,
  evaluateCheckInStatus,
  formatWorkDate,
  parseShiftMinutes,
  summarizePayPeriodAttendance,
} from "@/server/lib/attendance-summary";
import { evaluateGeofenceCheck } from "@/server/lib/geofence";
import { recordAuditEvent } from "@/server/services/audit";

const attendanceStatusSchema = z.enum(ATTENDANCE_STATUSES);
const leaveTypeSchema = z.enum(LEAVE_TYPES);
const workDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format.");
const monthSchema = z
  .string()
  .regex(/^\d{4}-\d{2}$/, "Month must be in YYYY-MM format.");
const hhmmSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be in HH:mm format.");

function assertAllScope(scope: "own" | "all", message: string): void {
  if (scope !== "all") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message,
    });
  }
}

function buildUtcTimestampFromWorkDate(
  workDate: string,
  hhmm: string,
): Date {
  parseShiftMinutes(hhmm);
  const parsed = new Date(`${workDate}T${hhmm}:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Invalid workDate or time value.",
    });
  }
  return parsed;
}

function getMonthDateRange(month: string): {
  startDate: string;
  endDate: string;
} {
  const [yearStr, monthStr] = month.split("-");
  const year = Number(yearStr);
  const monthNum = Number(monthStr);
  const lastDay = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  return {
    startDate: `${month}-01`,
    endDate: `${month}-${String(lastDay).padStart(2, "0")}`,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

export const attendanceRouter = createTRPCRouter({
  getMyToday: permissionProcedure("attendance", "view").query(
    async ({ ctx }) => {
      const workDate = formatWorkDate(new Date());

      const [record, defaultShift] = await Promise.all([
        db.query.attendanceRecords.findFirst({
          where: and(
            eq(attendanceRecords.userId, ctx.user.id),
            eq(attendanceRecords.workDate, workDate),
          ),
        }),
        db.query.shifts.findFirst({
          where: eq(shifts.isDefault, true),
        }),
      ]);

      const assignedShift = record?.shiftId
        ? await db.query.shifts.findFirst({
            where: eq(shifts.id, record.shiftId),
          })
        : defaultShift;

      return {
        workDate,
        record: record ?? null,
        shift: assignedShift ?? defaultShift ?? null,
      };
    },
  ),

  checkIn: permissionProcedure("attendance", "create")
    .input(
      z.object({
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
        accuracy: z.number().min(0).optional(),
        selfieDataUrl: z
          .string()
          .min(20, "Selfie photo is required for check-in.")
          .max(2_000_000, "Selfie image is too large.")
          .refine(
            (v) => v.startsWith("data:image/"),
            "Selfie must be a valid image data URL.",
          ),
        shiftId: z.string().uuid().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const now = new Date();
      const workDate = formatWorkDate(now);

      const existing = await db.query.attendanceRecords.findFirst({
        where: and(
          eq(attendanceRecords.userId, ctx.user.id),
          eq(attendanceRecords.workDate, workDate),
        ),
      });

      if (existing) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "You have already checked in for today.",
        });
      }

      const activeGeofences = await db
        .select()
        .from(officeGeofences)
        .where(eq(officeGeofences.isActive, true));

      const geoEval = evaluateGeofenceCheck(
        { lat: input.lat, lng: input.lng },
        activeGeofences,
      );

      if (!geoEval.allowed) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: `Outside office geofence (${geoEval.matchedGeofenceName ?? "Office"}): you are ${geoEval.distanceMeters}m away (allowed radius: ${geoEval.nearestRadiusMeters}m).`,
        });
      }

      const shift = input.shiftId
        ? await db.query.shifts.findFirst({
            where: eq(shifts.id, input.shiftId),
          })
        : await db.query.shifts.findFirst({
            where: eq(shifts.isDefault, true),
          });

      if (input.shiftId && !shift) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Selected shift not found.",
        });
      }

      const status = shift
        ? evaluateCheckInStatus(now, shift.startTime, shift.graceMinutes)
        : "PRESENT";

      try {
        const [created] = await db
          .insert(attendanceRecords)
          .values({
            userId: ctx.user.id,
            shiftId: shift?.id ?? null,
            workDate,
            status,
            checkInAt: now,
            checkInLat: input.lat,
            checkInLng: input.lng,
            checkInAccuracy: input.accuracy ?? null,
            selfieDataUrl: input.selfieDataUrl,
            geofenceId: geoEval.matchedGeofenceId,
            geofenceDistanceMeters: geoEval.distanceMeters,
            withinGeofence: geoEval.hasActiveGeofences ? geoEval.allowed : null,
            workedMinutes: 0,
          })
          .returning();

        return created;
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "You have already checked in for today.",
          });
        }
        throw error;
      }
    }),

  listGeofences: permissionProcedure("attendance", "view").query(async () => {
    return db
      .select()
      .from(officeGeofences)
      .orderBy(desc(officeGeofences.createdAt));
  }),

  upsertGeofence: permissionProcedure("attendance", "edit")
    .input(
      z.object({
        id: z.string().uuid().optional(),
        name: z.string().trim().min(2).max(120),
        centerLat: z.number().min(-90).max(90),
        centerLng: z.number().min(-180).max(180),
        radiusMeters: z.number().int().min(20).max(50_000),
        isActive: z.boolean().default(true),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      assertAllScope(
        ctx.scope,
        "Only administrators can configure office geofences.",
      );

      let zone;
      if (input.id) {
        const [updated] = await db
          .update(officeGeofences)
          .set({
            name: input.name,
            centerLat: input.centerLat,
            centerLng: input.centerLng,
            radiusMeters: input.radiusMeters,
            isActive: input.isActive,
            updatedAt: new Date(),
          })
          .where(eq(officeGeofences.id, input.id))
          .returning();
        zone = updated;
      } else {
        const [inserted] = await db
          .insert(officeGeofences)
          .values({
            name: input.name,
            centerLat: input.centerLat,
            centerLng: input.centerLng,
            radiusMeters: input.radiusMeters,
            isActive: input.isActive,
            createdById: ctx.user.id,
          })
          .returning();
        zone = inserted;
      }

      if (!zone) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Office geofence not found.",
        });
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "GEOFENCE_UPSERTED",
        targetType: "office_geofence",
        targetId: zone.id,
        summary: `Configured office geofence "${zone.name}" (${zone.radiusMeters}m radius, active=${zone.isActive})`,
        metadata: {
          centerLat: zone.centerLat,
          centerLng: zone.centerLng,
          radiusMeters: zone.radiusMeters,
          isActive: zone.isActive,
        },
      });

      return zone;
    }),

  checkOut: permissionProcedure("attendance", "create")
    .input(
      z
        .object({
          lat: z.number().min(-90).max(90).optional(),
          lng: z.number().min(-180).max(180).optional(),
          accuracy: z.number().min(0).optional(),
        })
        .optional(),
    )
    .mutation(async ({ ctx, input }) => {
      const now = new Date();
      const workDate = formatWorkDate(now);

      const existing = await db.query.attendanceRecords.findFirst({
        where: and(
          eq(attendanceRecords.userId, ctx.user.id),
          eq(attendanceRecords.workDate, workDate),
        ),
      });

      if (!existing || !existing.checkInAt) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Cannot check out before checking in today.",
        });
      }

      if (existing.checkOutAt) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "You have already checked out for today.",
        });
      }

      const workedMinutes = computeWorkedMinutes(existing.checkInAt, now);

      const [updated] = await db
        .update(attendanceRecords)
        .set({
          checkOutAt: now,
          checkOutLat: input?.lat ?? null,
          checkOutLng: input?.lng ?? null,
          checkOutAccuracy: input?.accuracy ?? null,
          workedMinutes,
          updatedAt: now,
        })
        .where(eq(attendanceRecords.id, existing.id))
        .returning();

      return updated;
    }),

  listMyHistory: permissionProcedure("attendance", "view")
    .input(
      z.object({
        month: monthSchema,
      }),
    )
    .query(async ({ ctx, input }) => {
      const { startDate, endDate } = getMonthDateRange(input.month);

      const records = await db
        .select({
          id: attendanceRecords.id,
          userId: attendanceRecords.userId,
          shiftId: attendanceRecords.shiftId,
          shiftName: shifts.name,
          workDate: attendanceRecords.workDate,
          status: attendanceRecords.status,
          leaveType: attendanceRecords.leaveType,
          checkInAt: attendanceRecords.checkInAt,
          checkOutAt: attendanceRecords.checkOutAt,
          workedMinutes: attendanceRecords.workedMinutes,
          isManualOverride: attendanceRecords.isManualOverride,
          auditReason: attendanceRecords.auditReason,
          notes: attendanceRecords.notes,
        })
        .from(attendanceRecords)
        .leftJoin(shifts, eq(attendanceRecords.shiftId, shifts.id))
        .where(
          and(
            eq(attendanceRecords.userId, ctx.user.id),
            gte(attendanceRecords.workDate, startDate),
            lte(attendanceRecords.workDate, endDate),
          ),
        )
        .orderBy(desc(attendanceRecords.workDate));

      const summary = summarizePayPeriodAttendance(records);

      return {
        month: input.month,
        startDate,
        endDate,
        records,
        summary,
      };
    }),

  listTeam: permissionProcedure("attendance", "view")
    .input(
      z.object({
        workDate: workDateSchema,
        status: attendanceStatusSchema.optional(),
        search: z.string().trim().max(120).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      assertAllScope(
        ctx.scope,
        "Team attendance requires all-scope attendance view permission.",
      );

      const conditions = [eq(attendanceRecords.workDate, input.workDate)];

      if (input.status) {
        conditions.push(eq(attendanceRecords.status, input.status));
      }

      if (input.search) {
        const pattern = `%${input.search}%`;
        conditions.push(
          or(
            ilike(users.fullName, pattern),
            ilike(users.email, pattern),
            ilike(users.employeeCode, pattern),
          )!,
        );
      }

      const rows = await db
        .select({
          id: attendanceRecords.id,
          userId: attendanceRecords.userId,
          employeeCode: users.employeeCode,
          fullName: users.fullName,
          email: users.email,
          shiftId: attendanceRecords.shiftId,
          shiftName: shifts.name,
          workDate: attendanceRecords.workDate,
          status: attendanceRecords.status,
          leaveType: attendanceRecords.leaveType,
          checkInAt: attendanceRecords.checkInAt,
          checkOutAt: attendanceRecords.checkOutAt,
          checkInLat: attendanceRecords.checkInLat,
          checkInLng: attendanceRecords.checkInLng,
          checkOutLat: attendanceRecords.checkOutLat,
          checkOutLng: attendanceRecords.checkOutLng,
          selfieDataUrl: attendanceRecords.selfieDataUrl,
          geofenceDistanceMeters: attendanceRecords.geofenceDistanceMeters,
          withinGeofence: attendanceRecords.withinGeofence,
          workedMinutes: attendanceRecords.workedMinutes,
          isManualOverride: attendanceRecords.isManualOverride,
          overriddenById: attendanceRecords.overriddenById,
          auditReason: attendanceRecords.auditReason,
          notes: attendanceRecords.notes,
        })
        .from(attendanceRecords)
        .innerJoin(users, eq(attendanceRecords.userId, users.id))
        .leftJoin(shifts, eq(attendanceRecords.shiftId, shifts.id))
        .where(and(...conditions))
        .orderBy(asc(users.fullName));

      return rows;
    }),

  getEmployeeAttendance: permissionProcedure("attendance", "view")
    .input(
      z.object({
        userId: z.string().uuid(),
        month: monthSchema,
      }),
    )
    .query(async ({ ctx, input }) => {
      assertAllScope(
        ctx.scope,
        "Per-employee attendance requires all-scope attendance view permission.",
      );

      const { startDate, endDate } = getMonthDateRange(input.month);
      const records = await db
        .select()
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.userId, input.userId),
            gte(attendanceRecords.workDate, startDate),
            lte(attendanceRecords.workDate, endDate),
          ),
        )
        .orderBy(desc(attendanceRecords.workDate));

      const summary = summarizePayPeriodAttendance(records);

      return {
        userId: input.userId,
        month: input.month,
        startDate,
        endDate,
        records,
        summary,
      };
    }),

  adminOverride: permissionProcedure("attendance", "edit")
    .input(
      z.object({
        userId: z.string().uuid(),
        workDate: workDateSchema,
        status: attendanceStatusSchema,
        leaveType: leaveTypeSchema.nullable().optional(),
        shiftId: z.string().uuid().nullable().optional(),
        checkInTime: hhmmSchema.nullable().optional(),
        checkOutTime: hhmmSchema.nullable().optional(),
        auditReason: z
          .string()
          .trim()
          .min(5, "Audit reason must be at least 5 characters.")
          .max(500),
        notes: z.string().trim().max(500).nullable().optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      assertAllScope(
        ctx.scope,
        "Manual attendance override requires all-scope attendance edit permission.",
      );

      if (input.status === "LEAVE" && !input.leaveType) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Leave type is required when status is LEAVE.",
        });
      }

      const targetUser = await db.query.users.findFirst({
        where: eq(users.id, input.userId),
      });
      if (!targetUser) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Target employee not found.",
        });
      }

      if (input.shiftId) {
        const targetShift = await db.query.shifts.findFirst({
          where: eq(shifts.id, input.shiftId),
        });
        if (!targetShift) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Selected shift not found.",
          });
        }
      }

      const existing = await db.query.attendanceRecords.findFirst({
        where: and(
          eq(attendanceRecords.userId, input.userId),
          eq(attendanceRecords.workDate, input.workDate),
        ),
      });

      const resolvedCheckInAt =
        input.checkInTime === undefined
          ? (existing?.checkInAt ?? null)
          : input.checkInTime === null
            ? null
            : buildUtcTimestampFromWorkDate(input.workDate, input.checkInTime);

      const resolvedCheckOutAt =
        input.checkOutTime === undefined
          ? (existing?.checkOutAt ?? null)
          : input.checkOutTime === null
            ? null
            : buildUtcTimestampFromWorkDate(
                input.workDate,
                input.checkOutTime,
              );

      const workedMinutes = computeWorkedMinutes(
        resolvedCheckInAt,
        resolvedCheckOutAt,
      );
      const resolvedLeaveType =
        input.status === "LEAVE" ? (input.leaveType ?? "PAID_LEAVE") : null;
      const now = new Date();

      const saved = await db.transaction(async (tx) => {
        let row;
        if (existing) {
          const [updated] = await tx
            .update(attendanceRecords)
            .set({
              shiftId:
                input.shiftId === undefined ? existing.shiftId : input.shiftId,
              status: input.status,
              leaveType: resolvedLeaveType,
              checkInAt: resolvedCheckInAt,
              checkOutAt: resolvedCheckOutAt,
              workedMinutes,
              isManualOverride: true,
              overriddenById: ctx.user.id,
              auditReason: input.auditReason,
              notes: input.notes === undefined ? existing.notes : input.notes,
              updatedAt: now,
            })
            .where(eq(attendanceRecords.id, existing.id))
            .returning();
          row = updated;
        } else {
          const [inserted] = await tx
            .insert(attendanceRecords)
            .values({
              userId: input.userId,
              shiftId: input.shiftId ?? null,
              workDate: input.workDate,
              status: input.status,
              leaveType: resolvedLeaveType,
              checkInAt: resolvedCheckInAt,
              checkOutAt: resolvedCheckOutAt,
              workedMinutes,
              isManualOverride: true,
              overriddenById: ctx.user.id,
              auditReason: input.auditReason,
              notes: input.notes ?? null,
            })
            .returning();
          row = inserted;
        }

        await recordAuditEvent(
          {
            actorId: ctx.user.id,
            action: "ATTENDANCE_OVERRIDDEN",
            targetType: "attendance",
            targetId: row?.id ?? null,
            summary: `Overrode attendance for ${targetUser.fullName} on ${input.workDate} to ${input.status}`,
            metadata: {
              employeeId: input.userId,
              workDate: input.workDate,
              auditReason: input.auditReason,
              before: existing
                ? {
                    status: existing.status,
                    leaveType: existing.leaveType,
                    workedMinutes: existing.workedMinutes,
                  }
                : null,
              after: {
                status: input.status,
                leaveType: resolvedLeaveType,
                workedMinutes,
              },
            },
          },
          tx,
        );

        return row;
      });

      return saved;
    }),

  listShifts: permissionProcedure("attendance", "view").query(async () => {
    return db
      .select()
      .from(shifts)
      .orderBy(desc(shifts.isDefault), asc(shifts.name));
  }),

  upsertShift: permissionProcedure("attendance", "edit")
    .input(
      z.object({
        id: z.string().uuid().optional(),
        name: z.string().trim().min(2).max(80),
        startTime: hhmmSchema,
        endTime: hhmmSchema,
        graceMinutes: z.number().int().min(0).max(180),
        isDefault: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      assertAllScope(
        ctx.scope,
        "Managing shifts requires all-scope attendance edit permission.",
      );

      const now = new Date();

      const saved = await db.transaction(async (tx) => {
        if (input.isDefault) {
          await tx
            .update(shifts)
            .set({ isDefault: false, updatedAt: now })
            .where(eq(shifts.isDefault, true));
        }

        let row;
        if (input.id) {
          const [updated] = await tx
            .update(shifts)
            .set({
              name: input.name,
              startTime: input.startTime,
              endTime: input.endTime,
              graceMinutes: input.graceMinutes,
              isDefault: input.isDefault,
              updatedAt: now,
            })
            .where(eq(shifts.id, input.id))
            .returning();

          if (!updated) {
            throw new TRPCError({
              code: "NOT_FOUND",
              message: "Shift not found.",
            });
          }
          row = updated;
        } else {
          const [inserted] = await tx
            .insert(shifts)
            .values({
              name: input.name,
              startTime: input.startTime,
              endTime: input.endTime,
              graceMinutes: input.graceMinutes,
              isDefault: input.isDefault,
            })
            .returning();
          row = inserted;
        }

        await recordAuditEvent(
          {
            actorId: ctx.user.id,
            action: "SHIFT_UPSERTED",
            targetType: "shift",
            targetId: row?.id ?? null,
            summary: `${input.id ? "Updated" : "Created"} shift "${input.name}" (${input.startTime}-${input.endTime})`,
            metadata: {
              shiftId: row?.id ?? null,
              name: input.name,
              startTime: input.startTime,
              endTime: input.endTime,
              graceMinutes: input.graceMinutes,
              isDefault: input.isDefault,
            },
          },
          tx,
        );

        return row;
      });

      return saved;
    }),

  getPayPeriodSummary: permissionProcedure("attendance", "view")
    .input(
      z.object({
        startDate: workDateSchema,
        endDate: workDateSchema,
        userId: z.string().uuid().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      if (input.endDate < input.startDate) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "endDate must be on or after startDate.",
        });
      }

      const targetUserId =
        ctx.scope === "own" ? ctx.user.id : (input.userId ?? undefined);

      const conditions = [
        gte(attendanceRecords.workDate, input.startDate),
        lte(attendanceRecords.workDate, input.endDate),
      ];

      if (targetUserId) {
        conditions.push(eq(attendanceRecords.userId, targetUserId));
      }

      const rows = await db
        .select({
          userId: attendanceRecords.userId,
          employeeCode: users.employeeCode,
          fullName: users.fullName,
          email: users.email,
          status: attendanceRecords.status,
          leaveType: attendanceRecords.leaveType,
          workedMinutes: attendanceRecords.workedMinutes,
        })
        .from(attendanceRecords)
        .innerJoin(users, eq(attendanceRecords.userId, users.id))
        .where(and(...conditions))
        .orderBy(asc(users.fullName), asc(attendanceRecords.workDate));

      const grouped = new Map<
        string,
        {
          userId: string;
          employeeCode: string | null;
          fullName: string;
          email: string;
          records: Array<{
            status: (typeof ATTENDANCE_STATUSES)[number];
            leaveType: (typeof LEAVE_TYPES)[number] | null;
            workedMinutes: number;
          }>;
        }
      >();

      for (const row of rows) {
        const existing = grouped.get(row.userId);
        if (existing) {
          existing.records.push({
            status: row.status,
            leaveType: row.leaveType,
            workedMinutes: row.workedMinutes,
          });
        } else {
          grouped.set(row.userId, {
            userId: row.userId,
            employeeCode: row.employeeCode,
            fullName: row.fullName,
            email: row.email,
            records: [
              {
                status: row.status,
                leaveType: row.leaveType,
                workedMinutes: row.workedMinutes,
              },
            ],
          });
        }
      }

      return Array.from(grouped.values()).map((entry) => ({
        userId: entry.userId,
        employeeCode: entry.employeeCode,
        fullName: entry.fullName,
        email: entry.email,
        ...summarizePayPeriodAttendance(entry.records),
      }));
    }),

  listLinkedEmployees: permissionProcedure("attendance", "view")
    .input(
      z
        .object({
          workDate: workDateSchema.optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const targetDate = input?.workDate ?? formatWorkDate(new Date());
      const whereClause =
        ctx.scope === "all"
          ? eq(users.status, "ACTIVE")
          : and(eq(users.status, "ACTIVE"), eq(users.supervisorId, ctx.user.id));

      const linkedUsers = await db
        .select({
          id: users.id,
          employeeCode: users.employeeCode,
          fullName: users.fullName,
          email: users.email,
          supervisorId: users.supervisorId,
        })
        .from(users)
        .where(whereClause)
        .orderBy(asc(users.fullName));

      if (linkedUsers.length === 0) {
        return {
          workDate: targetDate,
          employees: [],
        };
      }

      const userIds = linkedUsers.map((u) => u.id);
      const records = await db
        .select({
          id: attendanceRecords.id,
          userId: attendanceRecords.userId,
          status: attendanceRecords.status,
          checkInAt: attendanceRecords.checkInAt,
          checkOutAt: attendanceRecords.checkOutAt,
          selfieDataUrl: attendanceRecords.selfieDataUrl,
          notes: attendanceRecords.notes,
        })
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.workDate, targetDate),
            inArray(attendanceRecords.userId, userIds),
          ),
        );

      const recordByUserId = new Map(records.map((r) => [r.userId, r]));

      return {
        workDate: targetDate,
        employees: linkedUsers.map((u) => ({
          ...u,
          todayRecord: recordByUserId.get(u.id) ?? null,
        })),
      };
    }),

  supervisorMarkWithPhoto: permissionProcedure("attendance", "create")
    .input(
      z.object({
        employeeId: z.string().uuid(),
        photoDataUrl: z
          .string()
          .min(32, "Captured photo is required.")
          .max(2_500_000, "Photo payload is too large.")
          .refine(
            (val) => val.startsWith("data:image/"),
            "Photo must be a valid image data URL.",
          ),
        lat: z.number().min(-90).max(90).optional().nullable(),
        lng: z.number().min(-180).max(180).optional().nullable(),
        notes: z.string().trim().max(500).optional().nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const targetUser = await db.query.users.findFirst({
        where: eq(users.id, input.employeeId),
      });

      if (!targetUser) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Employee not found.",
        });
      }

      if (ctx.scope === "own" && targetUser.supervisorId !== ctx.user.id) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "You can only mark attendance for employees linked to you.",
        });
      }

      const now = new Date();
      const workDate = formatWorkDate(now);

      const defaultShift = await db.query.shifts.findFirst({
        where: eq(shifts.isDefault, true),
      });

      const status = defaultShift
        ? evaluateCheckInStatus(
            now,
            defaultShift.startTime,
            defaultShift.graceMinutes,
          )
        : "PRESENT";

      const existing = await db.query.attendanceRecords.findFirst({
        where: and(
          eq(attendanceRecords.userId, targetUser.id),
          eq(attendanceRecords.workDate, workDate),
        ),
      });

      let savedId: string;

      if (existing) {
        const [updated] = await db
          .update(attendanceRecords)
          .set({
            status,
            shiftId: existing.shiftId ?? defaultShift?.id ?? null,
            checkInAt: existing.checkInAt ?? now,
            checkInLat:
              input.lat !== undefined ? input.lat : existing.checkInLat,
            checkInLng:
              input.lng !== undefined ? input.lng : existing.checkInLng,
            selfieDataUrl: input.photoDataUrl,
            overriddenById: ctx.user.id,
            auditReason: "Supervisor photo check-in",
            notes: input.notes ?? existing.notes,
            updatedAt: now,
          })
          .where(eq(attendanceRecords.id, existing.id))
          .returning({ id: attendanceRecords.id });

        if (!updated) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to update attendance record.",
          });
        }
        savedId = updated.id;
      } else {
        const [created] = await db
          .insert(attendanceRecords)
          .values({
            userId: targetUser.id,
            shiftId: defaultShift?.id ?? null,
            workDate,
            status,
            checkInAt: now,
            checkInLat: input.lat ?? null,
            checkInLng: input.lng ?? null,
            selfieDataUrl: input.photoDataUrl,
            overriddenById: ctx.user.id,
            auditReason: "Supervisor photo check-in",
            notes: input.notes ?? null,
          })
          .returning({ id: attendanceRecords.id });

        if (!created) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Failed to create attendance record.",
          });
        }
        savedId = created.id;
      }

      await recordAuditEvent({
        actorId: ctx.user.id,
        action: "ATTENDANCE_OVERRIDDEN",
        targetType: "attendance",
        targetId: savedId,
        summary: `Supervisor photo check-in for ${targetUser.fullName} on ${workDate} (${status})`,
        metadata: {
          employeeId: targetUser.id,
          workDate,
          status,
          hasGps: input.lat != null && input.lng != null,
        },
      });

      return {
        id: savedId,
        employeeId: targetUser.id,
        workDate,
        status,
        checkInAt: now,
      };
    }),
});

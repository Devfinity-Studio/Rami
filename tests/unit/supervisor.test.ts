import { beforeEach, describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";

const mockFindFirstUser = vi.fn();
const mockFindFirstShift = vi.fn();
const mockFindFirstAttendance = vi.fn();
const mockSelect = vi.fn();
const mockInsert = vi.fn();
const mockUpdate = vi.fn();
const mockRecordAuditEvent = vi.fn();
const mockRequirePermission = vi.fn();

vi.mock("@/server/auth/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/auth/rbac")>();
  return {
    ...actual,
    requirePermission: mockRequirePermission,
  };
});

vi.mock("@/server/db", () => ({
  db: {
    query: {
      users: { findFirst: mockFindFirstUser },
      shifts: { findFirst: mockFindFirstShift },
      attendanceRecords: { findFirst: mockFindFirstAttendance },
    },
    select: mockSelect,
    insert: mockInsert,
    update: mockUpdate,
  },
}));

vi.mock("@/server/services/audit", () => ({
  recordAuditEvent: mockRecordAuditEvent,
}));

const SUPERVISOR_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_SUPERVISOR_ID = "22222222-2222-4222-8222-222222222222";
const LINKED_EMP_ID = "33333333-3333-4333-8333-333333333333";
const UNLINKED_EMP_ID = "44444444-4444-4444-8444-444444444444";
const ROLE_ID = "55555555-5555-4555-8555-555555555555";
const RECORD_ID = "66666666-6666-4666-8666-666666666666";

function makeCaller(scope: "own" | "all" = "own") {
  const supervisorUser = {
    id: SUPERVISOR_ID,
    employeeCode: "SUP-01",
    email: "supervisor@rami.local",
    fullName: "Site Supervisor",
    roleId: ROLE_ID,
    roleName: "Supervisor",
    isSystemRole: true,
    status: "ACTIVE" as const,
    tokenVersion: 1,
  };

  mockRequirePermission.mockResolvedValue({
    user: supervisorUser,
    permissions: {},
    scope,
  });

  // Dynamically import after mocks are registered
  return import("@/server/api/routers/attendance").then(({ attendanceRouter }) =>
    attendanceRouter.createCaller({
      req: new Request("http://localhost"),
      user: supervisorUser,
    }),
  );
}

describe("Supervisor attendance procedures", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists linked employees and merges today's attendance record", async () => {
    const linkedRow = {
      id: LINKED_EMP_ID,
      employeeCode: "EMP-101",
      fullName: "Linked Worker",
      email: "worker@rami.local",
      supervisorId: SUPERVISOR_ID,
    };
    const todayRec = {
      id: RECORD_ID,
      userId: LINKED_EMP_ID,
      status: "PRESENT",
      checkInAt: new Date("2026-12-24T09:05:00.000Z"),
      checkOutAt: null,
      selfieDataUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/",
      notes: "Site A",
    };

    mockSelect
      .mockReturnValueOnce({
        from: () => ({
          where: () => ({
            orderBy: async () => [linkedRow],
          }),
        }),
      })
      .mockReturnValueOnce({
        from: () => ({
          where: async () => [todayRec],
        }),
      });

    const caller = await makeCaller("own");
    const result = await caller.listLinkedEmployees({ workDate: "2026-12-24" });

    expect(result.workDate).toBe("2026-12-24");
    expect(result.employees).toHaveLength(1);
    expect(result.employees[0]?.id).toBe(LINKED_EMP_ID);
    expect(result.employees[0]?.todayRecord?.status).toBe("PRESENT");
  });

  it("rejects supervisorMarkWithPhoto with FORBIDDEN when employee is not linked", async () => {
    mockFindFirstUser.mockResolvedValueOnce({
      id: UNLINKED_EMP_ID,
      fullName: "Unlinked Worker",
      supervisorId: OTHER_SUPERVISOR_ID,
    });

    const caller = await makeCaller("own");

    await expect(
      caller.supervisorMarkWithPhoto({
        employeeId: UNLINKED_EMP_ID,
        photoDataUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/",
      }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    } satisfies Partial<TRPCError>);

    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("marks attendance with photo for a linked employee and logs audit event", async () => {
    mockFindFirstUser.mockResolvedValueOnce({
      id: LINKED_EMP_ID,
      fullName: "Linked Worker",
      supervisorId: SUPERVISOR_ID,
    });
    mockFindFirstShift.mockResolvedValueOnce({
      id: "77777777-7777-4777-8777-777777777777",
      startTime: "09:00",
      graceMinutes: 15,
      isDefault: true,
    });
    mockFindFirstAttendance.mockResolvedValueOnce(null);

    const insertedValues: Record<string, unknown>[] = [];
    mockInsert.mockReturnValueOnce({
      values: (vals: Record<string, unknown>) => {
        insertedValues.push(vals);
        return {
          returning: async () => [{ id: RECORD_ID }],
        };
      },
    });

    const caller = await makeCaller("own");
    const photo = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/";
    const res = await caller.supervisorMarkWithPhoto({
      employeeId: LINKED_EMP_ID,
      photoDataUrl: photo,
      lat: 28.6139,
      lng: 77.209,
      notes: "Gate 2 check-in",
    });

    expect(res.id).toBe(RECORD_ID);
    expect(res.employeeId).toBe(LINKED_EMP_ID);
    expect(insertedValues[0]).toMatchObject({
      userId: LINKED_EMP_ID,
      selfieDataUrl: photo,
      overriddenById: SUPERVISOR_ID,
      auditReason: "Supervisor photo check-in",
      notes: "Gate 2 check-in",
      checkInLat: 28.6139,
      checkInLng: 77.209,
    });
    expect(mockRecordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: SUPERVISOR_ID,
        action: "ATTENDANCE_OVERRIDDEN",
        targetType: "attendance",
        targetId: RECORD_ID,
      }),
    );
  });

  it("rejects non-image photoDataUrl payloads", async () => {
    const caller = await makeCaller("own");

    await expect(
      caller.supervisorMarkWithPhoto({
        employeeId: LINKED_EMP_ID,
        photoDataUrl: "https://example.com/not-a-data-url-image-1234567890",
      }),
    ).rejects.toThrow(/valid image data URL/i);
  });
});

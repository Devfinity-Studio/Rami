import { describe, expect, it } from "vitest";
import {
  computeWorkedMinutes,
  evaluateCheckInStatus,
  formatWorkDate,
  parseShiftMinutes,
  summarizePayPeriodAttendance,
} from "@/server/lib/attendance-summary";

describe("attendance-summary", () => {
  it("formats UTC workDate as YYYY-MM-DD", () => {
    expect(formatWorkDate(new Date("2026-12-24T09:15:00.000Z"))).toBe(
      "2026-12-24",
    );
  });

  it("parses valid HH:mm shift times and rejects invalid ones", () => {
    expect(parseShiftMinutes("09:00")).toBe(540);
    expect(parseShiftMinutes("18:30")).toBe(1110);
    expect(() => parseShiftMinutes("25:00")).toThrow();
    expect(() => parseShiftMinutes("9:00")).toThrow();
  });

  it("evaluates check-in status against shift start + graceMinutes", () => {
    const beforeStart = new Date("2026-12-24T08:50:00.000Z");
    const exactGrace = new Date("2026-12-24T09:15:00.000Z");
    const oneMinuteLate = new Date("2026-12-24T09:16:00.000Z");

    expect(evaluateCheckInStatus(beforeStart, "09:00", 15)).toBe("PRESENT");
    expect(evaluateCheckInStatus(exactGrace, "09:00", 15)).toBe("PRESENT");
    expect(evaluateCheckInStatus(oneMinuteLate, "09:00", 15)).toBe("LATE");
  });

  it("computes worked minutes safely for valid, null, and inverted timestamps", () => {
    const checkIn = new Date("2026-12-24T09:00:00.000Z");
    const checkOut = new Date("2026-12-24T17:45:30.000Z");

    expect(computeWorkedMinutes(checkIn, checkOut)).toBe(525);
    expect(computeWorkedMinutes(checkIn, null)).toBe(0);
    expect(computeWorkedMinutes(null, checkOut)).toBe(0);
    expect(computeWorkedMinutes(checkOut, checkIn)).toBe(0);
    expect(computeWorkedMinutes(checkIn, checkIn)).toBe(0);
  });

  it("summarizes pay-period attendance across all statuses and leave types", () => {
    const summary = summarizePayPeriodAttendance([
      { status: "PRESENT", workedMinutes: 540 },
      { status: "LATE", workedMinutes: 510 },
      { status: "HALF_DAY", workedMinutes: 240 },
      { status: "ABSENT", workedMinutes: 0 },
      { status: "LEAVE", leaveType: "PAID_LEAVE", workedMinutes: 0 },
      { status: "LEAVE", leaveType: "SICK_LEAVE", workedMinutes: 0 },
      { status: "LEAVE", leaveType: "UNPAID_LEAVE", workedMinutes: 0 },
    ]);

    expect(summary).toEqual({
      workedDays: 2.5,
      lateCount: 1,
      halfDayCount: 1,
      absentCount: 1,
      paidLeaveDays: 2,
      unpaidLeaveDays: 1,
      totalMinutesWorked: 1290,
    });
  });
});

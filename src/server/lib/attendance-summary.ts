import type {
  AttendanceStatus,
  LeaveType,
} from "@/server/db/schema/attendance";

export interface AttendanceSummaryInput {
  status: AttendanceStatus;
  leaveType?: LeaveType | null;
  workedMinutes: number;
}

export interface PayPeriodAttendanceSummary {
  workedDays: number;
  lateCount: number;
  halfDayCount: number;
  absentCount: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  totalMinutesWorked: number;
}

/**
 * Formats a Date as YYYY-MM-DD in UTC for deterministic work-date keys.
 */
export function formatWorkDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Parses an "HH:mm" 24-hour shift time string into minutes since midnight (0..1439).
 */
export function parseShiftMinutes(hhmm: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) {
    throw new Error(`Invalid shift time format "${hhmm}"; expected HH:mm`);
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    throw new Error(`Out-of-range shift time "${hhmm}"; expected 00:00..23:59`);
  }

  return hours * 60 + minutes;
}

/**
 * Evaluates whether a UTC check-in timestamp is PRESENT or LATE relative to
 * shift start time + graceMinutes.
 */
export function evaluateCheckInStatus(
  checkInAt: Date,
  shiftStartTime: string,
  graceMinutes: number,
): "PRESENT" | "LATE" {
  const shiftStartMinutes = parseShiftMinutes(shiftStartTime);
  const checkInMinutes =
    checkInAt.getUTCHours() * 60 + checkInAt.getUTCMinutes();
  const cutoffMinutes = shiftStartMinutes + Math.max(0, graceMinutes);

  return checkInMinutes > cutoffMinutes ? "LATE" : "PRESENT";
}

/**
 * Computes whole worked minutes between checkInAt and checkOutAt.
 * Returns 0 if either timestamp is missing or checkOutAt <= checkInAt.
 */
export function computeWorkedMinutes(
  checkInAt: Date | null | undefined,
  checkOutAt: Date | null | undefined,
): number {
  if (!checkInAt || !checkOutAt) {
    return 0;
  }

  const diffMs = checkOutAt.getTime() - checkInAt.getTime();
  if (diffMs <= 0) {
    return 0;
  }

  return Math.floor(diffMs / 60_000);
}

/**
 * Aggregates attendance records into deterministic pay-period counters.
 */
export function summarizePayPeriodAttendance(
  records: ReadonlyArray<AttendanceSummaryInput>,
): PayPeriodAttendanceSummary {
  let workedDays = 0;
  let lateCount = 0;
  let halfDayCount = 0;
  let absentCount = 0;
  let paidLeaveDays = 0;
  let unpaidLeaveDays = 0;
  let totalMinutesWorked = 0;

  for (const record of records) {
    totalMinutesWorked += Math.max(0, record.workedMinutes);

    switch (record.status) {
      case "PRESENT":
        workedDays += 1;
        break;
      case "LATE":
        workedDays += 1;
        lateCount += 1;
        break;
      case "HALF_DAY":
        workedDays += 0.5;
        halfDayCount += 1;
        break;
      case "ABSENT":
        absentCount += 1;
        break;
      case "LEAVE":
        if (record.leaveType === "UNPAID_LEAVE") {
          unpaidLeaveDays += 1;
        } else {
          paidLeaveDays += 1;
        }
        break;
    }
  }

  return {
    workedDays,
    lateCount,
    halfDayCount,
    absentCount,
    paidLeaveDays,
    unpaidLeaveDays,
    totalMinutesWorked,
  };
}

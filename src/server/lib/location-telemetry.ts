import type { TrackingStatus } from "@/server/db/schema/location";

export interface LiveTelemetryPayload {
  employeeId: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  speed?: number | null;
  heading?: number | null;
  recordedAt: string;
  clientPingId: string;
  source: string;
}

export type CoordinateValidationResult =
  | { valid: true }
  | { valid: false; reason: string };

/**
 * Validates GPS coordinates against physical bounds, null-island (0,0),
 * and excessive accuracy noise (> 2000m or negative).
 */
export function validateCoordinate(input: {
  lat: number;
  lng: number;
  accuracy?: number | null;
}): CoordinateValidationResult {
  const { lat, lng, accuracy } = input;

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { valid: false, reason: "Coordinates must be finite numbers." };
  }

  if (lat < -90 || lat > 90) {
    return { valid: false, reason: "Latitude must be between -90 and 90." };
  }

  if (lng < -180 || lng > 180) {
    return { valid: false, reason: "Longitude must be between -180 and 180." };
  }

  if (lat === 0 && lng === 0) {
    return {
      valid: false,
      reason: "Null-island (0, 0) coordinates are rejected.",
    };
  }

  if (accuracy !== undefined && accuracy !== null) {
    if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 2000) {
      return {
        valid: false,
        reason: "Accuracy must be between 0 and 2000 meters.",
      };
    }
  }

  return { valid: true };
}

const ONLINE_THRESHOLD_MS = 5 * 60_000;
const STALE_THRESHOLD_MS = 30 * 60_000;

/**
 * Classifies an employee's tracking status deterministically from revocation state
 * and the age of their most recent GPS ping.
 */
export function classifyTrackingStatus(params: {
  isRevoked: boolean;
  lastPingAt: Date | string | null;
  now?: Date;
}): TrackingStatus {
  if (params.isRevoked) {
    return "REVOKED";
  }

  if (!params.lastPingAt) {
    return "OFFLINE";
  }

  const pingDate =
    params.lastPingAt instanceof Date
      ? params.lastPingAt
      : new Date(params.lastPingAt);

  if (Number.isNaN(pingDate.getTime())) {
    return "OFFLINE";
  }

  const nowMs = (params.now ?? new Date()).getTime();
  const ageMs = nowMs - pingDate.getTime();

  if (ageMs < ONLINE_THRESHOLD_MS) {
    return "ONLINE_TRACKING";
  }
  if (ageMs <= STALE_THRESHOLD_MS) {
    return "STALE";
  }
  return "OFFLINE";
}

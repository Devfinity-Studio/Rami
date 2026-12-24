import { describe, expect, it } from "vitest";
import {
  computeDistanceMeters,
  evaluateGeofenceCheck,
} from "@/server/lib/geofence";

describe("geofence", () => {
  it("computes deterministic Haversine distance in meters", () => {
    const office = { lat: 25.2048, lng: 55.2708 };
    expect(computeDistanceMeters(office, office)).toBe(0);

    // ~111m per 0.001 deg latitude
    const nearby = { lat: 25.2058, lng: 55.2708 };
    const dist = computeDistanceMeters(office, nearby);
    expect(dist).toBeGreaterThan(100);
    expect(dist).toBeLessThan(125);
  });

  it("enforces active office geofence radius and allows check-in when no geofences are active", () => {
    const officeZone = {
      id: "gf-1",
      name: "HQ Office",
      centerLat: 25.2048,
      centerLng: 55.2708,
      radiusMeters: 200,
      isActive: true,
    };

    const inside = evaluateGeofenceCheck(
      { lat: 25.2055, lng: 55.2708 },
      [officeZone],
    );
    expect(inside.allowed).toBe(true);
    expect(inside.matchedGeofenceId).toBe("gf-1");

    const outside = evaluateGeofenceCheck(
      { lat: 25.215, lng: 55.2708 },
      [officeZone],
    );
    expect(outside.allowed).toBe(false);
    expect(outside.distanceMeters).toBeGreaterThan(200);

    const noActive = evaluateGeofenceCheck(
      { lat: 25.215, lng: 55.2708 },
      [{ ...officeZone, isActive: false }],
    );
    expect(noActive.allowed).toBe(true);
    expect(noActive.hasActiveGeofences).toBe(false);
  });
});

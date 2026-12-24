export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface GeofenceZone {
  id: string;
  name: string;
  centerLat: number;
  centerLng: number;
  radiusMeters: number;
  isActive: boolean;
}

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Deterministic Haversine great-circle distance in meters (rounded to nearest integer meter).
 */
export function computeDistanceMeters(a: LatLngPoint, b: LatLngPoint): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);

  const h =
    sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(EARTH_RADIUS_METERS * c);
}

export interface GeofenceEvalResult {
  allowed: boolean;
  hasActiveGeofences: boolean;
  matchedGeofenceId: string | null;
  matchedGeofenceName: string | null;
  distanceMeters: number | null;
  nearestRadiusMeters: number | null;
}

/**
 * Evaluates whether a GPS point falls inside at least one active office geofence.
 * If no active geofences are configured, check-in is allowed without geofence restriction.
 */
export function evaluateGeofenceCheck(
  point: LatLngPoint,
  zones: GeofenceZone[],
): GeofenceEvalResult {
  const active = zones.filter((z) => z.isActive);
  if (active.length === 0) {
    return {
      allowed: true,
      hasActiveGeofences: false,
      matchedGeofenceId: null,
      matchedGeofenceName: null,
      distanceMeters: null,
      nearestRadiusMeters: null,
    };
  }

  let nearestZone: GeofenceZone | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;

  for (const zone of active) {
    const dist = computeDistanceMeters(point, {
      lat: zone.centerLat,
      lng: zone.centerLng,
    });
    if (dist < nearestDistance) {
      nearestDistance = dist;
      nearestZone = zone;
    }
    if (dist <= zone.radiusMeters) {
      return {
        allowed: true,
        hasActiveGeofences: true,
        matchedGeofenceId: zone.id,
        matchedGeofenceName: zone.name,
        distanceMeters: dist,
        nearestRadiusMeters: zone.radiusMeters,
      };
    }
  }

  return {
    allowed: false,
    hasActiveGeofences: true,
    matchedGeofenceId: nearestZone?.id ?? null,
    matchedGeofenceName: nearestZone?.name ?? null,
    distanceMeters: Number.isFinite(nearestDistance) ? nearestDistance : null,
    nearestRadiusMeters: nearestZone?.radiusMeters ?? null,
  };
}

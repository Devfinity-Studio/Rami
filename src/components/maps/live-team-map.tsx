"use client";

import "leaflet/dist/leaflet.css";

import { useEffect, useMemo } from "react";
import type { LatLngBoundsExpression, LatLngTuple } from "leaflet";
import {
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";

export type TrackingStatusType =
  | "ONLINE_TRACKING"
  | "STALE"
  | "OFFLINE"
  | "REVOKED";

export interface LiveMapMarker {
  employeeId: string;
  fullName: string;
  employeeCode: string | null;
  status: TrackingStatusType;
  lat: number;
  lng: number;
  accuracy: number | null;
  lastPingAt: Date | string | null;
}

export interface RouteMapPoint {
  id: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  source: string;
  recordedAt: Date | string;
}

type LiveTeamMapProps =
  | {
      mode: "live";
      markers: LiveMapMarker[];
      selectedEmployeeId?: string | null;
      onSelectEmployee?: (employeeId: string) => void;
    }
  | {
      mode: "route";
      routePoints: RouteMapPoint[];
    };

const DEFAULT_CENTER: LatLngTuple = [28.6139, 77.209];
const DEFAULT_ZOOM = 12;

const STATUS_COLOR: Record<TrackingStatusType, string> = {
  ONLINE_TRACKING: "#10B981",
  STALE: "#F59E0B",
  OFFLINE: "#64748B",
  REVOKED: "#DC2626",
};

const STATUS_LABEL: Record<TrackingStatusType, string> = {
  ONLINE_TRACKING: "Online",
  STALE: "Stale (>5m)",
  OFFLINE: "Offline",
  REVOKED: "Revoked",
};

function formatPopupTime(value: Date | string | null): string {
  if (!value) return "Unknown";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "Unknown";
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function MapViewportSync({
  coords,
  focusCoord,
}: {
  coords: LatLngTuple[];
  focusCoord: LatLngTuple | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (focusCoord) {
      map.setView(focusCoord, Math.max(map.getZoom(), 15), { animate: true });
      return;
    }
    const firstCoord = coords[0];
    if (coords.length === 1 && firstCoord) {
      map.setView(firstCoord, 14, { animate: true });
      return;
    }
    if (coords.length > 1) {
      const bounds: LatLngBoundsExpression = coords;
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
    }
  }, [map, coords, focusCoord]);

  return null;
}

export default function LiveTeamMap(props: LiveTeamMapProps) {
  const coords: LatLngTuple[] = useMemo(() => {
    if (props.mode === "live") {
      return props.markers.map((m) => [m.lat, m.lng]);
    }
    return props.routePoints.map((p) => [p.lat, p.lng]);
  }, [props]);

  const focusCoord: LatLngTuple | null = useMemo(() => {
    if (props.mode !== "live" || !props.selectedEmployeeId) return null;
    const match = props.markers.find(
      (m) => m.employeeId === props.selectedEmployeeId,
    );
    return match ? [match.lat, match.lng] : null;
  }, [props]);

  const initialCenter = coords[0] ?? DEFAULT_CENTER;

  return (
    <div className="h-[380px] w-full overflow-hidden rounded-md border border-border md:h-[460px]">
      <MapContainer
        center={initialCenter}
        zoom={DEFAULT_ZOOM}
        scrollWheelZoom
        className="h-full w-full z-0"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapViewportSync coords={coords} focusCoord={focusCoord} />

        {props.mode === "live"
          ? props.markers.map((marker) => {
              const color = STATUS_COLOR[marker.status];
              return (
                <CircleMarker
                  key={marker.employeeId}
                  center={[marker.lat, marker.lng]}
                  radius={9}
                  pathOptions={{
                    color: "#FFFFFF",
                    weight: 2,
                    fillColor: color,
                    fillOpacity: 0.95,
                  }}
                  eventHandlers={{
                    click: () => {
                      props.onSelectEmployee?.(marker.employeeId);
                    },
                  }}
                >
                  <Popup>
                    <div className="min-w-[180px] space-y-1 text-xs">
                      <p className="text-sm font-semibold text-slate-900">
                        {marker.fullName}
                      </p>
                      {marker.employeeCode ? (
                        <p className="text-slate-500">{marker.employeeCode}</p>
                      ) : null}
                      <p className="font-medium" style={{ color }}>
                        Status: {STATUS_LABEL[marker.status]}
                      </p>
                      <p className="text-slate-600">
                        Last ping: {formatPopupTime(marker.lastPingAt)}
                      </p>
                      <p className="text-slate-600">
                        Accuracy:{" "}
                        {marker.accuracy !== null
                          ? `±${Math.round(marker.accuracy)}m`
                          : "—"}
                      </p>
                    </div>
                  </Popup>
                </CircleMarker>
              );
            })
          : null}

        {props.mode === "route" && props.routePoints.length > 0 ? (
          <>
            {props.routePoints.length >= 2 ? (
              <Polyline
                positions={props.routePoints.map((p) => [p.lat, p.lng])}
                pathOptions={{ color: "#2563EB", weight: 4, opacity: 0.85 }}
              />
            ) : null}
            {props.routePoints.map((pt, index) => {
              const isStart = index === 0;
              const isEnd = index === props.routePoints.length - 1;
              const fillColor = isStart
                ? "#10B981"
                : isEnd
                  ? "#DC2626"
                  : "#2563EB";
              const radius = isStart || isEnd ? 8 : 5;
              const label = isStart
                ? "Start"
                : isEnd
                  ? "End"
                  : `Waypoint #${index + 1}`;

              return (
                <CircleMarker
                  key={pt.id}
                  center={[pt.lat, pt.lng]}
                  radius={radius}
                  pathOptions={{
                    color: "#FFFFFF",
                    weight: 2,
                    fillColor,
                    fillOpacity: 0.95,
                  }}
                >
                  <Popup>
                    <div className="min-w-[170px] space-y-1 text-xs">
                      <p className="text-sm font-semibold text-slate-900">
                        {label}
                      </p>
                      <p className="text-slate-600">
                        Time: {formatPopupTime(pt.recordedAt)}
                      </p>
                      <p className="text-slate-600">
                        Coords: {pt.lat.toFixed(5)}, {pt.lng.toFixed(5)}
                      </p>
                      <p className="text-slate-600">
                        Accuracy:{" "}
                        {pt.accuracy !== null
                          ? `±${Math.round(pt.accuracy)}m`
                          : "—"}
                      </p>
                      <p className="text-slate-500">Source: {pt.source}</p>
                    </div>
                  </Popup>
                </CircleMarker>
              );
            })}
          </>
        ) : null}
      </MapContainer>
    </div>
  );
}

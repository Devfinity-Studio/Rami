"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Loader2,
  LogIn,
  MapPin,
  RefreshCw,
  Upload,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc/client";

function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

interface SelfieCheckInPanelProps {
  disabled?: boolean;
  onSubmitCheckIn: (payload: {
    lat: number;
    lng: number;
    accuracy: number;
    selfieDataUrl: string;
  }) => Promise<void>;
}

export function SelfieCheckInPanel({
  disabled = false,
  onSubmitCheckIn,
}: SelfieCheckInPanelProps) {
  const [coords, setCoords] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);
  const [selfieDataUrl, setSelfieDataUrl] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const geofencesQuery = trpc.attendance.listGeofences.useQuery();

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleCaptureLocation = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      toast.error("Geolocation is not supported in this browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
        setLocating(false);
      },
      () => {
        setLocating(false);
        toast.error(
          "Location permission is required to check in. Please enable GPS and try again.",
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  }, []);

  useEffect(() => {
    handleCaptureLocation();
  }, [handleCaptureLocation]);

  const geofenceStatus = useMemo(() => {
    const active = (geofencesQuery.data ?? []).filter((g) => g.isActive);
    if (!coords) {
      return {
        hasGeofences: active.length > 0,
        inside: false,
        label: "Location not captured yet",
      };
    }
    if (active.length === 0) {
      return {
        hasGeofences: false,
        inside: true,
        label: `GPS ready (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`,
      };
    }

    let nearestDist = Number.POSITIVE_INFINITY;
    let nearestName = active[0]!.name;
    let nearestRadius = active[0]!.radiusMeters;

    for (const g of active) {
      const dist = haversineMeters(
        coords.lat,
        coords.lng,
        g.centerLat,
        g.centerLng,
      );
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestName = g.name;
        nearestRadius = g.radiusMeters;
      }
      if (dist <= g.radiusMeters) {
        return {
          hasGeofences: true,
          inside: true,
          label: `Inside ${g.name} (${dist}m / ${g.radiusMeters}m)`,
        };
      }
    }

    return {
      hasGeofences: true,
      inside: false,
      label: `Outside ${nearestName} (${nearestDist}m away, max ${nearestRadius}m)`,
    };
  }, [coords, geofencesQuery.data]);

  const startCamera = async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      toast.error("Camera API unavailable — use the photo upload button.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 50);
    } catch {
      toast.error(
        "Unable to access camera. You can still upload/take a selfie photo below.",
      );
    }
  };

  const captureSnapshot = () => {
    const video = videoRef.current;
    if (!video) return;
    const width = 480;
    const height = Math.max(
      320,
      Math.round((video.videoHeight / Math.max(1, video.videoWidth)) * width),
    );
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.75);
    setSelfieDataUrl(dataUrl);
    stopCamera();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setSelfieDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const canSubmit =
    !disabled &&
    !submitting &&
    Boolean(coords) &&
    Boolean(selfieDataUrl) &&
    geofenceStatus.inside;

  return (
    <div className="space-y-4 rounded-xl border border-border bg-muted/20 p-4">
      {/* Location & Geofence Row */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-sm">
          <MapPin className="h-4 w-4 shrink-0 text-primary" />
          <span className="font-medium">Location & Geofence:</span>
          {coords ? (
            <Badge
              variant={geofenceStatus.inside ? "default" : "destructive"}
              className="gap-1"
            >
              {geofenceStatus.inside ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <XCircle className="h-3.5 w-3.5" />
              )}
              {geofenceStatus.label}
            </Badge>
          ) : (
            <Badge variant="secondary">GPS Required</Badge>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleCaptureLocation}
          disabled={locating}
          className="min-h-[44px]"
        >
          {locating ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="mr-2 h-4 w-4" />
          )}
          {locating ? "Locating..." : "Refresh GPS"}
        </Button>
      </div>

      {/* Selfie Capture */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {!cameraActive && !selfieDataUrl && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void startCamera()}
              className="min-h-[44px]"
            >
              <Camera className="mr-2 h-4 w-4" />
              Open Camera for Selfie
            </Button>
          )}
          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent">
            <Upload className="h-4 w-4" />
            <span>{selfieDataUrl ? "Replace Selfie" : "Take / Upload Photo"}</span>
            <input
              type="file"
              accept="image/*"
              capture="user"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
          {selfieDataUrl && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelfieDataUrl(null)}
              className="min-h-[44px]"
            >
              Clear
            </Button>
          )}
        </div>

        {cameraActive && (
          <div className="space-y-2">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="max-h-64 w-full max-w-sm rounded-lg border bg-black object-cover"
            />
            <div className="flex gap-2">
              <Button
                type="button"
                onClick={captureSnapshot}
                className="min-h-[44px]"
              >
                <Camera className="mr-2 h-4 w-4" />
                Capture Selfie
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={stopCamera}
                className="min-h-[44px]"
              >
                Cancel
              </Button>
            </div>
          </div>
        )}

        {selfieDataUrl && (
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={selfieDataUrl}
              alt="Check-in selfie preview"
              className="h-20 w-20 rounded-lg border object-cover"
            />
            <p className="text-xs text-emerald-700 font-medium">
              Selfie captured and ready for check-in.
            </p>
          </div>
        )}
      </div>

      {/* Final Check-In Button */}
      <Button
        type="button"
        disabled={!canSubmit}
        onClick={async () => {
          if (!coords || !selfieDataUrl) return;
          setSubmitting(true);
          try {
            await onSubmitCheckIn({
              lat: coords.lat,
              lng: coords.lng,
              accuracy: coords.accuracy,
              selfieDataUrl,
            });
          } finally {
            setSubmitting(false);
          }
        }}
        className="min-h-[48px] w-full sm:w-auto"
      >
        {submitting ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <LogIn className="mr-2 h-4 w-4" />
        )}
        {submitting ? "Checking In..." : "Check In with Selfie & GPS"}
      </Button>
    </div>
  );
}

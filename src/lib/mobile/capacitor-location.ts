import { Capacitor } from "@capacitor/core";
import type { BackgroundGeolocationPlugin } from "@capacitor-community/background-geolocation";
import {
  stageOrQueueLocationPing,
  type StagePingResult,
} from "@/lib/location-queue";

export interface LocationWatcherState {
  active: boolean;
  mode: "capacitor" | "web" | "idle";
  watcherId: string | number | null;
}

export type LocationPingEvent = StagePingResult & {
  lat: number;
  lng: number;
  accuracy: number | null;
  recordedAt: string;
};

export interface StartWatcherOptions {
  onPingResult?: (result: LocationPingEvent) => void;
  onRevoked?: () => void;
  onError?: (error: Error) => void;
  distanceFilterMeters?: number;
}

const WEB_THROTTLE_MS = 15_000;

let activeWatcher: LocationWatcherState = {
  active: false,
  mode: "idle",
  watcherId: null,
};

let lastWebPingAt = 0;

export function isNativePlatform(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  return Capacitor.isNativePlatform();
}

export function getShiftLocationWatcherState(): LocationWatcherState {
  return { ...activeWatcher };
}

function notifyQueueUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("rami:location-queue-updated"));
  }
}

export async function stopShiftLocationWatcher(): Promise<void> {
  const { mode, watcherId } = activeWatcher;

  try {
    if (mode === "capacitor" && typeof watcherId === "string") {
      const { registerPlugin } = await import("@capacitor/core");
      const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>(
        "BackgroundGeolocation",
      );
      await BackgroundGeolocation.removeWatcher({ id: watcherId });
    } else if (
      mode === "web" &&
      typeof watcherId === "number" &&
      typeof navigator !== "undefined" &&
      "geolocation" in navigator
    ) {
      navigator.geolocation.clearWatch(watcherId);
    }
  } finally {
    activeWatcher = {
      active: false,
      mode: "idle",
      watcherId: null,
    };
    lastWebPingAt = 0;
  }
}

export async function startShiftLocationWatcher(
  options?: StartWatcherOptions,
): Promise<LocationWatcherState> {
  if (activeWatcher.active) {
    await stopShiftLocationWatcher();
  }

  if (isNativePlatform()) {
    const { registerPlugin } = await import("@capacitor/core");
    const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>(
      "BackgroundGeolocation",
    );

    const watcherId = await BackgroundGeolocation.addWatcher(
      {
        backgroundMessage: "Rami is tracking your active shift location.",
        backgroundTitle: "Rami Shift Tracking Active",
        requestPermissions: true,
        stale: false,
        distanceFilter: options?.distanceFilterMeters ?? 25,
      },
      async (location, error) => {
        if (error) {
          if (error.code === "NOT_AUTHORIZED") {
            options?.onError?.(new Error("Location permission denied"));
          } else {
            options?.onError?.(
              new Error(error.message ?? "Background geolocation error"),
            );
          }
          return;
        }

        if (!location) {
          return;
        }

        const recordedAt = new Date(location.time ?? Date.now()).toISOString();
        const accuracy = location.accuracy ?? null;

        const result = await stageOrQueueLocationPing({
          lat: location.latitude,
          lng: location.longitude,
          accuracy,
          speed: location.speed ?? null,
          heading: location.bearing ?? null,
          recordedAt,
          source: "capacitor_bg",
        });

        notifyQueueUpdated();

        if (result.status === "revoked") {
          await stopShiftLocationWatcher();
          options?.onRevoked?.();
          return;
        }

        options?.onPingResult?.({
          ...result,
          lat: location.latitude,
          lng: location.longitude,
          accuracy,
          recordedAt,
        });
      },
    );

    activeWatcher = {
      active: true,
      mode: "capacitor",
      watcherId,
    };

    return getShiftLocationWatcherState();
  }

  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    activeWatcher = {
      active: false,
      mode: "idle",
      watcherId: null,
    };
    return getShiftLocationWatcherState();
  }

  const watchId = navigator.geolocation.watchPosition(
    async (position) => {
      const now = Date.now();
      if (now - lastWebPingAt < WEB_THROTTLE_MS) {
        return;
      }
      lastWebPingAt = now;

      const lat = position.coords.latitude;
      const lng = position.coords.longitude;
      const accuracy = position.coords.accuracy ?? null;
      const recordedAt = new Date(position.timestamp || now).toISOString();

      const result = await stageOrQueueLocationPing({
        lat,
        lng,
        accuracy,
        speed: position.coords.speed ?? null,
        heading: position.coords.heading ?? null,
        recordedAt,
        source: "web_watch",
      });

      notifyQueueUpdated();

      if (result.status === "revoked") {
        await stopShiftLocationWatcher();
        options?.onRevoked?.();
        return;
      }

      options?.onPingResult?.({
        ...result,
        lat,
        lng,
        accuracy,
        recordedAt,
      });
    },
    (geoError) => {
      options?.onError?.(
        new Error(geoError.message || "Web geolocation error"),
      );
    },
    {
      enableHighAccuracy: true,
      maximumAge: WEB_THROTTLE_MS,
      timeout: WEB_THROTTLE_MS,
    },
  );

  activeWatcher = {
    active: true,
    mode: "web",
    watcherId: watchId,
  };

  return getShiftLocationWatcherState();
}

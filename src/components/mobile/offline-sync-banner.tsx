"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { CloudUpload, Loader2, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  flushOfflineLocationQueue,
  getQueuedLocationCount,
} from "@/lib/location-queue";
import { cn } from "@/lib/utils";

export function OfflineSyncBanner() {
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false,
  );
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [syncing, setSyncing] = useState<boolean>(false);
  const flushingRef = useRef<boolean>(false);

  const refreshQueueCount = useCallback(async () => {
    try {
      const count = await getQueuedLocationCount();
      setPendingCount(count);
    } catch {
      // Ignore IndexedDB errors during SSR or restricted contexts
    }
  }, []);

  const handleFlush = useCallback(async () => {
    if (flushingRef.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    flushingRef.current = true;
    setSyncing(true);
    try {
      const res = await flushOfflineLocationQueue();
      setPendingCount(res.remainingCount);
      if (res.flushedCount > 0) {
        toast.success(
          `Synced ${res.flushedCount} offline location ping(s) to server`,
        );
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("rami:location-queue-updated"));
        }
      }
    } catch {
      toast.error("Failed to sync offline location pings");
    } finally {
      flushingRef.current = false;
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    void refreshQueueCount();

    const onOnline = () => {
      setIsOffline(false);
      void handleFlush();
    };

    const onOffline = () => {
      setIsOffline(true);
    };

    const onQueueUpdated = () => {
      void refreshQueueCount();
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("rami:location-queue-updated", onQueueUpdated);

    let appListenerHandle: { remove: () => Promise<void> } | null = null;
    let cancelled = false;

    if (Capacitor.isNativePlatform()) {
      void import("@capacitor/app")
        .then(({ App }) =>
          App.addListener("appStateChange", ({ isActive }) => {
            if (isActive && typeof navigator !== "undefined" && navigator.onLine) {
              setIsOffline(false);
              void handleFlush();
            }
          }),
        )
        .then((handle) => {
          if (cancelled) {
            void handle.remove();
          } else {
            appListenerHandle = handle;
          }
        })
        .catch(() => undefined);
    }

    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("rami:location-queue-updated", onQueueUpdated);
      if (appListenerHandle) {
        void appListenerHandle.remove();
      }
    };
  }, [handleFlush, refreshQueueCount]);

  if (!isOffline && pendingCount === 0) {
    return null;
  }

  const message = isOffline
    ? pendingCount > 0
      ? `You are offline. ${pendingCount} location ping(s) saved locally and will sync automatically when reconnected.`
      : "You are offline. Location pings will be queued locally until your connection returns."
    : `${pendingCount} offline location ping(s) ready to sync.`;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "border-b px-4 py-2.5 text-sm",
        isOffline
          ? "border-amber-200 bg-amber-50 text-amber-900"
          : "border-blue-200 bg-blue-50 text-blue-900",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {isOffline ? (
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <CloudUpload className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span className="font-medium">{message}</span>
          <Badge
            variant="outline"
            className={cn(
              isOffline
                ? "border-amber-300 bg-amber-100 text-amber-900"
                : "border-blue-300 bg-blue-100 text-blue-900",
            )}
          >
            {pendingCount} queued
          </Badge>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isOffline || syncing}
          onClick={() => void handleFlush()}
          className="min-h-[44px] min-w-[44px] gap-1.5 bg-white text-foreground hover:bg-white/90"
        >
          {syncing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Syncing...</span>
            </>
          ) : (
            <span>Sync Now</span>
          )}
        </Button>
      </div>
    </div>
  );
}

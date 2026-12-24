import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockStageOrQueueLocationPing = vi.fn();
const inMemoryStore = new Map<string, Record<string, unknown>>();

vi.mock("@capacitor/core", () => ({
  Capacitor: {
    isNativePlatform: () => false,
  },
  registerPlugin: vi.fn(),
}));

vi.mock("idb", () => ({
  openDB: vi.fn(async () => ({
    objectStoreNames: { contains: () => true },
    put: vi.fn(async (_store: string, value: { clientPingId: string }) => {
      inMemoryStore.set(value.clientPingId, value);
    }),
    getAllFromIndex: vi.fn(async () => Array.from(inMemoryStore.values())),
    count: vi.fn(async () => inMemoryStore.size),
    transaction: vi.fn(() => ({
      store: {
        delete: vi.fn(async (id: string) => {
          inMemoryStore.delete(id);
        }),
      },
      done: Promise.resolve(),
    })),
  })),
}));

vi.mock("@/lib/location-queue", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/location-queue")>();
  return {
    ...actual,
    stageOrQueueLocationPing: (...args: unknown[]) =>
      mockStageOrQueueLocationPing(...args),
  };
});

import {
  enqueueLocationPing,
  flushOfflineLocationQueue,
} from "@/lib/location-queue";
import {
  openExternalOrBrowser,
  sanitizeFileName,
} from "@/lib/mobile/capacitor-files";
import {
  getShiftLocationWatcherState,
  startShiftLocationWatcher,
  stopShiftLocationWatcher,
} from "@/lib/mobile/capacitor-location";

describe("mobile helpers & location watcher", () => {
  const mockWindowOpen = vi.fn();
  const mockDispatchEvent = vi.fn();
  const mockWatchPosition = vi.fn();
  const mockClearWatch = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    inMemoryStore.clear();

    vi.stubGlobal("window", {
      open: mockWindowOpen,
      dispatchEvent: mockDispatchEvent,
    });
    vi.stubGlobal(
      "CustomEvent",
      class MockCustomEvent {
        type: string;
        constructor(type: string) {
          this.type = type;
        }
      },
    );
    vi.stubGlobal("navigator", {
      geolocation: {
        watchPosition: mockWatchPosition,
        clearWatch: mockClearWatch,
      },
    });
  });

  afterEach(async () => {
    await stopShiftLocationWatcher();
    vi.unstubAllGlobals();
  });

  describe("capacitor-files", () => {
    it("sanitizeFileName strips path traversal and unsafe characters", () => {
      expect(sanitizeFileName("../secret/payslip (2026).pdf")).toBe(
        ".._secret_payslip__2026_.pdf",
      );
      expect(sanitizeFileName("report-2026_12.xlsx")).toBe(
        "report-2026_12.xlsx",
      );
      expect(sanitizeFileName("")).toBe("document");
    });

    it("openExternalOrBrowser falls back to window.open on web", async () => {
      await openExternalOrBrowser("https://example.com/doc.pdf");
      expect(mockWindowOpen).toHaveBeenCalledWith(
        "https://example.com/doc.pdf",
        "_blank",
        "noopener,noreferrer",
      );
    });
  });

  describe("capacitor-location", () => {
    it("starts web watcher, stages pings, and stops cleanly", async () => {
      let capturedSuccess: ((pos: GeolocationPosition) => Promise<void>) | null =
        null;
      mockWatchPosition.mockImplementation((onSuccess) => {
        capturedSuccess = onSuccess;
        return 42;
      });
      mockStageOrQueueLocationPing.mockResolvedValue({
        status: "staged",
        clientPingId: "ping-1",
      });

      const onPingResult = vi.fn();
      const state = await startShiftLocationWatcher({ onPingResult });

      expect(state).toEqual({ active: true, mode: "web", watcherId: 42 });
      expect(getShiftLocationWatcherState()).toEqual({
        active: true,
        mode: "web",
        watcherId: 42,
      });

      expect(capturedSuccess).not.toBeNull();
      await capturedSuccess!({
        coords: {
          latitude: 28.6139,
          longitude: 77.209,
          accuracy: 10,
          altitude: null,
          altitudeAccuracy: null,
          heading: 90,
          speed: 5,
          toJSON: () => ({}),
        },
        timestamp: 1700000000000,
        toJSON: () => ({}),
      });

      expect(mockStageOrQueueLocationPing).toHaveBeenCalledWith(
        expect.objectContaining({
          lat: 28.6139,
          lng: 77.209,
          accuracy: 10,
          source: "web_watch",
        }),
      );
      expect(mockDispatchEvent).toHaveBeenCalled();
      expect(onPingResult).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "staged",
          clientPingId: "ping-1",
          lat: 28.6139,
          lng: 77.209,
        }),
      );

      await stopShiftLocationWatcher();
      expect(mockClearWatch).toHaveBeenCalledWith(42);
      expect(getShiftLocationWatcherState()).toEqual({
        active: false,
        mode: "idle",
        watcherId: null,
      });
    });

    it("automatically stops watcher and invokes onRevoked on 403 revoked status", async () => {
      let capturedSuccess: ((pos: GeolocationPosition) => Promise<void>) | null =
        null;
      mockWatchPosition.mockImplementation((onSuccess) => {
        capturedSuccess = onSuccess;
        return 99;
      });
      mockStageOrQueueLocationPing.mockResolvedValue({
        status: "revoked",
        clientPingId: "ping-revoked",
      });

      const onRevoked = vi.fn();
      const onPingResult = vi.fn();
      await startShiftLocationWatcher({ onRevoked, onPingResult });

      await capturedSuccess!({
        coords: {
          latitude: 28.6139,
          longitude: 77.209,
          accuracy: 12,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: 1700000000000,
        toJSON: () => ({}),
      });

      expect(mockClearWatch).toHaveBeenCalledWith(99);
      expect(onRevoked).toHaveBeenCalledTimes(1);
      expect(onPingResult).not.toHaveBeenCalled();
      expect(getShiftLocationWatcherState()).toEqual({
        active: false,
        mode: "idle",
        watcherId: null,
      });
    });
  });

  describe("flushOfflineLocationQueue", () => {
    it("flushes and removes queued pings on 200 OK and retains on failure", async () => {
      await enqueueLocationPing({
        clientPingId: "offline-1",
        lat: 28.6,
        lng: 77.2,
        accuracy: 15,
        recordedAt: "2026-12-24T12:00:00.000Z",
        source: "web_watch",
      });

      const fetchMock = vi.fn().mockRejectedValueOnce(new Error("Offline"));
      vi.stubGlobal("fetch", fetchMock);

      const failedFlush = await flushOfflineLocationQueue();
      expect(failedFlush).toEqual({ flushedCount: 0, remainingCount: 1 });
      expect(inMemoryStore.size).toBe(1);

      fetchMock.mockResolvedValueOnce({ ok: true, status: 200 });
      const okFlush = await flushOfflineLocationQueue();
      expect(okFlush).toEqual({ flushedCount: 1, remainingCount: 0 });
      expect(inMemoryStore.size).toBe(0);
    });
  });
});

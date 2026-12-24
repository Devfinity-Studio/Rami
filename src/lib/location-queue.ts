import { openDB, type DBSchema, type IDBPDatabase } from "idb";

export interface QueuedLocationPing {
  clientPingId: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  speed?: number | null;
  heading?: number | null;
  recordedAt: string;
  source: string;
}

interface RamiLocationDB extends DBSchema {
  pending_pings: {
    key: string;
    value: QueuedLocationPing;
    indexes: { "by-recordedAt": string };
  };
}

const DB_NAME = "rami-location-db";
const DB_VERSION = 1;
const STORE_NAME = "pending_pings";

let dbPromise: Promise<IDBPDatabase<RamiLocationDB>> | null = null;

function getLocationDb(): Promise<IDBPDatabase<RamiLocationDB>> {
  if (typeof window === "undefined") {
    return Promise.reject(
      new Error("IndexedDB is only available in browser environments."),
    );
  }
  if (!dbPromise) {
    dbPromise = openDB<RamiLocationDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, {
            keyPath: "clientPingId",
          });
          store.createIndex("by-recordedAt", "recordedAt");
        }
      },
    });
  }
  return dbPromise;
}

export async function enqueueLocationPing(
  ping: QueuedLocationPing,
): Promise<void> {
  const db = await getLocationDb();
  await db.put(STORE_NAME, ping);
}

export async function getQueuedLocationPings(): Promise<QueuedLocationPing[]> {
  const db = await getLocationDb();
  return db.getAllFromIndex(STORE_NAME, "by-recordedAt");
}

export async function getQueuedLocationCount(): Promise<number> {
  const db = await getLocationDb();
  return db.count(STORE_NAME);
}

export async function removeQueuedLocationPings(
  clientPingIds: string[],
): Promise<void> {
  if (clientPingIds.length === 0) return;
  const db = await getLocationDb();
  const tx = db.transaction(STORE_NAME, "readwrite");
  for (const id of clientPingIds) {
    await tx.store.delete(id);
  }
  await tx.done;
}

export type StagePingResult =
  | { status: "staged"; clientPingId: string }
  | { status: "queued"; clientPingId: string }
  | { status: "revoked"; clientPingId: string };

/**
 * Attempts to send a GPS ping to /api/location/stage.
 * If tracking is revoked (403), returns "revoked" without queuing.
 * If offline or network/server fails, persists in IndexedDB for later batch-sync.
 */
export async function stageOrQueueLocationPing(
  ping: Omit<QueuedLocationPing, "clientPingId"> & { clientPingId?: string },
): Promise<StagePingResult> {
  const clientPingId =
    ping.clientPingId ??
    (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `ping-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

  const payload: QueuedLocationPing = {
    ...ping,
    clientPingId,
  };

  try {
    const res = await fetch("/api/location/stage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (res.status === 403) {
      return { status: "revoked", clientPingId };
    }

    if (res.ok) {
      return { status: "staged", clientPingId };
    }
  } catch {
    // Fall through to IndexedDB offline queue
  }

  await enqueueLocationPing(payload);
  return { status: "queued", clientPingId };
}

const FLUSH_CHUNK_SIZE = 200;

/**
 * Flushes buffered IndexedDB pings to /api/location/batch-sync in chunks
 * and removes each acknowledged chunk incrementally on HTTP 200 OK.
 */
export async function flushOfflineLocationQueue(): Promise<{
  flushedCount: number;
  remainingCount: number;
}> {
  const points = await getQueuedLocationPings();
  if (points.length === 0) {
    return { flushedCount: 0, remainingCount: 0 };
  }

  let flushedCount = 0;

  try {
    for (let i = 0; i < points.length; i += FLUSH_CHUNK_SIZE) {
      const chunk = points.slice(i, i + FLUSH_CHUNK_SIZE);
      const res = await fetch("/api/location/batch-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ points: chunk }),
      });

      if (!res.ok) {
        break;
      }

      await removeQueuedLocationPings(chunk.map((p) => p.clientPingId));
      flushedCount += chunk.length;
    }

    const remainingCount = await getQueuedLocationCount();
    return { flushedCount, remainingCount };
  } catch {
    const remainingCount = await getQueuedLocationCount().catch(
      () => points.length - flushedCount,
    );
    return { flushedCount, remainingCount };
  }
}

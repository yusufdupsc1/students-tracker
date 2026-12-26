import type { SyncEntity } from "../domain";

const DEFAULT_ECHO_TTL_MS = 12_000;
const MAX_TRACKED_KEYS = 200;

export interface SyncEchoTracker {
  recordSelfPush(
    entity: SyncEntity,
    entityId: string,
    serverVersion?: number,
  ): void;
  isRecentSelfEcho(
    entity: SyncEntity,
    entityId: string,
    incomingVersion?: unknown,
  ): boolean;
  clear(): void;
}

/**
 * Tracks recently pushed `(entity, entityId, version)` tuples with a short TTL
 * so Supabase Realtime self-echoes never trigger redundant Dexie writes or
 * React `useLiveQuery` re-render flashes, while still allowing newer edits
 * from other devices to apply immediately.
 */
export function createSyncEchoTracker(
  nowMs: () => number = () => Date.now(),
  ttlMs: number = DEFAULT_ECHO_TTL_MS,
): SyncEchoTracker {
  const recentSelfPushes = new Map<
    string,
    { version: number; expiresAt: number }
  >();

  function recordSelfPush(
    entity: SyncEntity,
    entityId: string,
    serverVersion?: number,
  ) {
    const now = nowMs();
    const normalizedEntity = entity === "marks" ? "student" : entity;
    recentSelfPushes.set(`${normalizedEntity}:${entityId}`, {
      version: typeof serverVersion === "number" ? serverVersion : 0,
      expiresAt: now + ttlMs,
    });
    if (recentSelfPushes.size > MAX_TRACKED_KEYS) {
      for (const [k, entry] of recentSelfPushes) {
        if (entry.expiresAt <= now) recentSelfPushes.delete(k);
      }
    }
  }

  function isRecentSelfEcho(
    entity: SyncEntity,
    entityId: string,
    incomingVersion?: unknown,
  ): boolean {
    const normalizedEntity = entity === "marks" ? "student" : entity;
    const key = `${normalizedEntity}:${entityId}`;
    const entry = recentSelfPushes.get(key);
    if (!entry) return false;
    if (entry.expiresAt <= nowMs()) {
      recentSelfPushes.delete(key);
      return false;
    }
    if (
      typeof incomingVersion === "number" &&
      entry.version > 0 &&
      incomingVersion > entry.version
    ) {
      return false;
    }
    return true;
  }

  return {
    recordSelfPush,
    isRecentSelfEcho,
    clear: () => recentSelfPushes.clear(),
  };
}

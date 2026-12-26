import { logger } from "./logger";
/** Persistent storage helpers — ensure IndexedDB survives storage pressure and browser restarts */

import { reportError } from "./errorReporter";

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) {
      console.warn(
        "[Storage] navigator.storage.persist not available (non-secure context or old browser)",
      );
      return false;
    }
    if (await navigator.storage.persisted()) {
      logger.info("storage.persist_already_granted", { outcome: "ok" });
      return true;
    }
    const granted = await navigator.storage.persist();
    logger.info("storage.persist_request", {
      outcome: granted ? "granted" : "denied",
    });
    if (!granted) {
      // Try to show a subtle hint in console for debugging
      console.warn(
        "[Storage] Tip: User interaction may be required for persistence in some browsers. Data is still saved in IndexedDB but may be cleared under storage pressure.",
      );
    }
    return granted;
  } catch (e) {
    console.warn("[Storage] persist() failed", e);
    return false;
  }
}

export async function storageStatus(): Promise<{
  usage: number;
  quota: number;
  persisted: boolean;
  usagePercent: number;
} | null> {
  try {
    if (!navigator.storage?.estimate) return null;
    const est = await navigator.storage.estimate();
    const persisted = navigator.storage.persisted
      ? await navigator.storage.persisted()
      : false;
    const usage = est.usage ?? 0;
    const quota = est.quota ?? 0;
    const usagePercent = quota ? Math.round((usage / quota) * 100) : 0;
    return { usage, quota, persisted, usagePercent };
  } catch (err) {
    reportError(err, "persistence.storageStatus");
    return null;
  }
}

// Check if IndexedDB is available and working (with bounded timeout + safe handlers)
export async function checkIndexedDBHealth(timeoutMs = 2500): Promise<{
  available: boolean;
  error?: string | undefined;
}> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      return { available: false, error: "IndexedDB not available" };
    }
    // Try to open a test DB. The SAME name must be used for cleanup —
    // a previous version called Date.now() twice, leaking one empty
    // `health-check-*` database on every single app load.
    const name = "health-check-" + Date.now();
    const test = window.indexedDB.open(name, 1);
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        if (timer !== undefined) clearTimeout(timer);
        fn();
      };
      timer = setTimeout(() => {
        finish(() => reject(new Error("IndexedDB health check timed out")));
      }, timeoutMs);

      test.onupgradeneeded = () => {
        // Fresh temporary database — no object stores needed for availability probe.
      };
      test.onsuccess = () => {
        finish(() => {
          const conn = test.result;
          conn.onversionchange = () => {
            try {
              conn.close();
            } catch (err) {
              reportError(err, "persistence.closeOnVersionChange");
            }
          };
          try {
            conn.close();
            window.indexedDB.deleteDatabase(name);
          } catch (err) {
            reportError(err, "persistence.cleanupHealthProbe");
          }
          resolve();
        });
      };
      test.onerror = () =>
        finish(() => reject(test.error ?? new Error("IndexedDB open failed")));
      test.onblocked = () => finish(() => reject(new Error("blocked")));
    });
    return { available: true };
  } catch (e) {
    if (timer !== undefined) clearTimeout(timer);
    return { available: false, error: (e as Error).message };
  }
}

// Estimate remaining storage and warn if low
export async function getStorageWarning(): Promise<string | null> {
  const status = await storageStatus();
  if (!status) return null;
  if (status.usagePercent > 90)
    return `স্টোরেজ প্রায় পূর্ণ (${status.usagePercent}%) — ব্যাকআপ নিন`;
  if (status.usagePercent > 80) return `স্টোরেজ ${status.usagePercent}% ব্যবহৃত`;
  if (!status.persisted)
    return "স্থায়ী স্টোরেজ অনুমোদিত নয় — ব্রাউজার চাপের সময় ডেটা মুছতে পারে";
  return null;
}

/**
 * Cross-tab mutual exclusion using Web Locks API (navigator.locks).
 * Prevents race conditions during multi-table writes across multiple tabs.
 * Falls back gracefully to direct execution when Web Locks API is unavailable.
 */
export async function withDatabaseLock<T>(
  lockName: string,
  fn: () => Promise<T>,
): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks?.request) {
    return navigator.locks.request(lockName, fn);
  }
  return fn();
}

const CROSS_TAB_CHANNEL_NAME = "bejkhonda-db-sync";

/**
 * Broadcasts a mutation event to other open tabs/windows so they can reactively refresh.
 */
export function notifyCrossTabMutation(
  action: string,
  payload?: unknown,
): void {
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(CROSS_TAB_CHANNEL_NAME);
      channel.postMessage({ action, payload, timestamp: Date.now() });
      channel.close();
    }
  } catch (err) {
    reportError(err, "persistence.notifyCrossTabMutation", { action });
  }
}

/**
 * Subscribes to cross-tab mutation events.
 * Returns an unsubscribe callback function.
 */
export function subscribeCrossTabSync(
  callback: (msg: {
    action: string;
    payload?: unknown;
    timestamp: number;
  }) => void,
): () => void {
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(CROSS_TAB_CHANNEL_NAME);
      channel.onmessage = (event) => {
        if (event.data && typeof event.data.action === "string") {
          callback(event.data);
        }
      };
      return () => {
        channel.close();
      };
    }
  } catch (err) {
    reportError(err, "persistence.subscribeCrossTabSync");
  }
  return () => {};
}

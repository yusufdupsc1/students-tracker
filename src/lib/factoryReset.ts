/**
 * Factory Reset — safe upgrade handling + manual wipe.
 *
 * A previous version WIPED ALL USER DATA (IndexedDB + localStorage) on every
 * version bump with no backup — silent catastrophic data loss on each deploy.
 * That behavior is gone. Upgrades are now non-destructive:
 *
 * - `allyFactoryResetIfNeeded()` only clears stale PWA caches / service
 *   workers on a version change so the new code actually loads, and records
 *   the new version. User data is NEVER touched.
 * - `manualFactoryReset()` is the explicit, double-confirmed wipe behind
 *   Settings → Danger Zone. It clears everything and reloads to /signup.
 */

import { reportError } from "./errorReporter";
import { db } from "../db/schema";
import { normalizeSchoolId } from "./schoolScope";
// Single source of truth for the app version (no more hardcoded drift).
import pkg from "../../package.json";

const APP_VERSION_KEY = "bejkhonda-app-version";
export const APP_VERSION: string =
  (pkg as { version?: string }).version ?? "0.0.0";

export async function allyFactoryResetIfNeeded(): Promise<boolean> {
  try {
    const savedVersion = localStorage.getItem(APP_VERSION_KEY);

    if (!savedVersion) {
      localStorage.setItem(APP_VERSION_KEY, APP_VERSION);
      console.log(
        `[Upgrade] First install v${APP_VERSION} — no migration needed`,
      );
      return false;
    }

    if (savedVersion === APP_VERSION) return false;

    // Version changed — NON-DESTRUCTIVE upgrade path:
    // 1. Clear stale PWA caches + SW registrations so new assets load.
    // 2. Heal data written by older versions (schoolId backfill).
    // 3. Record the new version. No reload needed.
    console.log(
      `[Upgrade] ${savedVersion} → ${APP_VERSION}: refreshing caches (data preserved)`,
    );

    if ("caches" in window) {
      try {
        const names = await caches.keys();
        // Keep active Workbox precache & current HTML fallback cache intact so
        // offline capability is never broken right after an update; Workbox's
        // activate handler cleans up superseded precaches automatically.
        const staleNames = names.filter(
          (n) =>
            !n.startsWith("workbox-precache-") && n !== "bejkhonda-html-v1",
        );
        await Promise.all(staleNames.map((n) => caches.delete(n)));
        console.log("[Upgrade] Outdated CacheStorage cleared ✓");
      } catch (err) {
        reportError(err, "factoryReset.clearStaleCaches");
      }
    }

    if ("serviceWorker" in navigator) {
      try {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(
          regs.map((r) =>
            r.update().catch((err: unknown) => {
              reportError(err, "factoryReset.swUpdate");
              return undefined;
            }),
          ),
        );
      } catch (err) {
        reportError(err, "factoryReset.swGetRegistrations");
      }
    }

    try {
      await normalizeSchoolId();
    } catch (e) {
      reportError(e, "factoryReset.normalizeSchoolId");
    }

    localStorage.setItem(APP_VERSION_KEY, APP_VERSION);
    console.log(
      `[Upgrade] ✅ Upgraded to v${APP_VERSION} — all local data preserved`,
    );
    return false;
  } catch (e) {
    reportError(e, "factoryReset.allyFactoryResetIfNeeded");
    try {
      localStorage.setItem(APP_VERSION_KEY, APP_VERSION);
    } catch (err) {
      reportError(err, "factoryReset.persistAppVersion");
    }
    return false;
  }
}

/**
 * Non-destructive browser cache clear: deletes CacheStorage entries and
 * unregisters Service Workers so the freshest assets load from network,
 * while preserving 100% of IndexedDB and localStorage user data.
 */
export async function clearBrowserCachePreservingData(): Promise<{
  clearedCaches: number;
  unregisteredWorkers: number;
}> {
  let clearedCaches = 0;
  let unregisteredWorkers = 0;

  if (typeof window !== "undefined" && "caches" in window) {
    try {
      const names = await caches.keys();
      await Promise.all(names.map((n) => caches.delete(n)));
      clearedCaches = names.length;
    } catch (err) {
      reportError(err, "factoryReset.clearCaches");
    }
  }

  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        regs.map((r) =>
          r.unregister().catch((err: unknown) => {
            reportError(err, "factoryReset.swUnregister");
            return false;
          }),
        ),
      );
      unregisteredWorkers = regs.length;
    } catch (err) {
      reportError(err, "factoryReset.clearWorkers");
    }
  }

  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(APP_VERSION_KEY, APP_VERSION);
    }
  } catch (err) {
    reportError(err, "factoryReset.saveVersionAfterCacheClear");
  }

  return { clearedCaches, unregisteredWorkers };
}

/**
 * Manual wipe for Settings → Danger Zone (explicit user action only).
 * Clears Dexie + app localStorage + PWA caches, then does a FULL reload to
 * /signup so the app reboots into a clean, freshly-seeded state.
 */
export async function manualFactoryReset(): Promise<void> {
  // 1. Clear app localStorage keys (keep the version key so we don't re-run upgrade logic)
  const keep = new Set([APP_VERSION_KEY]);
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && !keep.has(key)) keys.push(key);
  }
  keys.forEach((k) => localStorage.removeItem(k));

  // 2. Delete IndexedDB
  try {
    db.close();
  } catch (err) {
    reportError(err, "factoryReset.dbClose");
  }
  try {
    await db.delete();
  } catch (e) {
    console.warn("IndexedDB delete warning:", e);
    reportError(e, "factoryReset.dbDelete");
  }
  try {
    indexedDB.deleteDatabase("bejkhonda-school");
  } catch (err) {
    reportError(err, "factoryReset.idbDeleteDatabase");
  }

  // 3. Clear Cache Storage + unregister service workers
  if ("caches" in window) {
    try {
      const names = await caches.keys();
      await Promise.all(names.map((n) => caches.delete(n)));
    } catch (err) {
      reportError(err, "factoryReset.manualClearCaches");
    }
  }
  if ("serviceWorker" in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    } catch (err) {
      reportError(err, "factoryReset.manualUnregisterWorkers");
    }
  }

  // 4. Full reload into a clean state (re-seeds on boot, lands on signup)
  window.location.href = "/signup";
}

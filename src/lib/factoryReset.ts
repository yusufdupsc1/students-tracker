/**
 * Storage Reset — single source of truth for wiping local data.
 *
 * This app keeps 100% of its state in the browser: IndexedDB (Dexie),
 * localStorage, sessionStorage, Cache Storage and the PWA service worker.
 * Whenever a new deploy lands on Vercel, returning browsers may still carry
 * data that belongs to an older schema/layout (old classes, old sessions,
 * legacy Supabase keys). This module keeps every deploy clean:
 *
 *  - `applyAutoResetOnVersionChange()` runs once at boot (see main.tsx).
 *    When the version injected from package.json differs from the version
 *    stored in the browser — or when legacy keys predate version tracking —
 *    it wipes ALL persistent storage once and reloads the page.
 *  - `performManualReset()` powers the "Factory Reset" buttons in Settings
 *    and the FLN Command Center.
 *  - `wipeAllLocalData()` is the shared low-level wipe used by both paths,
 *    so auto and manual resets always clear exactly the same things.
 *
 * `APP_VERSION` is injected from package.json at build time (vite define),
 * so bumping the version in package.json is the ONLY thing needed to force a
 * clean slate on the next Vercel deploy — no second constant to keep in sync.
 */

import { db } from '../db/schema'

export const APP_VERSION: string =
  typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0-dev'

const VERSION_KEY = 'bejkhonda-app-version'
const APP_DB_NAME = 'bejkhonda-school'

/** Key prefixes left behind by older builds (Supabase era, old local keys). */
const LEGACY_KEY_PREFIXES = ['bejkhonda-', 'sb-', 'supabase']

/**
 * Navigation side effects of a reset, isolated so unit tests can stub them
 * (jsdom does not implement real navigation/reload).
 */
export const resetSideEffects = {
  scheduleReload(delayMs = 300): void {
    setTimeout(() => window.location.reload(), delayMs)
  },
  navigate(url: string): void {
    window.location.href = url
    // Safety net: if the navigation is swallowed (SPA already on the route),
    // force a hard reload shortly after.
    setTimeout(() => window.location.reload(), 1000)
  },
}

function readSavedVersion(): string | null {
  try {
    return localStorage.getItem(VERSION_KEY)
  } catch {
    return null
  }
}

function stampVersion(): void {
  try {
    localStorage.setItem(VERSION_KEY, APP_VERSION)
  } catch {
    /* storage unavailable — nothing to stamp */
  }
}

/** True when the browser still holds keys created by older builds. */
function hasLegacyMarkers(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (!key || key === VERSION_KEY) continue
      if (LEGACY_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) return true
    }
  } catch {
    /* ignore */
  }
  return false
}

function deleteDatabaseRaw(name: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.deleteDatabase(name)
      req.onsuccess = () => resolve()
      req.onerror = () => resolve()
      req.onblocked = () => resolve()
    } catch {
      resolve()
    }
  })
}

/** Wipe IndexedDB: the app DB plus anything else enumerable (best effort). */
async function wipeIndexedDB(): Promise<void> {
  // 1. Raw delete of the known app DB FIRST — unlike Dexie's delete() it never
  //    opens the database, so it cannot trip over an unmigratable old schema.
  await deleteDatabaseRaw(APP_DB_NAME)
  // 2. Dexie delete as belt-and-braces (also closes/cleans its connections).
  try {
    await db.delete()
  } catch (e) {
    console.warn('[StorageReset] Dexie db.delete() failed — raw delete already done', e)
  }
  // 3. Enumerate and delete any leftover databases (Chromium-only API).
  try {
    const list = await (
      indexedDB as { databases?: () => Promise<{ name: string }[]> }
    ).databases?.()
    if (Array.isArray(list)) {
      await Promise.all(
        list
          .filter((d) => d.name && d.name !== APP_DB_NAME)
          .map((d) => deleteDatabaseRaw(d.name)),
      )
    }
  } catch {
    /* indexedDB.databases() unsupported — nothing more we can do */
  }
}

/** Wipe every Cache Storage bucket (PWA precache, runtime caches). */
async function wipeCaches(): Promise<void> {
  if (typeof caches === 'undefined') return
  try {
    const names = await caches.keys()
    await Promise.all(names.map((name) => caches.delete(name)))
  } catch {
    /* ignore */
  }
}

/** Unregister all service workers so the next load registers fresh code. */
async function wipeServiceWorkers(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  try {
    const registrations = await navigator.serviceWorker.getRegistrations()
    await Promise.all(registrations.map((reg) => reg.unregister()))
  } catch {
    /* ignore */
  }
}

/**
 * Wipe every piece of persistent local state this app can own:
 * localStorage, sessionStorage, IndexedDB, Cache Storage and service workers.
 */
export async function wipeAllLocalData(): Promise<void> {
  try {
    localStorage.clear()
  } catch {
    /* ignore */
  }
  try {
    sessionStorage.clear()
  } catch {
    /* ignore */
  }
  await wipeIndexedDB()
  await wipeCaches()
  await wipeServiceWorkers()
}

/**
 * Boot-time guard. Wipes local storage once whenever the deployed version has
 * changed (or legacy data predates version tracking) and reloads the page.
 * Returns true when a reset happened — callers must abort initialization.
 */
export async function applyAutoResetOnVersionChange(): Promise<boolean> {
  const saved = readSavedVersion()

  if (saved === APP_VERSION) return false

  if (!saved && !hasLegacyMarkers()) {
    // Genuine first install — remember this version and keep any data.
    stampVersion()
    console.log(`[StorageReset] First install of v${APP_VERSION} — nothing to reset`)
    return false
  }

  console.log(
    `[StorageReset] ${
      saved ? `Version changed ${saved} → ${APP_VERSION}` : 'Legacy local data detected'
    } — wiping all local storage for a clean deploy`,
  )
  await wipeAllLocalData()
  stampVersion()
  resetSideEffects.scheduleReload()
  return true
}

/**
 * Manual factory reset (Settings / FLN Command Center danger zone).
 * Wipes everything, then sends the user back to signup with a fresh app.
 */
export async function performManualReset(redirectTo = '/signup'): Promise<void> {
  await wipeAllLocalData()
  stampVersion()
  console.log(`[StorageReset] Manual factory reset complete — redirecting to ${redirectTo}`)
  resetSideEffects.navigate(redirectTo)
}

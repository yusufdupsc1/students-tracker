/**
 * Factory reset — versioned storage migration for Vercel deploys.
 *
 * When a breaking version ships (package.json version bump), every browser
 * that opens the new build has old IndexedDB/localStorage that may not match
 * the new code. The auto check below wipes local storage ONCE per deploy and
 * reloads, so users get a clean app (fresh sign-up, fresh seed).
 *
 * `performFactoryReset()` is the manual path (Settings / FLN data control).
 */

import pkg from '../../package.json'
import { db, DB_NAME } from '../db/schema'

const APP_VERSION_KEY = 'bejkhonda-app-version'

/** Single source of truth: the app version that triggers resets. */
export const APP_VERSION: string = pkg.version

/** Keys owned by this app (safe to wipe without touching other data). */
function appStorageKeys(): string[] {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key && (key.startsWith('bejkhonda') || key === 'theme')) keys.push(key)
  }
  return keys
}

async function wipeLocalStorage(): Promise<void> {
  appStorageKeys().forEach((k) => localStorage.removeItem(k))
}

// Legacy DB names (older app versions) that must be removed alongside the
// current one so no stale/broken data survives a reset.
const LEGACY_DB_NAMES = ['bejkhonda-school', DB_NAME]

async function wipeIndexedDB(): Promise<void> {
  try {
    await db.delete()
  } catch (e) {
    console.warn('[FactoryReset] db.delete() failed, falling back', e)
  }
  for (const name of LEGACY_DB_NAMES) {
    try {
      indexedDB.deleteDatabase(name)
    } catch {
      // ignore
    }
  }
}

async function wipeCachesAndServiceWorkers(): Promise<void> {
  if ('caches' in window) {
    try {
      const names = await caches.keys()
      await Promise.all(names.map((n) => caches.delete(n)))
    } catch {
      // ignore
    }
  }
  if ('serviceWorker' in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations()
      await Promise.all(regs.map((r) => r.unregister()))
    } catch {
      // ignore
    }
  }
}

/**
 * Auto factory-reset check. Runs on every app start:
 * - first install  -> records version, no reset
 * - same version   -> no reset
 * - new version    -> wipes storage, schedules reload, returns true
 */
export async function allyFactoryResetIfNeeded(): Promise<boolean> {
  try {
    const savedVersion = localStorage.getItem(APP_VERSION_KEY)

    if (!savedVersion) {
      localStorage.setItem(APP_VERSION_KEY, APP_VERSION)
      console.log(`[FactoryReset] First install v${APP_VERSION} — no reset needed`)
      return false
    }
    if (savedVersion === APP_VERSION) return false

    console.log(
      `[FactoryReset] Version change: ${savedVersion} → ${APP_VERSION}. Wiping local storage...`
    )

    await wipeLocalStorage()
    await wipeIndexedDB()
    await wipeCachesAndServiceWorkers()

    localStorage.setItem(APP_VERSION_KEY, APP_VERSION)
    console.log(`[FactoryReset] ✅ Storage wiped for v${APP_VERSION}. Reloading...`)

    // Defer the reload so the console log flushes and the UI can show the
    // init screen before navigating away.
    setTimeout(() => window.location.reload(), 500)
    return true
  } catch (e) {
    console.error('[FactoryReset] Failed', e)
    // Even on error, record the version to avoid a reset loop.
    try {
      localStorage.setItem(APP_VERSION_KEY, APP_VERSION)
    } catch {
      // ignore
    }
    return false
  }
}

/**
 * Manual factory reset (user-initiated): wipes everything and navigates to
 * sign-up. Unlike the auto check, it resets even when the version matches.
 */
export async function performFactoryReset(): Promise<void> {
  localStorage.setItem(APP_VERSION_KEY, APP_VERSION)
  await wipeLocalStorage()
  await wipeIndexedDB()
  await wipeCachesAndServiceWorkers()
  window.location.href = '/signup'
}

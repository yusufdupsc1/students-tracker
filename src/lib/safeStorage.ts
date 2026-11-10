import { reportError } from "./errorReporter";

/**
 * Centralized registry of application localStorage keys so factoryReset,
 * diagnostics, and storage consumers never drift or leak keys.
 */
export const STORAGE_KEYS = {
  APP_VERSION: "bejkhonda-app-version",
  THEME: "theme",
  SESSION: "bejkhonda-session",
  CLOUD_AUTH: "bejkhonda-cloud-auth",
  RECENT_SEARCHES: "bejkhonda-recent-searches",
  LAST_BACKUP: "bejkhonda-last-backup",
  ISSUED_DOCUMENTS: "bejkhonda-issued-documents-v1",
} as const;

function resolveStorage(custom?: Storage | undefined): Storage | null {
  if (custom) return custom;
  if (typeof globalThis !== "undefined" && "localStorage" in globalThis) {
    try {
      return globalThis.localStorage;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Quota-safe and private-browsing-safe localStorage read.
 */
export function safeGetItem(
  key: string,
  storage?: Storage | undefined,
): string | null {
  const target = resolveStorage(storage);
  if (!target) return null;
  try {
    return target.getItem(key);
  } catch (err) {
    reportError(err, "safeStorage.getItem", { key });
    return null;
  }
}

/**
 * Quota-safe and private-browsing-safe localStorage write.
 * Returns true if persisted, false if blocked or quota exceeded.
 */
export function safeSetItem(
  key: string,
  value: string,
  storage?: Storage | undefined,
): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    target.setItem(key, value);
    return true;
  } catch (err) {
    reportError(err, "safeStorage.setItem", { key });
    return false;
  }
}

/**
 * Safe localStorage remove that never throws in restricted environments.
 */
export function safeRemoveItem(
  key: string,
  storage?: Storage | undefined,
): boolean {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    target.removeItem(key);
    return true;
  } catch (err) {
    reportError(err, "safeStorage.removeItem", { key });
    return false;
  }
}

/**
 * Reads and parses JSON from storage safely, returning fallback on missing/corrupt data.
 */
export function safeGetJson<T>(
  key: string,
  fallback: T,
  storage?: Storage | undefined,
): T {
  const raw = safeGetItem(key, storage);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch (err) {
    reportError(err, "safeStorage.getJson", { key });
    return fallback;
  }
}

/**
 * Serializes and writes JSON to storage safely without throwing QuotaExceededError.
 */
export function safeSetJson(
  key: string,
  value: unknown,
  storage?: Storage | undefined,
): boolean {
  try {
    return safeSetItem(key, JSON.stringify(value), storage);
  } catch (err) {
    reportError(err, "safeStorage.setJson", { key });
    return false;
  }
}

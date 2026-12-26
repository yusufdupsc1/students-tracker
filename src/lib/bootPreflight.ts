import {
  DB_INIT_TIMEOUT_MS,
  db,
  openDatabaseSafely,
  type SafeDbOpenResult,
} from "../db/schema";
import type { ValidatedEnvConfig } from "./boundarySchemas";
import { reportError } from "./errorReporter";
import {
  FatalError,
  TransientError,
  ValidationError,
  type AppError,
} from "./errors";

// Single source of truth: always derived from the live Dexie schema definition
// in src/db/schema.ts so future schema upgrades never drift out of sync.
export const APP_SUPPORTED_SCHEMA_VERSION = db.verno;
export const IDB_NATIVE_VERSION_MULTIPLIER = 10;
export const MIN_REQUIRED_STORAGE_BYTES = 512 * 1024; // 512 KB headroom

export type PreflightCheckId =
  | "env"
  | "crypto_subtle"
  | "indexeddb"
  | "schema_version"
  | "storage_quota"
  | "database_open";

export interface PreflightCheckResult {
  readonly id: PreflightCheckId;
  readonly labelBn: string;
  readonly labelEn: string;
  readonly ok: boolean;
  readonly code: string;
  readonly messageBn: string;
  readonly messageEn: string;
  readonly fixBn?: string | undefined;
  readonly fixEn?: string | undefined;
  readonly error?: AppError | undefined;
}

export interface PreflightStorageInfo {
  readonly persisted: boolean | null;
  readonly quotaBytes: number | null;
  readonly usageBytes: number | null;
}

export interface PreflightReport {
  readonly ok: boolean;
  readonly checkedAt: string;
  readonly checks: readonly PreflightCheckResult[];
  readonly blockingFailure: PreflightCheckResult | null;
  readonly envConfig: ValidatedEnvConfig | null;
  readonly storageInfo: PreflightStorageInfo;
  readonly existingSchemaVersion: number | null;
  readonly supportedSchemaVersion: number;
}

export interface BootPreflightDeps {
  readonly env?: Record<string, unknown>;
  readonly indexedDB?:
    | (Pick<IDBFactory, "open"> & {
        readonly databases?: IDBFactory["databases"] | undefined;
      })
    | null;
  readonly crypto?: {
    readonly subtle?: { readonly digest?: unknown };
    readonly getRandomValues?: unknown;
  } | null;
  readonly storage?: {
    readonly estimate?: () => Promise<{ quota?: number; usage?: number }>;
    readonly persisted?: () => Promise<boolean>;
  } | null;
  readonly dbName?: string;
  readonly supportedSchemaVersion?: number;
  readonly minFreeBytes?: number;
  readonly openDb?: (timeoutMs: number) => Promise<SafeDbOpenResult>;
  readonly skipDbOpenCheck?: boolean;
}

async function detectExistingSchemaVersion(
  idb: Pick<IDBFactory, "open"> & {
    readonly databases?: IDBFactory["databases"] | undefined;
  },
  dbName: string,
): Promise<{ version: number | null; probeError?: unknown }> {
  if (typeof idb.databases === "function") {
    try {
      const list = await idb.databases();
      const match = list.find((entry) => entry.name === dbName);
      return {
        // Dexie stores native version in idb.databases(); normalize to Dexie-level.
        version:
          typeof match?.version === "number"
            ? Math.round(match.version / IDB_NATIVE_VERSION_MULTIPLIER)
            : 0,
      };
    } catch (err) {
      return { version: null, probeError: err };
    }
  }

  return new Promise((resolve) => {
    let createdNew = false;
    try {
      const req = idb.open(dbName);
      req.onupgradeneeded = () => {
        // Database did not exist yet; abort so we do not leave an empty phantom DB behind.
        createdNew = true;
        try {
          req.transaction?.abort();
        } catch {
          // Ignore abort errors and resolve version 0 below.
        }
      };
      req.onsuccess = () => {
        const conn = req.result;
        const nativeVersion = conn.version;
        // Dexie multiplies declared version by 10 for native IndexedDB.
        // Normalize to Dexie-level version for comparison.
        const dexieVersion = createdNew
          ? 0
          : Math.round(nativeVersion / IDB_NATIVE_VERSION_MULTIPLIER);
        conn.close();
        resolve({ version: dexieVersion });
      };
      req.onblocked = () => {
        resolve({
          version: null,
          probeError: new TransientError({
            code: "PREFLIGHT_DB_BLOCKED",
            userMessage: {
              bn: "অন্য ট্যাবে ডাটাবেস লক হয়ে আছে",
              en: "Database probe blocked by another open tab",
            },
          }),
        });
      };
      req.onerror = () => {
        if (createdNew) {
          resolve({ version: 0 });
          return;
        }
        resolve({
          version: null,
          probeError: req.error ?? new Error("IndexedDB probe failed"),
        });
      };
    } catch (err) {
      resolve({ version: null, probeError: err });
    }
  });
}

function getDefaultEnv(): Record<string, unknown> {
  try {
    return ((import.meta as { env?: Record<string, unknown> }).env ??
      {}) as Record<string, unknown>;
  } catch (err) {
    reportError(err, "bootPreflight.readImportMetaEnv");
    return {};
  }
}

/**
 * Validates critical runtime invariants BEFORE mounting the UI shell:
 * 1. Zod environment variable schema
 * 2. Web Crypto (`crypto.subtle`) availability for auth & encrypted backups
 * 3. IndexedDB availability & read/open probe
 * 4. Browser storage quota/persistence health
 * 5. IndexedDB schema version compatibility (rejects unsupported future versions)
 * 6. Safe Dexie database open with timeout guard
 */
export async function runBootPreflight(
  deps: BootPreflightDeps = {},
): Promise<PreflightReport> {
  const checks: PreflightCheckResult[] = [];
  const rawEnv = deps.env ?? getDefaultEnv();
  const idb =
    deps.indexedDB !== undefined
      ? deps.indexedDB
      : typeof indexedDB !== "undefined"
        ? indexedDB
        : null;
  const cryptoObj =
    deps.crypto !== undefined
      ? deps.crypto
      : typeof globalThis.crypto !== "undefined"
        ? globalThis.crypto
        : null;
  const storageApi =
    deps.storage !== undefined
      ? deps.storage
      : typeof navigator !== "undefined" && navigator.storage
        ? navigator.storage
        : null;
  const dbName = deps.dbName ?? db.name;
  const maxSchema = deps.supportedSchemaVersion ?? APP_SUPPORTED_SCHEMA_VERSION;
  const minFreeBytes = deps.minFreeBytes ?? MIN_REQUIRED_STORAGE_BYTES;

  // 1. Environment variables validation (Zod)
  let envConfig: ValidatedEnvConfig | null = null;
  try {
    // Lazy: keeps zod/boundarySchemas out of the initial bundle (budget guard).
    const { validateEnvVars } = await import("./boundarySchemas");
    envConfig = validateEnvVars(rawEnv);
    checks.push({
      id: "env",
      labelBn: "এনভায়রনমেন্ট কনফিগারেশন",
      labelEn: "Environment variables",
      ok: true,
      code: "ENV_OK",
      messageBn: "এনভায়রনমেন্ট ভেরিয়েবল বৈধ",
      messageEn: "Environment configuration valid",
    });
  } catch (err) {
    const appErr =
      err instanceof ValidationError
        ? err
        : new ValidationError({
            code: "PREFLIGHT_ENV_INVALID",
            userMessage: {
              bn: "এনভায়রনমেন্ট ভেরিয়েবল কনফিগারেশন সঠিক নয়",
              en: "Invalid environment configuration",
            },
            cause: err,
          });
    reportError(appErr, "bootPreflight.env");
    checks.push({
      id: "env",
      labelBn: "এনভায়রনমেন্ট কনফিগারেশন",
      labelEn: "Environment variables",
      ok: false,
      code: appErr.code,
      messageBn: appErr.userMessage.bn,
      messageEn: appErr.userMessage.en,
      fixBn:
        "VITE_SUPABASE_URL এবং VITE_SUPABASE_ANON_KEY একসাথে ও বৈধ http/https URL হিসেবে সেট করে রিবিল্ড করুন।",
      fixEn:
        "Set both VITE_SUPABASE_URL (valid http/https URL) and VITE_SUPABASE_ANON_KEY together, or leave both empty for offline-only mode.",
      error: appErr,
    });
  }

  // 2. Web Crypto (`crypto.subtle`) check
  const hasCryptoSubtle =
    cryptoObj !== null &&
    typeof cryptoObj.subtle?.digest === "function" &&
    typeof cryptoObj.getRandomValues === "function";
  if (hasCryptoSubtle) {
    checks.push({
      id: "crypto_subtle",
      labelBn: "নিরাপদ ক্রিপ্টো এপিআই (crypto.subtle)",
      labelEn: "Web Crypto (crypto.subtle)",
      ok: true,
      code: "CRYPTO_OK",
      messageBn: "crypto.subtle সক্রিয় আছে",
      messageEn: "Web Crypto API available",
    });
  } else {
    const appErr = new FatalError({
      code: "PREFLIGHT_CRYPTO_UNAVAILABLE",
      userMessage: {
        bn: "ব্রাউজারে Web Crypto (crypto.subtle) অনুপলব্ধ — লগইন ও এনক্রিপশন চালানো সম্ভব নয়।",
        en: "crypto.subtle is unavailable in this browser context.",
      },
    });
    reportError(appErr, "bootPreflight.cryptoSubtle");
    checks.push({
      id: "crypto_subtle",
      labelBn: "নিরাপদ ক্রিপ্টো এপিআই (crypto.subtle)",
      labelEn: "Web Crypto (crypto.subtle)",
      ok: false,
      code: appErr.code,
      messageBn: appErr.userMessage.bn,
      messageEn: appErr.userMessage.en,
      fixBn:
        "অ্যাপটি নিরাপদ HTTPS (অথবা localhost) ঠিকানায় ও আধুনিক ব্রাউজারে খুলুন।",
      fixEn:
        "Serve and open the application over HTTPS (or localhost) in a modern browser.",
      error: appErr,
    });
  }

  // 3. IndexedDB availability + 4. Schema version compatibility
  let existingSchemaVersion: number | null = null;
  if (!idb || typeof idb.open !== "function") {
    const appErr = new FatalError({
      code: "PREFLIGHT_INDEXEDDB_UNAVAILABLE",
      userMessage: {
        bn: "এই ব্রাউজারে IndexedDB অনুপলব্ধ — অফলাইন ডাটাবেস চালু করা যাচ্ছে না।",
        en: "IndexedDB is unavailable in this environment.",
      },
    });
    reportError(appErr, "bootPreflight.indexeddb");
    checks.push({
      id: "indexeddb",
      labelBn: "IndexedDB ডাটাবেস",
      labelEn: "IndexedDB availability",
      ok: false,
      code: appErr.code,
      messageBn: appErr.userMessage.bn,
      messageEn: appErr.userMessage.en,
      fixBn:
        "প্রাইভেট/ইনকগনিটো মোড বন্ধ করুন এবং ব্রাউজার সেটিংস থেকে সাইট স্টোরেজ/কুকি অনুমতি দিন।",
      fixEn:
        "Exit Private/Incognito mode and allow Site Data / IndexedDB storage in browser settings.",
      error: appErr,
    });
  } else {
    const probe = await detectExistingSchemaVersion(idb, dbName);
    if (probe.probeError && probe.version === null) {
      const appErr = new FatalError({
        code: "PREFLIGHT_INDEXEDDB_UNAVAILABLE",
        userMessage: {
          bn: "IndexedDB অ্যাক্সেস করা যাচ্ছে না (স্টোরেজ অনুমতি বা লক সমস্যা)।",
          en: "IndexedDB failed accessibility probe.",
        },
        cause: probe.probeError,
      });
      reportError(appErr, "bootPreflight.indexeddbProbe");
      checks.push({
        id: "indexeddb",
        labelBn: "IndexedDB ডাটাবেস",
        labelEn: "IndexedDB availability",
        ok: false,
        code: appErr.code,
        messageBn: appErr.userMessage.bn,
        messageEn: appErr.userMessage.en,
        fixBn:
          "অ্যাপের অন্য সব ট্যাব বন্ধ করুন, ব্রাউজার স্টোরেজ অনুমতি পরীক্ষা করুন এবং পেজ রিফ্রেশ করুন।",
        fixEn:
          "Close other tabs for this app, verify storage permissions, and reload.",
        error: appErr,
      });
    } else {
      checks.push({
        id: "indexeddb",
        labelBn: "IndexedDB ডাটাবেস",
        labelEn: "IndexedDB availability",
        ok: true,
        code: "INDEXEDDB_OK",
        messageBn: "IndexedDB সচল আছে",
        messageEn: "IndexedDB available",
      });

      existingSchemaVersion = probe.version;
      if (existingSchemaVersion !== null && existingSchemaVersion > maxSchema) {
        const nativeVersion =
          existingSchemaVersion * IDB_NATIVE_VERSION_MULTIPLIER;
        const appErr = new FatalError({
          code: "PREFLIGHT_UNSUPPORTED_SCHEMA",
          userMessage: {
            bn: `ডাটাবেস স্কিমা ভার্সন (নেটিভ ${nativeVersion} / ডেক্সি ${existingSchemaVersion}) বর্তমান অ্যাপের চেয়ে নতুন (সর্বোচ্চ সমর্থিত: ${maxSchema})।`,
            en: `Unsupported IndexedDB schema version (native ${nativeVersion} / dexie ${existingSchemaVersion}) exceeds max supported (${maxSchema}).`,
          },
          context: {
            existingSchemaVersion,
            nativeVersion,
            supportedSchemaVersion: maxSchema,
          },
        });
        reportError(appErr, "bootPreflight.schemaVersion");
        checks.push({
          id: "schema_version",
          labelBn: "ডাটাবেস স্কিমা সামঞ্জস্য",
          labelEn: "Schema version compatibility",
          ok: false,
          code: appErr.code,
          messageBn: appErr.userMessage.bn,
          messageEn: appErr.userMessage.en,
          // Recovery is guided by the failure screen (rescue backup export
          // + confirmed wipe). Never instruct a teacher to use the console.
          fixBn:
            'প্রথমে নিচের "অ্যাপ আপডেট ও রিলোড করুন" বোতামে ক্লিক করে পুরনো ব্রাউজার ক্যাশ পরিষ্কার করুন (কোনো ডেটা মুছবে না)। এতেও সমাধান না হলে "উদ্ধার ব্যাকআপ" নিয়ে তারপর চাইলে ডেটাবেস রিসেট করতে পারেন।',
          fixEn:
            'Click "Update App & Reload" below first to clear stale browser cache without losing any data. Only if that fails, download a rescue backup before clearing the database.',
          error: appErr,
        });
      } else {
        checks.push({
          id: "schema_version",
          labelBn: "ডাটাবেস স্কিমা সামঞ্জস্য",
          labelEn: "Schema version compatibility",
          ok: true,
          code: "SCHEMA_OK",
          messageBn: "ডাটাবেস স্কিমা সমর্থিত",
          messageEn: "Database schema version supported",
        });
      }
    }
  }

  // 5. Storage quota & persistence check
  const storageInfo: {
    persisted: boolean | null;
    quotaBytes: number | null;
    usageBytes: number | null;
  } = {
    persisted: null,
    quotaBytes: null,
    usageBytes: null,
  };

  if (storageApi?.persisted) {
    try {
      storageInfo.persisted = await storageApi.persisted();
    } catch (err) {
      reportError(err, "bootPreflight.storagePersisted");
      storageInfo.persisted = null;
    }
  }

  if (storageApi?.estimate) {
    try {
      const est = await storageApi.estimate();
      const quota = typeof est.quota === "number" ? est.quota : null;
      const usage = typeof est.usage === "number" ? est.usage : 0;
      storageInfo.quotaBytes = quota;
      storageInfo.usageBytes = typeof est.usage === "number" ? est.usage : null;

      if (quota !== null && (quota === 0 || quota - usage < minFreeBytes)) {
        const appErr = new TransientError({
          code: "PREFLIGHT_STORAGE_EXHAUSTED",
          userMessage: {
            bn: "ডিভাইস বা ব্রাউজারে প্রয়োজনীয় স্টোরেজ স্পেস নেই (কোটা পূর্ণ)।",
            en: "Insufficient browser storage quota available.",
          },
          context: { quotaBytes: quota, usageBytes: usage, minFreeBytes },
        });
        reportError(appErr, "bootPreflight.storageQuota");
        checks.push({
          id: "storage_quota",
          labelBn: "স্টোরেজ কোটা ও স্থায়িত্ব",
          labelEn: "Storage quota",
          ok: false,
          code: appErr.code,
          messageBn: appErr.userMessage.bn,
          messageEn: appErr.userMessage.en,
          fixBn:
            "ডিভাইসে অন্তত ৫-১০ MB ফাঁকা জায়গা তৈরি করুন অথবা ব্রাউজারের পুরোনো অপ্রয়োজনীয় ক্যাশ মুছে রিলোড করুন।",
          fixEn:
            "Free up device disk space or clear unused site caches, then reload.",
          error: appErr,
        });
      } else {
        checks.push({
          id: "storage_quota",
          labelBn: "স্টোরেজ কোটা ও স্থায়িত্ব",
          labelEn: "Storage quota",
          ok: true,
          code: "STORAGE_OK",
          messageBn: "পর্যাপ্ত স্টোরেজ কোটা রয়েছে",
          messageEn: "Storage quota sufficient",
        });
      }
    } catch (err) {
      const appErr = new FatalError({
        code: "PREFLIGHT_STORAGE_BLOCKED",
        userMessage: {
          bn: "ব্রাউজার স্টোরেজ এপিআই অ্যাক্সেস ব্লক করা হয়েছে।",
          en: "Browser storage API threw a security/access error.",
        },
        cause: err,
      });
      reportError(appErr, "bootPreflight.storageEstimate");
      checks.push({
        id: "storage_quota",
        labelBn: "স্টোরেজ কোটা ও স্থায়িত্ব",
        labelEn: "Storage quota",
        ok: false,
        code: appErr.code,
        messageBn: appErr.userMessage.bn,
        messageEn: appErr.userMessage.en,
        fixBn:
          "ব্রাউজারে সাইটের জন্য স্টোরেজ/ডেটা অনুমতি চালু করুন এবং ইনকগনিটো মোড বন্ধ করুন।",
        fixEn:
          "Enable storage access in browser permissions and avoid restricted sandbox/private windows.",
        error: appErr,
      });
    }
  } else {
    checks.push({
      id: "storage_quota",
      labelBn: "স্টোরেজ কোটা ও স্থায়িত্ব",
      labelEn: "Storage quota",
      ok: true,
      code: "STORAGE_ESTIMATE_UNSUPPORTED",
      messageBn: "স্টোরেজ এস্টিমেট এপিআই অনুপলব্ধ (বেসিক মোড)",
      messageEn: "Storage estimate API unavailable in browser",
    });
  }

  // 6. Safe database open check (only if IndexedDB & schema checks succeeded)
  const idbPassed = checks.find((c) => c.id === "indexeddb")?.ok ?? false;
  const schemaPassed =
    checks.find((c) => c.id === "schema_version")?.ok ?? false;
  if (!deps.skipDbOpenCheck && idbPassed && schemaPassed) {
    const opener = deps.openDb ?? openDatabaseSafely;
    const dbOpen = await opener(DB_INIT_TIMEOUT_MS);
    if (!dbOpen.ok) {
      const appErr = new FatalError({
        code: dbOpen.timedOut
          ? "PREFLIGHT_DB_TIMEOUT"
          : "PREFLIGHT_DB_OPEN_FAILED",
        userMessage: {
          bn: dbOpen.timedOut
            ? "ডাটাবেস চালু হতে অতিরিক্ত সময় নিচ্ছে — অন্য ট্যাব বা ব্রাউজার লক থাকতে পারে।"
            : `ডাটাবেস চালু করা যায়নি: ${dbOpen.error ?? "অজানা ত্রুটি"}`,
          en: dbOpen.timedOut
            ? "IndexedDB open timed out."
            : `IndexedDB failed to open: ${dbOpen.error ?? "unknown"}`,
        },
        context: { timedOut: Boolean(dbOpen.timedOut), rawError: dbOpen.error },
      });
      reportError(appErr, "bootPreflight.databaseOpen");
      checks.push({
        id: "database_open",
        labelBn: "ডাটাবেস সংযোগ",
        labelEn: "Database open",
        ok: false,
        code: appErr.code,
        messageBn: appErr.userMessage.bn,
        messageEn: appErr.userMessage.en,
        fixBn:
          "অন্য ট্যাবগুলো বন্ধ করে 'পুনরায় চেষ্টা' বাটনে ক্লিক করুন; সমস্যা থাকলে ব্রাউজার রিস্টার্ট করুন।",
        fixEn:
          "Close other open tabs of this app and click Retry, or restart your browser.",
        error: appErr,
      });
    } else {
      checks.push({
        id: "database_open",
        labelBn: "ডাটাবেস সংযোগ",
        labelEn: "Database open",
        ok: true,
        code: "DB_OPEN_OK",
        messageBn: "ডাটাবেস সফলভাবে চালু হয়েছে",
        messageEn: "Database opened cleanly",
      });
    }
  }

  const blockingFailure = checks.find((c) => !c.ok) ?? null;
  return {
    ok: blockingFailure === null,
    checkedAt: new Date().toISOString(),
    checks,
    blockingFailure,
    envConfig,
    storageInfo,
    existingSchemaVersion,
    supportedSchemaVersion: maxSchema,
  };
}

export async function clearAppIndexedDB(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  if (typeof indexedDB.databases !== "function") return;
  try {
    const list = await indexedDB.databases();
    await Promise.all(
      list
        // Scope strictly to this app's database. Deleting every database
        // on the origin could destroy unrelated apps' offline data.
        .filter((entry) => entry.name === db.name)
        .map((entry) => {
          return new Promise<void>((resolve) => {
            const req = indexedDB.deleteDatabase(entry.name!);
            req.onsuccess = () => resolve();
            req.onerror = () => resolve();
            req.onblocked = () => resolve();
          });
        }),
    );
  } catch {
    // Best effort cleanup
  }
}

/**
 * Raw rescue export of every object store in the app database, read through
 * raw IndexedDB (no Dexie version negotiation). This works even when the
 * on-device schema is NEWER than this build supports — exactly the
 * preflight failure case — where Dexie itself cannot open the database.
 * The result is raw salvage data for support/manual recovery, not a
 * normal restorable backup.
 */
export interface RawIndexedDbRescueExport {
  readonly exportedAt: string;
  readonly database: string;
  readonly version: number | null;
  readonly stores: Readonly<Record<string, readonly unknown[]>>;
}

export async function exportRawIndexedDbBackup(
  databaseName: string = db.name,
  idb: IDBFactory | undefined = typeof indexedDB === "undefined"
    ? undefined
    : indexedDB,
): Promise<RawIndexedDbRescueExport> {
  if (!idb) {
    throw new Error("IndexedDB is not available in this browser.");
  }

  const rawDb = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = idb.open(databaseName);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(
        req.error ?? new Error("Failed to open database for rescue export."),
      );
  });

  try {
    const stores: Record<string, unknown[]> = {};
    for (const storeName of Array.from(rawDb.objectStoreNames)) {
      stores[storeName] = await new Promise<unknown[]>((resolve, reject) => {
        const req = rawDb
          .transaction(storeName, "readonly")
          .objectStore(storeName)
          .getAll();
        req.onsuccess = () => resolve(req.result as unknown[]);
        req.onerror = () =>
          reject(
            req.error ??
              new Error(
                `Failed to read store "${storeName}" for rescue export.`,
              ),
          );
      });
    }
    return {
      exportedAt: new Date().toISOString(),
      database: databaseName,
      version: rawDb.version,
      stores,
    };
  } finally {
    rawDb.close();
  }
}

/** Export a raw rescue backup and download it as a JSON file. */
export async function downloadRawRescueBackup(): Promise<void> {
  const data = await exportRawIndexedDbBackup();
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const blob = new Blob([JSON.stringify(data)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `bejkhonda-rescue-backup-${stamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

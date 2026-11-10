import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  APP_SUPPORTED_SCHEMA_VERSION,
  exportRawIndexedDbBackup,
  runBootPreflight,
  type BootPreflightDeps,
} from "./bootPreflight";
import { PreflightFailureScreen } from "../components/templates/PreflightFailureScreen";
import { clearErrorEvents, getRecentErrorEvents } from "./errorReporter";

function makeHealthyDeps(
  overrides: Partial<BootPreflightDeps> = {},
): BootPreflightDeps {
  return {
    env: {},
    crypto: {
      subtle: { digest: async () => new ArrayBuffer(32) },
      getRandomValues: (arr: Uint8Array) => arr,
    },
    indexedDB: {
      databases: async () => [
        {
          name: "BejkhondaResultDB",
          version: APP_SUPPORTED_SCHEMA_VERSION * 10,
        },
      ],
      open: (() => {
        throw new Error("databases() should be used when present");
      }) as unknown as IDBFactory["open"],
    },
    storage: {
      persisted: async () => true,
      estimate: async () => ({
        quota: 500 * 1024 * 1024,
        usage: 5 * 1024 * 1024,
      }),
    },
    dbName: "BejkhondaResultDB",
    openDb: async () => ({ ok: true, timedOut: false, blocked: false }),
    ...overrides,
  };
}

describe("runBootPreflight failure matrix & recovery UI", () => {
  beforeEach(() => {
    clearErrorEvents();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("passes cleanly when all runtime prerequisites are healthy", async () => {
    const report = await runBootPreflight(makeHealthyDeps());
    expect(report.ok).toBe(true);
    expect(report.blockingFailure).toBeNull();
    expect(report.checks.every((c) => c.ok)).toBe(true);
    expect(report.existingSchemaVersion).toBe(APP_SUPPORTED_SCHEMA_VERSION);
    expect(report.storageInfo.persisted).toBe(true);
    expect(report.envConfig).toEqual({ supabase: null });
  });

  it("fails env check on half-configured or malformed Supabase env vars", async () => {
    const halfConfigured = await runBootPreflight(
      makeHealthyDeps({
        env: { VITE_SUPABASE_URL: "https://example.supabase.co" },
      }),
    );
    expect(halfConfigured.ok).toBe(false);
    expect(halfConfigured.blockingFailure?.id).toBe("env");
    expect(halfConfigured.blockingFailure?.code).toBe(
      "SCHEMA_VALIDATION_ERROR",
    );

    const badProtocol = await runBootPreflight(
      makeHealthyDeps({
        env: {
          VITE_SUPABASE_URL: "ftp://example.supabase.co",
          VITE_SUPABASE_ANON_KEY: "anon-key",
        },
      }),
    );
    expect(badProtocol.ok).toBe(false);
    expect(badProtocol.checks.find((c) => c.id === "env")?.ok).toBe(false);
  });

  it("fails crypto_subtle check when Web Crypto API is unavailable", async () => {
    const report = await runBootPreflight(
      makeHealthyDeps({
        crypto: { getRandomValues: (arr: Uint8Array) => arr },
      }),
    );
    expect(report.ok).toBe(false);
    expect(report.blockingFailure?.id).toBe("crypto_subtle");
    expect(report.blockingFailure?.code).toBe("PREFLIGHT_CRYPTO_UNAVAILABLE");
    expect(report.blockingFailure?.fixEn).toContain("HTTPS");
  });

  it("fails indexeddb check when IndexedDB is missing or probe fails/blocks", async () => {
    const missingIdb = await runBootPreflight(
      makeHealthyDeps({ indexedDB: null }),
    );
    expect(missingIdb.ok).toBe(false);
    expect(missingIdb.blockingFailure?.id).toBe("indexeddb");
    expect(missingIdb.blockingFailure?.code).toBe(
      "PREFLIGHT_INDEXEDDB_UNAVAILABLE",
    );

    const blockedProbe = await runBootPreflight(
      makeHealthyDeps({
        indexedDB: {
          open: (() => {
            const req = {} as IDBOpenDBRequest;
            queueMicrotask(() => {
              req.onblocked?.(new Event("blocked") as IDBVersionChangeEvent);
            });
            return req;
          }) as unknown as IDBFactory["open"],
        },
      }),
    );
    expect(blockedProbe.ok).toBe(false);
    expect(blockedProbe.blockingFailure?.id).toBe("indexeddb");
  });

  it("rejects unsupported future IndexedDB schema versions (> APP_SUPPORTED_SCHEMA_VERSION)", async () => {
    const report = await runBootPreflight(
      makeHealthyDeps({
        indexedDB: {
          databases: async () => [
            {
              name: "BejkhondaResultDB",
              version: (APP_SUPPORTED_SCHEMA_VERSION + 1) * 10,
            },
          ],
          open: (() => {
            throw new Error("unused");
          }) as unknown as IDBFactory["open"],
        },
      }),
    );
    expect(report.ok).toBe(false);
    expect(report.existingSchemaVersion).toBe(APP_SUPPORTED_SCHEMA_VERSION + 1);
    expect(report.blockingFailure?.id).toBe("schema_version");
    expect(report.blockingFailure?.code).toBe("PREFLIGHT_UNSUPPORTED_SCHEMA");
  });

  it("fails storage_quota when storage is exhausted or blocked", async () => {
    const exhausted = await runBootPreflight(
      makeHealthyDeps({
        storage: {
          persisted: async () => false,
          estimate: async () => ({ quota: 100_000, usage: 99_000 }),
        },
      }),
    );
    expect(exhausted.ok).toBe(false);
    expect(exhausted.blockingFailure?.id).toBe("storage_quota");
    expect(exhausted.blockingFailure?.code).toBe("PREFLIGHT_STORAGE_EXHAUSTED");

    const blocked = await runBootPreflight(
      makeHealthyDeps({
        storage: {
          persisted: async () => false,
          estimate: async () => {
            throw new DOMException("Denied", "SecurityError");
          },
        },
      }),
    );
    expect(blocked.ok).toBe(false);
    expect(blocked.blockingFailure?.id).toBe("storage_quota");
    expect(blocked.blockingFailure?.code).toBe("PREFLIGHT_STORAGE_BLOCKED");
  });

  it("fails database_open when database open times out or rejects", async () => {
    const timedOut = await runBootPreflight(
      makeHealthyDeps({
        openDb: async () => ({
          ok: false,
          timedOut: true,
          blocked: false,
          error: "timeout",
        }),
      }),
    );
    expect(timedOut.ok).toBe(false);
    expect(timedOut.blockingFailure?.id).toBe("database_open");
    expect(timedOut.blockingFailure?.code).toBe("PREFLIGHT_DB_TIMEOUT");

    const failed = await runBootPreflight(
      makeHealthyDeps({
        openDb: async () => ({
          ok: false,
          timedOut: false,
          blocked: false,
          error: "corrupt store",
        }),
      }),
    );
    expect(failed.ok).toBe(false);
    expect(failed.blockingFailure?.code).toBe("PREFLIGHT_DB_OPEN_FAILED");
    expect(getRecentErrorEvents().length).toBeGreaterThanOrEqual(2);
  });

  it("renders PreflightFailureScreen with blocking diagnostic details, fix steps, and retry button", async () => {
    const report = await runBootPreflight(
      makeHealthyDeps({
        crypto: null,
      }),
    );
    const onRetry = vi.fn();
    render(<PreflightFailureScreen report={report} onRetry={onRetry} />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("অ্যাপ চালু করার পূর্বশর্ত ব্যর্থ হয়েছে");
    expect(alert).toHaveTextContent("PREFLIGHT_CRYPTO_UNAVAILABLE");
    expect(alert).toHaveTextContent("HTTPS");
    expect(alert).toHaveTextContent("সফল ✓");
    expect(alert).toHaveTextContent("ব্যর্থ (PREFLIGHT_CRYPTO_UNAVAILABLE) ✕");

    fireEvent.click(
      screen.getByRole("button", { name: /পুনরায় পরীক্ষা ও রিলোড করুন/ }),
    );
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("offers guided rescue-backup + confirmed wipe on unsupported schema (no console instructions)", async () => {
    const report = await runBootPreflight(
      makeHealthyDeps({
        indexedDB: {
          databases: async () => [
            {
              name: "BejkhondaResultDB",
              version: (APP_SUPPORTED_SCHEMA_VERSION + 1) * 10,
            },
          ],
          open: (() => {
            throw new Error("unused");
          }) as unknown as IDBFactory["open"],
        },
      }),
    );
    expect(report.blockingFailure?.code).toBe("PREFLIGHT_UNSUPPORTED_SCHEMA");
    expect(report.blockingFailure?.fixBn ?? "").not.toContain("কনসোলে");
    expect(report.blockingFailure?.fixEn ?? "").not.toContain("console");

    const onDownloadRescueBackup = vi.fn(async () => undefined);
    const onClearDatabase = vi.fn(async () => undefined);
    render(
      <PreflightFailureScreen
        report={report}
        onDownloadRescueBackup={onDownloadRescueBackup}
        onClearDatabase={onClearDatabase}
      />,
    );

    // userEvent (not fireEvent): rescue click is async and disables the
    // buttons while in flight; each click must settle before the next.
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: /উদ্ধার ব্যাকআপ ডাউনলোড করুন/ }),
    );
    expect(onDownloadRescueBackup).toHaveBeenCalledTimes(1);

    // Destructive wipe requires an explicit confirmation step first.
    await user.click(
      screen.getByRole("button", { name: /ডেটাবেস মুছে নতুন করে শুরু করুন/ }),
    );
    expect(onClearDatabase).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole("button", { name: /হ্যাঁ, সব ডেটা মুছে ফেলুন/ }),
    );
    expect(onClearDatabase).toHaveBeenCalledTimes(1);
  });

  it("exports every store raw via exportRawIndexedDbBackup (works without Dexie)", async () => {
    const dbName = "rescue-export-test-db";
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        const rawDb = req.result;
        rawDb.createObjectStore("students", { keyPath: "id" });
        rawDb.createObjectStore("meta", { keyPath: "key" });
      };
      req.onsuccess = () => {
        const rawDb = req.result;
        const tx = rawDb.transaction(["students", "meta"], "readwrite");
        tx.objectStore("students").put({ id: "s1", name: "Test Student" });
        tx.objectStore("meta").put({ key: "k1", value: 42 });
        tx.oncomplete = () => {
          rawDb.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error ?? new Error("seed failed"));
      };
      req.onerror = () => reject(req.error ?? new Error("open failed"));
    });

    try {
      const rescue = await exportRawIndexedDbBackup(dbName);
      expect(rescue.database).toBe(dbName);
      expect(rescue.stores.students).toEqual([
        { id: "s1", name: "Test Student" },
      ]);
      expect(rescue.stores.meta).toEqual([{ key: "k1", value: 42 }]);
    } finally {
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase(dbName);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
    }
  });

  it("handles idb.open probe fallback (onsuccess, onerror, throwing) and storage edge cases", async () => {
    // 1. idb.databases missing -> uses idb.open onsuccess & handles storage: null
    const closeSpy = vi.fn();
    const okOpen = await runBootPreflight(
      makeHealthyDeps({
        storage: null,
        indexedDB: {
          open: (() => {
            const req = {
              result: { version: 160, close: closeSpy },
            } as unknown as IDBOpenDBRequest;
            queueMicrotask(() => {
              req.onsuccess?.(new Event("success"));
            });
            return req;
          }) as unknown as IDBFactory["open"],
        },
      }),
    );
    expect(okOpen.ok).toBe(true);
    expect(okOpen.existingSchemaVersion).toBe(16);
    expect(closeSpy).toHaveBeenCalled();
    expect(okOpen.checks.find((c) => c.id === "storage_quota")?.code).toBe(
      "STORAGE_ESTIMATE_UNSUPPORTED",
    );

    // 2. idb.open onerror + storage.persisted() throws
    const errOpen = await runBootPreflight(
      makeHealthyDeps({
        storage: {
          persisted: async () => {
            throw new Error("persisted unsupported");
          },
          estimate: async () => ({ quota: 100 * 1024 * 1024, usage: 0 }),
        },
        indexedDB: {
          open: (() => {
            const req = {
              error: new DOMException("Open denied", "SecurityError"),
            } as unknown as IDBOpenDBRequest;
            queueMicrotask(() => {
              req.onerror?.(new Event("error"));
            });
            return req;
          }) as unknown as IDBFactory["open"],
        },
      }),
    );
    expect(errOpen.ok).toBe(false);
    expect(errOpen.blockingFailure?.id).toBe("indexeddb");
    expect(errOpen.storageInfo.persisted).toBeNull();

    // 3. idb.databases() throws -> fails indexeddb probe
    const dbThrow = await runBootPreflight(
      makeHealthyDeps({
        indexedDB: {
          databases: async () => {
            throw new Error("databases rejected");
          },
          open: (() => {
            throw new Error("unused");
          }) as unknown as IDBFactory["open"],
        },
      }),
    );
    expect(dbThrow.ok).toBe(false);
    expect(dbThrow.blockingFailure?.id).toBe("indexeddb");

    // 4. idb.open synchronously throws & crypto missing completely
    const syncThrow = await runBootPreflight(
      makeHealthyDeps({
        crypto: null,
        indexedDB: {
          open: () => {
            throw new Error("sync open crash");
          },
        },
      }),
    );
    expect(syncThrow.ok).toBe(false);
    expect(syncThrow.blockingFailure?.id).toBe("crypto_subtle");
    expect(syncThrow.checks.find((c) => c.id === "indexeddb")?.ok).toBe(false);

    // 5. Default globals check (omitting deps.env & deps.openDb)
    const defaultGlobals = await runBootPreflight();
    expect(defaultGlobals.checks.map((c) => c.id)).toContain("database_open");
  });

  it("aborts phantom DB creation on onupgradeneeded during idb.open probe", async () => {
    const abortSpy = vi.fn();
    const report = await runBootPreflight(
      makeHealthyDeps({
        indexedDB: {
          open: (() => {
            const req = {
              transaction: { abort: abortSpy },
            } as unknown as IDBOpenDBRequest;
            queueMicrotask(() => {
              req.onupgradeneeded?.(
                new Event("upgradeneeded") as IDBVersionChangeEvent,
              );
              req.onerror?.(new Event("error"));
            });
            return req;
          }) as unknown as IDBFactory["open"],
        },
      }),
    );
    expect(report.ok).toBe(true);
    expect(report.existingSchemaVersion).toBe(0);
    expect(abortSpy).toHaveBeenCalledTimes(1);
  });
});

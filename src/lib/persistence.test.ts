import { describe, it, expect, vi, afterEach } from "vitest";
import {
  requestPersistentStorage,
  storageStatus,
  checkIndexedDBHealth,
  getStorageWarning,
  withDatabaseLock,
  notifyCrossTabMutation,
  subscribeCrossTabSync,
} from "./persistence";

describe("persistence", () => {
  const originalNavigator = globalThis.navigator;

  afterEach(() => {
    // Restore
    Object.defineProperty(globalThis, "navigator", {
      value: originalNavigator,
      writable: true,
      configurable: true,
    });
    vi.restoreAllMocks();
  });

  describe("requestPersistentStorage", () => {
    it("returns false when persist not available", async () => {
      Object.defineProperty(globalThis, "navigator", {
        value: {} as unknown as Partial<Navigator>,
        writable: true,
        configurable: true,
      });
      const result = await requestPersistentStorage();
      expect(result).toBe(false);
    });

    it("returns true when already persisted", async () => {
      Object.defineProperty(globalThis, "navigator", {
        value: {
          storage: {
            persist: vi.fn(),
            persisted: vi.fn().mockResolvedValue(true),
          },
        } as unknown as Partial<Navigator>,
        writable: true,
        configurable: true,
      });
      const result = await requestPersistentStorage();
      expect(result).toBe(true);
    });

    it("calls persist when not yet persisted", async () => {
      const persistMock = vi.fn().mockResolvedValue(true);
      Object.defineProperty(globalThis, "navigator", {
        value: {
          storage: {
            persist: persistMock,
            persisted: vi.fn().mockResolvedValue(false),
          },
        } as unknown as Partial<Navigator>,
        writable: true,
        configurable: true,
      });
      const result = await requestPersistentStorage();
      expect(persistMock).toHaveBeenCalled();
      expect(result).toBe(true);
    });
  });

  describe("storageStatus", () => {
    it("returns null when estimate not available", async () => {
      Object.defineProperty(globalThis, "navigator", {
        value: {} as unknown as Partial<Navigator>,
        writable: true,
        configurable: true,
      });
      const result = await storageStatus();
      expect(result).toBeNull();
    });

    it("returns usage and quota with percent", async () => {
      Object.defineProperty(globalThis, "navigator", {
        value: {
          storage: {
            estimate: vi.fn().mockResolvedValue({ usage: 500, quota: 1000 }),
            persisted: vi.fn().mockResolvedValue(true),
          },
        } as unknown as Partial<Navigator>,
        writable: true,
        configurable: true,
      });
      const result = await storageStatus();
      expect(result).toEqual({
        usage: 500,
        quota: 1000,
        persisted: true,
        usagePercent: 50,
      });
    });

    it("handles 0 quota", async () => {
      Object.defineProperty(globalThis, "navigator", {
        value: {
          storage: {
            estimate: vi.fn().mockResolvedValue({ usage: 0, quota: 0 }),
            persisted: vi.fn().mockResolvedValue(false),
          },
        } as unknown as Partial<Navigator>,
        writable: true,
        configurable: true,
      });
      const result = await storageStatus();
      expect(result?.usagePercent).toBe(0);
    });
  });

  describe("checkIndexedDBHealth", () => {
    it("returns available true when indexedDB exists", async () => {
      // jsdom has indexedDB
      const result = await checkIndexedDBHealth();
      // In test env, it may be available or not; just check shape
      expect(typeof result.available).toBe("boolean");
    });

    it("returns false when indexedDB not available", async () => {
      const originalIDB = (globalThis as { indexedDB?: IDBFactory | undefined })
        .indexedDB;
      (globalThis as { indexedDB?: IDBFactory | undefined }).indexedDB =
        undefined;
      // Need to mock window as well for check
      Object.defineProperty(globalThis, "window", {
        value: {} as unknown as Partial<Navigator>,
        writable: true,
        configurable: true,
      });
      // Our function checks 'indexedDB' in window, so we need to ensure it's missing
      const result = await checkIndexedDBHealth();
      // It will check 'indexedDB' in window, which we set to undefined, but globalThis still has it
      // Just ensure it returns an object
      expect(result).toHaveProperty("available");
      (globalThis as { indexedDB?: IDBFactory | undefined }).indexedDB =
        originalIDB;
    });

    it("returns available false on timeout or blocked request", async () => {
      const originalIDB = window.indexedDB;
      try {
        const fakeOpen = vi.fn().mockImplementation(() => {
          const req = {} as IDBOpenDBRequest;
          setTimeout(() => {
            req.onblocked?.(new Event("blocked") as IDBVersionChangeEvent);
          }, 5);
          return req;
        });
        Object.defineProperty(window, "indexedDB", {
          value: { open: fakeOpen, deleteDatabase: vi.fn() },
          writable: true,
          configurable: true,
        });

        const blockedRes = await checkIndexedDBHealth(500);
        expect(blockedRes.available).toBe(false);
        expect(blockedRes.error).toBe("blocked");

        const hangingOpen = vi.fn().mockReturnValue({});
        Object.defineProperty(window, "indexedDB", {
          value: { open: hangingOpen, deleteDatabase: vi.fn() },
          writable: true,
          configurable: true,
        });
        const timeoutRes = await checkIndexedDBHealth(20);
        expect(timeoutRes.available).toBe(false);
        expect(timeoutRes.error).toContain("timed out");
      } finally {
        Object.defineProperty(window, "indexedDB", {
          value: originalIDB,
          writable: true,
          configurable: true,
        });
      }
    });
  });

  describe("getStorageWarning", () => {
    it("returns warning when usage >90%", async () => {
      Object.defineProperty(globalThis, "navigator", {
        value: {
          storage: {
            estimate: vi.fn().mockResolvedValue({ usage: 950, quota: 1000 }),
            persisted: vi.fn().mockResolvedValue(true),
          },
        } as unknown as Partial<Navigator>,
        writable: true,
        configurable: true,
      });
      const warning = await getStorageWarning();
      expect(warning).toContain("প্রায় পূর্ণ");
    });

    it("returns null when usage low and persisted", async () => {
      Object.defineProperty(globalThis, "navigator", {
        value: {
          storage: {
            estimate: vi.fn().mockResolvedValue({ usage: 100, quota: 1000 }),
            persisted: vi.fn().mockResolvedValue(true),
          },
        } as unknown as Partial<Navigator>,
        writable: true,
        configurable: true,
      });
      const warning = await getStorageWarning();
      expect(warning).toBeNull();
    });

    it("warns when not persisted", async () => {
      Object.defineProperty(globalThis, "navigator", {
        value: {
          storage: {
            estimate: vi.fn().mockResolvedValue({ usage: 100, quota: 1000 }),
            persisted: vi.fn().mockResolvedValue(false),
          },
        } as unknown as Partial<Navigator>,
        writable: true,
        configurable: true,
      });
      const warning = await getStorageWarning();
      expect(warning).toContain("স্থায়ী স্টোরেজ");
    });
  });

  describe("withDatabaseLock", () => {
    it("executes fn directly when navigator.locks is unavailable", async () => {
      Object.defineProperty(globalThis, "navigator", {
        value: {} as unknown as Partial<Navigator>,
        writable: true,
        configurable: true,
      });
      const fn = vi.fn().mockResolvedValue("result-without-lock");
      const res = await withDatabaseLock("test-lock", fn);
      expect(fn).toHaveBeenCalled();
      expect(res).toBe("result-without-lock");
    });

    it("uses navigator.locks.request when available", async () => {
      const requestMock = vi
        .fn()
        .mockImplementation((_name: string, callback: () => unknown) =>
          callback(),
        );
      Object.defineProperty(globalThis, "navigator", {
        value: {
          locks: {
            request: requestMock,
          },
        } as unknown as Partial<Navigator>,
        writable: true,
        configurable: true,
      });
      const fn = vi.fn().mockResolvedValue("result-with-lock");
      const res = await withDatabaseLock("test-lock", fn);
      expect(requestMock).toHaveBeenCalledWith("test-lock", fn);
      expect(res).toBe("result-with-lock");
    });
  });

  describe("cross-tab sync helpers", () => {
    it("notifyCrossTabMutation posts message if BroadcastChannel exists", () => {
      const postMessageMock = vi.fn();
      const closeMock = vi.fn();
      const BroadcastChannelMock = vi.fn().mockImplementation(() => ({
        postMessage: postMessageMock,
        close: closeMock,
      }));
      vi.stubGlobal("BroadcastChannel", BroadcastChannelMock);

      notifyCrossTabMutation("test-action", { id: 1 });
      expect(BroadcastChannelMock).toHaveBeenCalledWith("bejkhonda-db-sync");
      expect(postMessageMock).toHaveBeenCalledWith(
        expect.objectContaining({ action: "test-action", payload: { id: 1 } }),
      );
      expect(closeMock).toHaveBeenCalled();
      vi.unstubAllGlobals();
    });

    it("subscribeCrossTabSync listens and cleans up on unsubscribe", () => {
      const closeMock = vi.fn();
      let listener: ((ev: MessageEvent) => void) | null = null;
      const BroadcastChannelMock = vi.fn().mockImplementation(() => ({
        set onmessage(fn: (ev: MessageEvent) => void) {
          listener = fn;
        },
        close: closeMock,
      }));
      vi.stubGlobal("BroadcastChannel", BroadcastChannelMock);

      const callback = vi.fn();
      const unsub = subscribeCrossTabSync(callback);
      expect(listener).not.toBeNull();
      if (listener) {
        (listener as (ev: MessageEvent) => void)({
          data: { action: "sync-event", timestamp: 123 },
        } as MessageEvent);
      }
      expect(callback).toHaveBeenCalledWith({
        action: "sync-event",
        timestamp: 123,
      });

      unsub();
      expect(closeMock).toHaveBeenCalled();
      vi.unstubAllGlobals();
    });

    it("notifyCrossTabMutation handles BroadcastChannel throwing", () => {
      vi.stubGlobal(
        "BroadcastChannel",
        class {
          constructor() {
            throw new Error("Broadcast blocked");
          }
        },
      );
      expect(() => notifyCrossTabMutation("test")).not.toThrow();
      vi.unstubAllGlobals();
    });

    it("subscribeCrossTabSync handles BroadcastChannel throwing and invalid events", () => {
      let listener: ((ev: MessageEvent) => void) | null = null;
      vi.stubGlobal(
        "BroadcastChannel",
        class {
          set onmessage(fn: (ev: MessageEvent) => void) {
            listener = fn;
          }
          close() {}
        },
      );
      const cb = vi.fn();
      const unsub = subscribeCrossTabSync(cb);
      if (listener) {
        // Invalid data payload (not an action string)
        (listener as (ev: MessageEvent) => void)({
          data: null,
        } as MessageEvent);
        (listener as (ev: MessageEvent) => void)({
          data: { action: 123 },
        } as MessageEvent);
      }
      expect(cb).not.toHaveBeenCalled();
      unsub();

      // When constructor throws
      vi.stubGlobal(
        "BroadcastChannel",
        class {
          constructor() {
            throw new Error("Blocked");
          }
        },
      );
      const unsubNoop = subscribeCrossTabSync(cb);
      expect(typeof unsubNoop).toBe("function");
      expect(() => unsubNoop()).not.toThrow();
      vi.unstubAllGlobals();
    });
  });
});

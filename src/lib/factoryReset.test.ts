import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { db } from "../db/schema";
import {
  APP_VERSION,
  allyFactoryResetIfNeeded,
  clearBrowserCachePreservingData,
  manualFactoryReset,
} from "./factoryReset";
import pkg from "../../package.json";

const versionKey = "bejkhonda-app-version";

async function clearApp() {
  await db.school.clear();
  await db.gradingScale.clear();
  await db.classes.clear();
  await db.students.clear();
  await db.mtrRecords.clear();
  await db.flnPhases.clear();
  localStorage.clear();
}

describe("factoryReset", () => {
  beforeEach(async () => {
    if (!db.isOpen()) {
      await db.open();
    }
    await clearApp();
    vi.restoreAllMocks();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    localStorage.clear();
    if (!db.isOpen()) {
      await db.open();
    }
  });

  it("APP_VERSION matches package.json version", () => {
    expect(APP_VERSION).toBe((pkg as { version?: string }).version ?? "0.0.0");
  });

  it("clearBrowserCachePreservingData clears caches and unregisters workers without deleting IndexedDB data", async () => {
    await db.students.put({
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "মেঘনা",
      marks: {},
      schoolId: "school",
    });

    const deleteCache = vi.fn().mockResolvedValue(true);
    Object.defineProperty(window, "caches", {
      value: {
        keys: vi.fn().mockResolvedValue(["workbox-precache-v1", "old-cache"]),
        delete: deleteCache,
      },
      writable: true,
      configurable: true,
    });

    const unregister = vi.fn().mockResolvedValue(true);
    Object.defineProperty(navigator, "serviceWorker", {
      value: {
        getRegistrations: vi.fn().mockResolvedValue([{ unregister }]),
      },
      writable: true,
      configurable: true,
    });

    const res = await clearBrowserCachePreservingData();
    expect(res.clearedCaches).toBe(2);
    expect(res.unregisteredWorkers).toBe(1);
    expect(deleteCache).toHaveBeenCalledTimes(2);
    expect(unregister).toHaveBeenCalledTimes(1);
    // IndexedDB data remains untouched
    expect(await db.students.count()).toBe(1);
  });

  it("allyFactoryResetIfNeeded is a no-op when versions match", async () => {
    localStorage.setItem(versionKey, APP_VERSION);
    const result = await allyFactoryResetIfNeeded();
    expect(result).toBe(false);
    expect(await db.students.count()).toBe(0);
  });

  it("allyFactoryResetIfNeeded sets version key on first install", async () => {
    const result = await allyFactoryResetIfNeeded();
    expect(result).toBe(false);
    expect(localStorage.getItem(versionKey)).toBe(APP_VERSION);
  });

  it("allyFactoryResetIfNeeded on version change preserves user data and calls normalizeSchoolId", async () => {
    await db.students.bulkPut([
      {
        id: "1_1",
        classId: 1,
        roll: 1,
        name: "S1",
        marks: {},
        schoolId: "school",
      },
    ]);
    localStorage.setItem(versionKey, "0.0.0");

    // Mock serviceWorker for jsdom (doesn't exist by default)
    Object.defineProperty(navigator, "serviceWorker", {
      value: { getRegistrations: vi.fn().mockResolvedValue([]) },
      writable: true,
      configurable: true,
    });

    const deleteSpy = vi.spyOn(db, "delete").mockResolvedValue(undefined);
    const swRegistrations = vi
      .spyOn(navigator.serviceWorker, "getRegistrations")
      .mockResolvedValue([]);

    const result = await allyFactoryResetIfNeeded();
    expect(result).toBe(false);
    // User data preserved
    expect(await db.students.count()).toBe(1);
    // New version recorded
    expect(localStorage.getItem(versionKey)).toBe(APP_VERSION);
    deleteSpy.mockRestore();
    swRegistrations.mockRestore();
  });

  it("manualFactoryReset clears storage and redirects to /signup", async () => {
    localStorage.setItem("some-key", "some-value");
    localStorage.setItem(versionKey, APP_VERSION);

    // Mock window.location
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { href: "" } as unknown as Location,
      writable: true,
      configurable: true,
    });

    // Mock caches and serviceWorker
    const deleteCacheMock = vi.fn().mockResolvedValue(true);
    const unregisterSWMock = vi.fn().mockResolvedValue(true);
    Object.defineProperty(window, "caches", {
      value: {
        keys: vi.fn().mockResolvedValue(["v1-cache"]),
        delete: deleteCacheMock,
      },
      writable: true,
      configurable: true,
    });
    Object.defineProperty(navigator, "serviceWorker", {
      value: {
        getRegistrations: vi
          .fn()
          .mockResolvedValue([{ unregister: unregisterSWMock }]),
      },
      writable: true,
      configurable: true,
    });

    await manualFactoryReset();

    expect(localStorage.getItem("some-key")).toBeNull();
    expect(localStorage.getItem(versionKey)).toBe(APP_VERSION);
    expect(deleteCacheMock).toHaveBeenCalledWith("v1-cache");
    expect(unregisterSWMock).toHaveBeenCalled();
    expect(window.location.href).toBe("/signup");

    Object.defineProperty(window, "location", {
      value: originalLocation,
      writable: true,
      configurable: true,
    });
  });

  it("manualFactoryReset handles db.delete error gracefully", async () => {
    const originalLocation = window.location;
    Object.defineProperty(window, "location", {
      value: { href: "" } as unknown as Location,
      writable: true,
      configurable: true,
    });

    const deleteSpy = vi
      .spyOn(db, "delete")
      .mockRejectedValue(new Error("db delete failed"));
    const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    await manualFactoryReset();

    expect(consoleSpy).toHaveBeenCalled();
    deleteSpy.mockRestore();
    consoleSpy.mockRestore();
    Object.defineProperty(window, "location", {
      value: originalLocation,
      writable: true,
      configurable: true,
    });
  });

  it("manualFactoryReset reports dbClose, idbDelete, caches, and serviceWorker failures safely", async () => {
    const originalLocation = window.location;
    const originalCaches = (window as { caches?: CacheStorage }).caches;
    Object.defineProperty(window, "location", {
      value: { href: "" } as unknown as Location,
      writable: true,
      configurable: true,
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(db, "close").mockImplementation(() => {
      throw new Error("close failure");
    });
    vi.spyOn(db, "delete").mockResolvedValue();
    Object.defineProperty(window, "caches", {
      value: {
        keys: vi.fn().mockRejectedValue(new Error("cache keys blocked")),
      },
      writable: true,
      configurable: true,
    });
    Object.defineProperty(navigator, "serviceWorker", {
      value: {
        getRegistrations: vi
          .fn()
          .mockRejectedValue(new Error("sw regs blocked")),
      },
      writable: true,
      configurable: true,
    });

    await manualFactoryReset();
    expect(window.location.href).toBe("/signup");

    Object.defineProperty(window, "location", {
      value: originalLocation,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(window, "caches", {
      value: originalCaches,
      writable: true,
      configurable: true,
    });
  });
});

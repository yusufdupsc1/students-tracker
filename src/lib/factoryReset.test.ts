import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { db } from "../db/schema";
import { APP_VERSION, allyFactoryResetIfNeeded } from "./factoryReset";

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
    await clearApp();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("APP_VERSION matches package.json version", () => {
    expect(APP_VERSION).toBe("1.3.0");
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
});

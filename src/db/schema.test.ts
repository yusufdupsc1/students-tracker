import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Dexie from "dexie";
import { db, openDatabaseSafely } from "./schema";

describe("AppDB & openDatabaseSafely", () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    if (!db.isOpen()) {
      await db.open();
    }
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (!db.isOpen()) {
      await db.open();
    }
  });

  it("opens database cleanly when healthy", async () => {
    const res = await openDatabaseSafely(1000);
    expect(res.ok).toBe(true);
    expect(res.timedOut).toBe(false);
    expect(res.blocked).toBe(false);
    expect(db.verno).toBe(8);
  });

  it("closes cleanly on versionchange without deleting data", async () => {
    await db.students.put({
      id: "1_1",
      schoolId: "school",
      classId: 1,
      roll: 1,
      name: "মেঘনা",
      marks: {},
    });

    const closeSpy = vi.spyOn(db, "close");
    db.on("versionchange").fire({
      oldVersion: 80,
      newVersion: 90,
    } as IDBVersionChangeEvent);

    expect(closeSpy).toHaveBeenCalledWith({ disableAutoOpen: false });

    // Re-opening preserves all existing data
    await db.open();
    expect((await db.students.get("1_1"))?.name).toBe("মেঘনা");
    await db.students.delete("1_1");
  });

  it("handles open failure gracefully without throwing", async () => {
    db.close();
    const openSpy = vi
      .spyOn(db, "open")
      .mockRejectedValue(new Error("VersionError"));
    const res = await openDatabaseSafely(1000);
    expect(res.ok).toBe(false);
    expect(res.timedOut).toBe(false);
    expect(res.error).toContain("VersionError");
    openSpy.mockRestore();
  });

  it("returns timedOut when db.open hangs past timeoutMs", async () => {
    vi.useFakeTimers();
    db.close();
    const openSpy = vi
      .spyOn(db, "open")
      .mockImplementation(() => new Promise(() => {}) as never);

    const promise = openDatabaseSafely(250);
    await vi.advanceTimersByTimeAsync(250);
    const res = await promise;

    expect(res.ok).toBe(false);
    expect(res.timedOut).toBe(true);
    openSpy.mockRestore();
  });

  it("preserves existing records across v6 -> v7 -> v8 upgrades", async () => {
    const testDbName = `upgrade-v6-v8-${Date.now()}`;
    const v6 = new Dexie(testDbName);
    v6.version(6).stores({
      school: "id",
      gradingScale: "minPercent, schoolId",
      classes: "id, schoolId",
      students: "id, schoolId, classId, roll, &[classId+roll]",
      mtrRecords: "id, schoolId, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
      flnPhases: "id, schoolId, classId, studentId, phase, subject",
    });
    await v6.open();
    await v6.table("students").put({
      id: "1_5",
      schoolId: "school",
      classId: 1,
      roll: 5,
      name: "তানভীর",
      marks: { বাংলা: 45 },
    });
    await v6.table("flnPhases").put({
      id: "1_5_baseline_bangla",
      schoolId: "school",
      studentId: "1_5",
      classId: 1,
      roll: 5,
      phase: "baseline",
      subject: "bangla",
      scores: { bn_1: 9 },
    });
    v6.close();

    const v8 = new Dexie(testDbName);
    v8.version(6).stores({
      school: "id",
      gradingScale: "minPercent, schoolId",
      classes: "id, schoolId",
      students: "id, schoolId, classId, roll, &[classId+roll]",
      mtrRecords: "id, schoolId, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
      flnPhases: "id, schoolId, classId, studentId, phase, subject",
    });
    v8.version(7).stores({
      school: "id",
      gradingScale: "minPercent, schoolId",
      classes: "id, schoolId",
      students: "id, schoolId, classId, roll, &[classId+roll]",
      mtrRecords: "id, schoolId, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
      localProfiles: "++id, &email, schoolId",
    });
    v8.version(8).stores({
      school: "id",
      gradingScale: "minPercent, schoolId",
      classes: "id, schoolId",
      students: "id, schoolId, classId, roll, &[classId+roll]",
      mtrRecords: "id, schoolId, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
      flnPhases: "id, schoolId, classId, studentId, phase, subject",
      localProfiles: "++id, &email, schoolId",
      attendance:
        "id, schoolId, classId, studentId, date, [classId+date], &[studentId+date]",
    });
    await v8.open();

    const student = await v8.table("students").get("1_5");
    const fln = await v8.table("flnPhases").get("1_5_baseline_bangla");
    expect(student?.name).toBe("তানভীর");
    expect(student?.marks?.["বাংলা"]).toBe(45);
    expect(fln?.scores?.["bn_1"]).toBe(9);

    v8.close();
    await Dexie.delete(testDbName);
  });
});

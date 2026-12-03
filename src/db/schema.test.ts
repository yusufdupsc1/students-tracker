import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import Dexie from "dexie";
import { AppDB, db, openDatabaseSafely } from "./schema";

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
    expect(db.verno).toBe(17);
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

  it("upgrades AppDB cleanly from a v3 fixture preserving data and backfilling empty subject IDs", async () => {
    const testDbName = `upgrade-appdb-v3-${Date.now()}`;
    const v3 = new Dexie(testDbName);
    v3.version(3).stores({
      school: "id",
      gradingScale: "schoolId, minPercent",
      classes: "schoolId, id",
      students: "schoolId, id, classId, roll, &[classId+roll]",
      mtrRecords: "schoolId, id, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
    });
    await v3.open();
    await v3.table("school").put({ id: "school", name: "V3 School" });
    await v3.table("gradingScale").put({
      schoolId: "school",
      minPercent: 33,
      gpa: 1,
      grade: "D",
      remark: "pass",
    });
    await v3.table("classes").put({
      schoolId: "school",
      id: 1,
      name: "প্রথম",
      subjects: [
        { id: "", name: "বাংলা", fullMarks: 50 },
        { id: "english", name: "English", fullMarks: 50 },
        { id: "", name: "গণিত", fullMarks: 50 },
      ],
    });
    await v3.table("students").put({
      schoolId: "school",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "V3 Student",
      marks: { বাংলা: 44, English: 41, গণিত: 48 },
    });
    v3.close();

    const upgraded = new AppDB(testDbName);
    await upgraded.open();
    expect(upgraded.verno).toBeGreaterThanOrEqual(9);
    expect((await upgraded.school.get("school"))?.name).toBe("V3 School");
    const cls1 = await upgraded.classes.get(1);
    expect(cls1?.subjects.map((s) => s.id)).not.toContain("");
    expect(new Set(cls1?.subjects.map((s) => s.id)).size).toBe(3);
    const st = await upgraded.students.get("1_1");
    expect(st?.name).toBe("V3 Student");
    expect(st?.marks["বাংলা"]).toBe(44);
    expect(st?.marks["গণিত"]).toBe(48);

    upgraded.close();
    await Dexie.delete(testDbName);
  });

  it("upgrades AppDB cleanly from a v4 fixture preserving users, students, and duplicate subject IDs", async () => {
    const testDbName = `upgrade-appdb-v4-${Date.now()}`;
    const v4 = new Dexie(testDbName);
    v4.version(4).stores({
      school: "id",
      gradingScale: "schoolId, minPercent",
      classes: "schoolId, id",
      students: "schoolId, id, classId, roll, &[classId+roll]",
      mtrRecords: "schoolId, id, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
    });
    await v4.open();
    await v4.table("users").put({
      id: "u-v4",
      email: "teacher@v4.edu",
      fullName: "Teacher V4",
      passwordHash: "h",
      role: "admin",
      schoolId: "school",
      createdAt: "2026-01-01",
      updatedAt: "2026-01-01",
    });
    await v4.table("classes").put({
      schoolId: "school",
      id: 2,
      name: "দ্বিতীয়",
      subjects: [
        { id: "dup", name: "বাংলা", fullMarks: 50 },
        { id: "dup", name: "গণিত", fullMarks: 50 },
      ],
    });
    await v4.table("students").put({
      schoolId: "school",
      id: "2_1",
      classId: 2,
      roll: 1,
      name: "V4 Student",
      marks: { বাংলা: 39, গণিত: 43 },
    });
    v4.close();

    const upgraded = new AppDB(testDbName);
    await upgraded.open();
    expect((await upgraded.users.get("u-v4"))?.email).toBe("teacher@v4.edu");
    const cls2 = await upgraded.classes.get(2);
    expect(new Set(cls2?.subjects.map((s) => s.id)).size).toBe(2);
    const st = await upgraded.students.get("2_1");
    expect(st?.marks["বাংলা"]).toBe(39);
    expect(st?.marks["গণিত"]).toBe(43);

    upgraded.close();
    await Dexie.delete(testDbName);
  });

  it("upgrades AppDB cleanly from v6 and v7 fixtures preserving flnPhases and aligning localProfiles.id as string", async () => {
    const v6Name = `upgrade-appdb-v6-${Date.now()}`;
    const v6 = new Dexie(v6Name);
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
      id: "1_1",
      schoolId: "school",
      classId: 1,
      roll: 1,
      name: "V6 Student",
      marks: {},
    });
    await v6.table("flnPhases").put({
      id: "1_1_baseline_bangla",
      schoolId: "school",
      studentId: "1_1",
      classId: 1,
      roll: 1,
      phase: "baseline",
      subject: "bangla",
      scores: { bn_1: 12 },
    });
    v6.close();

    const up6 = new AppDB(v6Name);
    await up6.open();
    expect((await up6.flnPhases.get("1_1_baseline_bangla"))?.scores.bn_1).toBe(
      12,
    );
    up6.close();
    await Dexie.delete(v6Name);

    const v7Name = `upgrade-appdb-v7-${Date.now()}`;
    const v7 = new Dexie(v7Name);
    v7.version(6).stores({
      school: "id",
      gradingScale: "minPercent, schoolId",
      classes: "id, schoolId",
      students: "id, schoolId, classId, roll, &[classId+roll]",
      mtrRecords: "id, schoolId, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
      flnPhases: "id, schoolId, classId, studentId, phase, subject",
    });
    v7.version(7).stores({
      school: "id",
      gradingScale: "minPercent, schoolId",
      classes: "id, schoolId",
      students: "id, schoolId, classId, roll, &[classId+roll]",
      mtrRecords: "id, schoolId, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
      localProfiles: "++id, &email, schoolId",
    });
    await v7.open();
    await v7.table("students").put({
      id: "1_2",
      schoolId: "school",
      classId: 1,
      roll: 2,
      name: "V7 Student",
      marks: {},
    });
    await v7.table("flnPhases").put({
      id: "1_2_midline_math",
      schoolId: "school",
      studentId: "1_2",
      classId: 1,
      roll: 2,
      phase: "midline",
      subject: "math",
      scores: { math_1: 14 },
    });
    await v7.table("localProfiles").put({
      email: "prof@v7.edu",
      full_name: "Prof V7",
      role: "teacher",
      school_id: "school",
    });
    v7.close();

    const up7 = new AppDB(v7Name);
    await up7.open();
    expect((await up7.flnPhases.get("1_2_midline_math"))?.scores.math_1).toBe(
      14,
    );
    const profiles = await up7.localProfiles.toArray();
    expect(profiles).toHaveLength(1);
    expect(typeof profiles[0]?.id).toBe("string");
    up7.close();
    await Dexie.delete(v7Name);
  });

  it("cleans up orphaned mtrRecords, flnPhases, and attendance rows during v12 -> v13 upgrade while preserving valid rows", async () => {
    const v12Name = `upgrade-appdb-v12-${Date.now()}`;
    const v12 = new Dexie(v12Name);
    v12.version(12).stores({
      school: "id",
      gradingScale: "minPercent, schoolId",
      classes: "id, schoolId",
      students: "id, schoolId, classId, roll, &[classId+roll]",
      mtrRecords: "id, schoolId, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
      flnPhases: "id, schoolId, classId, studentId, phase, subject",
      localProfiles: "id, &email, schoolId",
      attendance:
        "id, schoolId, classId, studentId, date, [classId+date], &[studentId+date]",
      meta: "key",
    });
    await v12.open();
    await v12.table("students").put({
      id: "1_1",
      schoolId: "school",
      classId: 1,
      roll: 1,
      name: "Live Student",
      marks: {},
    });
    await v12.table("mtrRecords").bulkPut([
      {
        id: "1_1",
        schoolId: "school",
        studentId: "1_1",
        classId: 1,
        roll: 1,
        banglaReading: "yes",
        mathFourRules: "yes",
        englishReading: "yes",
      },
      {
        id: "1_99",
        schoolId: "school",
        studentId: "1_99",
        classId: 1,
        roll: 99,
        banglaReading: "no",
        mathFourRules: "no",
        englishReading: "no",
      },
    ]);
    await v12.table("flnPhases").bulkPut([
      {
        id: "1_1_baseline_bangla",
        schoolId: "school",
        studentId: "1_1",
        classId: 1,
        roll: 1,
        phase: "baseline",
        subject: "bangla",
        scores: { bn_1: 10 },
      },
      {
        id: "1_99_baseline_bangla",
        schoolId: "school",
        studentId: "1_99",
        classId: 1,
        roll: 99,
        phase: "baseline",
        subject: "bangla",
        scores: { bn_1: 5 },
      },
    ]);
    await v12.table("attendance").bulkPut([
      {
        id: "1_1_2026-03-10",
        schoolId: "school",
        studentId: "1_1",
        classId: 1,
        date: "2026-03-10",
        status: "present",
        updatedAt: "2026-03-10T08:00:00.000Z",
      },
      {
        id: "1_99_2026-03-10",
        schoolId: "school",
        studentId: "1_99",
        classId: 1,
        date: "2026-03-10",
        status: "absent",
        updatedAt: "2026-03-10T08:00:00.000Z",
      },
    ]);
    v12.close();

    const upgraded = new AppDB(v12Name);
    await upgraded.open();

    // Valid records preserved
    expect(await upgraded.mtrRecords.get("1_1")).toBeDefined();
    expect(await upgraded.flnPhases.get("1_1_baseline_bangla")).toBeDefined();
    expect(await upgraded.attendance.get("1_1_2026-03-10")).toBeDefined();

    // Orphaned records deleted
    expect(await upgraded.mtrRecords.get("1_99")).toBeUndefined();
    expect(
      await upgraded.flnPhases.get("1_99_baseline_bangla"),
    ).toBeUndefined();
    expect(await upgraded.attendance.get("1_99_2026-03-10")).toBeUndefined();

    upgraded.close();
    await Dexie.delete(v12Name);
  });

  it("upgrades AppDB cleanly to v16 from EVERY prior version (v1..v15), creating processedOps and school-scoped natural unique keys", async () => {
    const versionStores: Array<{
      v: number;
      stores: Record<string, string | null>;
      hasUsers: boolean;
    }> = [
      {
        v: 1,
        hasUsers: false,
        stores: {
          school: "id",
          gradingScale: "minPercent",
          classes: "id",
          students: "id, classId, roll, &[classId+roll]",
          mtrRecords: "id, classId, studentId",
        },
      },
      {
        v: 2,
        hasUsers: false,
        stores: {
          school: "id",
          gradingScale: "minPercent",
          classes: "id",
          students: "id, classId, roll, &[classId+roll]",
          mtrRecords: "id, classId, studentId",
          snapshots: "++id, createdAt",
        },
      },
      {
        v: 3,
        hasUsers: false,
        stores: {
          school: "id",
          gradingScale: "schoolId, minPercent",
          classes: "schoolId, id",
          students: "schoolId, id, classId, roll, &[classId+roll]",
          mtrRecords: "schoolId, id, classId, studentId",
          snapshots: "++id, schoolId, createdAt",
        },
      },
      {
        v: 4,
        hasUsers: true,
        stores: {
          school: "id",
          gradingScale: "schoolId, minPercent",
          classes: "schoolId, id",
          students: "schoolId, id, classId, roll, &[classId+roll]",
          mtrRecords: "schoolId, id, classId, studentId",
          snapshots: "++id, schoolId, createdAt",
          users: "id, &email, schoolId",
        },
      },
      {
        v: 5,
        hasUsers: true,
        stores: {
          school: "id",
          gradingScale: "minPercent, schoolId",
          classes: "id, schoolId",
          students: "id, schoolId, classId, roll, &[classId+roll]",
          mtrRecords: "id, schoolId, classId, studentId",
          snapshots: "++id, schoolId, createdAt",
          users: "id, &email, schoolId",
        },
      },
      {
        v: 6,
        hasUsers: true,
        stores: {
          school: "id",
          gradingScale: "minPercent, schoolId",
          classes: "id, schoolId",
          students: "id, schoolId, classId, roll, &[classId+roll]",
          mtrRecords: "id, schoolId, classId, studentId",
          snapshots: "++id, schoolId, createdAt",
          users: "id, &email, schoolId",
          flnPhases: "id, schoolId, classId, studentId, phase, subject",
        },
      },
      {
        v: 7,
        hasUsers: true,
        stores: {
          school: "id",
          gradingScale: "minPercent, schoolId",
          classes: "id, schoolId",
          students: "id, schoolId, classId, roll, &[classId+roll]",
          mtrRecords: "id, schoolId, classId, studentId",
          snapshots: "++id, schoolId, createdAt",
          users: "id, &email, schoolId",
          localProfiles: "++id, &email, schoolId",
        },
      },
      {
        v: 8,
        hasUsers: true,
        stores: {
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
        },
      },
      {
        v: 9,
        hasUsers: true,
        stores: {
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
          meta: "key",
          _mig_localProfiles: "id, &email, schoolId",
        },
      },
      {
        v: 10,
        hasUsers: true,
        stores: {
          school: "id",
          gradingScale: "minPercent, schoolId",
          classes: "id, schoolId",
          students: "id, schoolId, classId, roll, &[classId+roll]",
          mtrRecords: "id, schoolId, classId, studentId",
          snapshots: "++id, schoolId, createdAt",
          users: "id, &email, schoolId",
          flnPhases: "id, schoolId, classId, studentId, phase, subject",
          attendance:
            "id, schoolId, classId, studentId, date, [classId+date], &[studentId+date]",
          meta: "key",
          _mig_localProfiles: "id, &email, schoolId",
        },
      },
      {
        v: 11,
        hasUsers: true,
        stores: {
          school: "id",
          gradingScale: "minPercent, schoolId",
          classes: "id, schoolId",
          students: "id, schoolId, classId, roll, &[classId+roll]",
          mtrRecords: "id, schoolId, classId, studentId",
          snapshots: "++id, schoolId, createdAt",
          users: "id, &email, schoolId",
          flnPhases: "id, schoolId, classId, studentId, phase, subject",
          localProfiles: "id, &email, schoolId",
          attendance:
            "id, schoolId, classId, studentId, date, [classId+date], &[studentId+date]",
          meta: "key",
          _mig_localProfiles: "id, &email, schoolId",
        },
      },
      {
        v: 12,
        hasUsers: true,
        stores: {
          school: "id",
          gradingScale: "minPercent, schoolId",
          classes: "id, schoolId",
          students: "id, schoolId, classId, roll, &[classId+roll]",
          mtrRecords: "id, schoolId, classId, studentId",
          snapshots: "++id, schoolId, createdAt",
          users: "id, &email, schoolId",
          flnPhases: "id, schoolId, classId, studentId, phase, subject",
          localProfiles: "id, &email, schoolId",
          attendance:
            "id, schoolId, classId, studentId, date, [classId+date], &[studentId+date]",
          meta: "key",
        },
      },
      {
        v: 13,
        hasUsers: true,
        stores: {
          school: "id",
          gradingScale: "minPercent, schoolId",
          classes: "id, schoolId",
          students: "id, schoolId, classId, roll, &[classId+roll]",
          mtrRecords: "id, schoolId, classId, studentId",
          snapshots: "++id, schoolId, createdAt",
          users: "id, &email, schoolId",
          flnPhases: "id, schoolId, classId, studentId, phase, subject",
          localProfiles: "id, &email, schoolId",
          attendance:
            "id, schoolId, classId, studentId, date, [classId+date], &[studentId+date]",
          meta: "key",
        },
      },
      {
        v: 14,
        hasUsers: true,
        stores: {
          school: "id",
          gradingScale: "minPercent, schoolId",
          classes: "id, schoolId",
          students: "id, schoolId, classId, roll, &[classId+roll]",
          mtrRecords: "id, schoolId, classId, studentId",
          snapshots: "++id, schoolId, createdAt",
          users: "id, &email, schoolId",
          flnPhases: "id, schoolId, classId, studentId, phase, subject",
          localProfiles: "id, &email, schoolId",
          attendance:
            "id, schoolId, classId, studentId, date, [classId+date], &[studentId+date]",
          meta: "key",
          auditLogs: "++id, schoolId, actorId, action, resourceType, timestamp",
        },
      },
      {
        v: 15,
        hasUsers: true,
        stores: {
          school: "id",
          gradingScale: "minPercent, schoolId",
          classes: "id, schoolId",
          students: "id, schoolId, classId, roll, &[classId+roll]",
          mtrRecords: "id, schoolId, classId, studentId",
          snapshots: "++id, schoolId, createdAt",
          users: "id, &email, schoolId",
          flnPhases: "id, schoolId, classId, studentId, phase, subject",
          localProfiles: "id, &email, schoolId",
          attendance:
            "id, schoolId, classId, studentId, date, [classId+date], &[studentId+date]",
          meta: "key",
          auditLogs: "++id, schoolId, actorId, action, resourceType, timestamp",
          importJobs: "id, schoolId, status, updatedAt",
        },
      },
      {
        v: 16,
        hasUsers: true,
        stores: {
          school: "id",
          gradingScale: "minPercent, schoolId",
          classes: "id, schoolId",
          students:
            "id, schoolId, classId, roll, &[schoolId+classId+roll], [classId+roll]",
          mtrRecords:
            "id, schoolId, classId, studentId, &[schoolId+studentId+phase]",
          snapshots: "++id, schoolId, createdAt",
          users: "id, &email, schoolId",
          flnPhases:
            "id, schoolId, classId, studentId, phase, subject, &[schoolId+studentId+phase+subject]",
          localProfiles: "id, &email, schoolId",
          attendance:
            "id, schoolId, classId, studentId, date, [classId+date], &[schoolId+studentId+date]",
          meta: "key",
          auditLogs: "++id, schoolId, actorId, action, resourceType, timestamp",
          importJobs: "id, schoolId, status, updatedAt",
          processedOps:
            "opId, schoolId, actorId, operation, expiresAt, createdAt",
        },
      },
    ];

    for (const spec of versionStores) {
      const dbName = `upgrade-v${spec.v}-to-v17-${Date.now()}-${Math.random()}`;
      const oldDb = new Dexie(dbName);
      oldDb.version(spec.v).stores(spec.stores);
      await oldDb.open();
      await oldDb.table("school").put({
        id: "school",
        name: `School v${spec.v}`,
        village: "",
        postOffice: "",
        upazila: "",
        district: "",
        ...(spec.v >= 15
          ? { version: 1, updatedAt: "2026-01-01T00:00:00.000Z" }
          : {}),
      });
      await oldDb.table("students").put({
        id: "1_1",
        schoolId: "school",
        classId: 1,
        roll: 1,
        name: `Student v${spec.v}`,
        marks: { বাংলা: 40 },
        ...(spec.v >= 15
          ? { version: 1, updatedAt: "2026-01-01T00:00:00.000Z" }
          : {}),
      });
      if (spec.hasUsers) {
        await oldDb.table("users").bulkPut([
          {
            id: "u-admin",
            email: "admin@school.local",
            fullName: "Admin",
            passwordHash: "h",
            role: "admin",
            ...(spec.v >= 14
              ? { approved: true, assignedClassIds: "all" }
              : {}),
            ...(spec.v >= 15 ? { version: 1 } : {}),
            schoolId: "school",
            createdAt: "2026-01-01",
            updatedAt: "2026-01-01",
          },
          {
            id: "u-teacher",
            email: "teacher@school.local",
            fullName: "Teacher",
            passwordHash: "h",
            role: "teacher",
            approved: false,
            ...(spec.v >= 14 ? { assignedClassIds: [] } : {}),
            ...(spec.v >= 15 ? { version: 1 } : {}),
            schoolId: "school",
            createdAt: "2026-01-01",
            updatedAt: "2026-01-01",
          },
        ]);
      }
      oldDb.close();

      const upgraded = new AppDB(dbName);
      await upgraded.open();
      expect(upgraded.verno).toBe(17);
      expect(upgraded.tables.map((t) => t.name)).toContain("auditLogs");
      expect(upgraded.tables.map((t) => t.name)).toContain("importJobs");
      expect(upgraded.tables.map((t) => t.name)).toContain("processedOps");
      expect(upgraded.tables.map((t) => t.name)).toContain("syncOutbox");
      expect(upgraded.tables.map((t) => t.name)).toContain("syncConflicts");
      const migratedSchool = await upgraded.school.get("school");
      expect(migratedSchool?.name).toBe(`School v${spec.v}`);
      expect(migratedSchool?.version).toBe(1);
      expect(typeof migratedSchool?.updatedAt).toBe("string");
      const migratedStudent = await upgraded.students.get("1_1");
      expect(migratedStudent?.name).toBe(`Student v${spec.v}`);
      expect(migratedStudent?.version).toBe(1);
      expect(typeof migratedStudent?.updatedAt).toBe("string");
      if (spec.hasUsers) {
        const adm = await upgraded.users.get("u-admin");
        const tch = await upgraded.users.get("u-teacher");
        expect(adm?.approved).toBe(true);
        expect(adm?.assignedClassIds).toBe("all");
        expect(adm?.version).toBe(1);
        expect(tch?.approved).toBe(false);
        expect(tch?.assignedClassIds).toEqual([]);
        expect(tch?.version).toBe(1);
      }
      upgraded.close();
      await Dexie.delete(dbName);
    }
  });
});

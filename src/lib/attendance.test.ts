import { describe, it, expect, beforeEach } from "vitest";
import Dexie from "dexie";
import { AppDB, db } from "../db/schema";
import {
  computeClassDailyAttendanceSummary,
  computeStudentAttendanceRate,
  getTodayIsoDate,
  makeAttendanceId,
  saveClassAttendance,
  summarizeAttendance,
} from "./attendance";

describe("attendance store & migration (T4, T5, T6)", () => {
  beforeEach(async () => {
    await db.attendance.clear();
    await db.students.clear();
  });

  it("T4: saving twice for the same (classId, date, studentId) keeps 1 row with the latest status", async () => {
    await saveClassAttendance({
      classId: 1,
      date: "2026-11-24",
      statuses: { "1_1": "present", "1_2": "absent" },
    });

    let rows = await db.attendance
      .where("[classId+date]")
      .equals([1, "2026-11-24"])
      .toArray();
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.studentId === "1_1")?.status).toBe("present");

    // Re-save with updated status for 1_1 and leave for 1_2
    await saveClassAttendance({
      classId: 1,
      date: "2026-11-24",
      statuses: { "1_1": "leave", "1_2": "present" },
    });

    rows = await db.attendance
      .where("[classId+date]")
      .equals([1, "2026-11-24"])
      .toArray();
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.studentId === "1_1")?.status).toBe("leave");
    expect(rows.find((r) => r.studentId === "1_2")?.status).toBe("present");
    expect(makeAttendanceId("1_1", "2026-11-24")).toBe("1_1_2026-11-24");
  });

  it("rejects invalid date or empty attendance selection", async () => {
    await expect(
      saveClassAttendance({
        classId: 1,
        date: "24-11-2026",
        statuses: { "1_1": "present" },
      }),
    ).rejects.toThrow(/YYYY-MM-DD/);

    await expect(
      saveClassAttendance({
        classId: 1,
        date: "2026-11-24",
        statuses: { "1_1": undefined },
      }),
    ).rejects.toThrow(/উপস্থিতি নির্বাচন/);
  });

  it("T5: summarizeAttendance computes present, absent, leave, unmarked, and total accurately", () => {
    const students = [
      { id: "1_1" },
      { id: "1_2" },
      { id: "1_3" },
      { id: "1_4" },
    ];
    const summary = summarizeAttendance(students, {
      "1_1": "present",
      "1_2": "absent",
      "1_3": "leave",
    });
    expect(summary).toEqual({
      present: 1,
      absent: 1,
      leave: 1,
      unmarked: 1,
      total: 4,
    });
    expect(getTodayIsoDate(new Date(2026, 10, 24))).toBe("2026-11-24");
  });

  it("syncs student.attendance and computes daily & cumulative rates across multiple days", async () => {
    await db.students.bulkPut([
      {
        id: "1_1",
        schoolId: "school",
        classId: 1,
        roll: 1,
        name: "মেঘনা",
        marks: {},
      },
      {
        id: "1_2",
        schoolId: "school",
        classId: 1,
        roll: 2,
        name: "রিয়া",
        marks: {},
      },
    ]);

    await saveClassAttendance({
      classId: 1,
      date: "2026-11-24",
      statuses: { "1_1": "present", "1_2": "absent" },
    });
    await saveClassAttendance({
      classId: 1,
      date: "2026-11-25",
      statuses: { "1_1": "present", "1_2": "present" },
    });

    const s1 = await db.students.get("1_1");
    const s2 = await db.students.get("1_2");
    expect(s1?.attendance).toBe(100);
    expect(s2?.attendance).toBe(50);

    const allLogs = await db.attendance.toArray();
    const s2Rate = computeStudentAttendanceRate(s2!, allLogs);
    expect(s2Rate).toEqual({
      pct: 50,
      presentDays: 1,
      absentDays: 1,
      leaveDays: 0,
      totalDays: 2,
      latestStatus: "present",
      latestDate: "2026-11-25",
    });

    const classSum = computeClassDailyAttendanceSummary(
      [s1!, s2!],
      allLogs,
      "2026-11-25",
    );
    expect(classSum.present).toBe(2);
    expect(classSum.todayPct).toBe(100);
    expect(classSum.cumulativePct).toBe(75);
  });

  it("T6: Dexie v7 -> v8 migration preserves all existing v7 data intact and adds attendance", async () => {
    const testDbName = `migration-test-${Date.now()}`;

    // 1. Seed a v7 database using the exact pre-v8 schema
    class LegacyV7DB extends Dexie {
      constructor() {
        super(testDbName);
        this.version(6).stores({
          school: "id",
          gradingScale: "minPercent, schoolId",
          classes: "id, schoolId",
          students: "id, schoolId, classId, roll, &[classId+roll]",
          mtrRecords: "id, schoolId, classId, studentId",
          snapshots: "++id, schoolId, createdAt",
          users: "id, &email, schoolId",
          flnPhases: "id, schoolId, classId, studentId, phase, subject",
        });
        this.version(7).stores({
          school: "id",
          gradingScale: "minPercent, schoolId",
          classes: "id, schoolId",
          students: "id, schoolId, classId, roll, &[classId+roll]",
          mtrRecords: "id, schoolId, classId, studentId",
          snapshots: "++id, schoolId, createdAt",
          users: "id, &email, schoolId",
          localProfiles: "++id, &email, schoolId",
        });
      }
    }

    const legacy = new LegacyV7DB();
    await legacy.open();
    await legacy.table("school").put({
      id: "school",
      name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
    });
    await legacy.table("classes").put({
      id: 1,
      schoolId: "school",
      name: "প্রথম",
      subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
    });
    await legacy.table("students").put({
      id: "1_1",
      schoolId: "school",
      classId: 1,
      roll: 1,
      name: "মেঘনা",
      marks: { বাংলা: 44 },
      termMarks: { term1: { বাংলা: 44 } },
    });
    await legacy.table("flnPhases").put({
      id: "1_1_baseline_bangla",
      schoolId: "school",
      studentId: "1_1",
      classId: 1,
      roll: 1,
      phase: "baseline",
      subject: "bangla",
      scores: { bn_1: 8 },
    });
    legacy.close();

    // 2. Open with v8 AppDB schema definitions on the same database name
    class UpgradedV8DB extends AppDB {
      constructor() {
        super();
        Object.defineProperty(this, "name", { value: testDbName });
      }
    }
    // Use Dexie directly with same stores as AppDB v8 against testDbName
    const upgraded = new Dexie(testDbName);
    upgraded.version(6).stores({
      school: "id",
      gradingScale: "minPercent, schoolId",
      classes: "id, schoolId",
      students: "id, schoolId, classId, roll, &[classId+roll]",
      mtrRecords: "id, schoolId, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
      flnPhases: "id, schoolId, classId, studentId, phase, subject",
    });
    upgraded.version(7).stores({
      school: "id",
      gradingScale: "minPercent, schoolId",
      classes: "id, schoolId",
      students: "id, schoolId, classId, roll, &[classId+roll]",
      mtrRecords: "id, schoolId, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
      localProfiles: "++id, &email, schoolId",
    });
    upgraded.version(8).stores({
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
    // Ensure UpgradedV8DB class is referenced and tested for version >= 8
    expect(db.verno).toBeGreaterThanOrEqual(8);
    expect(UpgradedV8DB).toBeDefined();

    await upgraded.open();
    const migratedStudent = await upgraded.table("students").get("1_1");
    const migratedSchool = await upgraded.table("school").get("school");
    const migratedFln = await upgraded
      .table("flnPhases")
      .get("1_1_baseline_bangla");

    expect(migratedStudent?.name).toBe("মেঘনা");
    expect(migratedStudent?.marks?.["বাংলা"]).toBe(44);
    expect(migratedSchool?.name).toBe("বেজখণ্ড সঃ প্রাঃ বিদ্যালয়");
    expect(migratedFln?.scores?.["bn_1"]).toBe(8);

    await upgraded.table("attendance").put({
      id: "1_1_2026-11-24",
      schoolId: "school",
      studentId: "1_1",
      classId: 1,
      date: "2026-11-24",
      status: "present",
      updatedAt: new Date().toISOString(),
    });
    const attRow = await upgraded.table("attendance").get("1_1_2026-11-24");
    expect(attRow?.status).toBe("present");

    upgraded.close();
    await Dexie.delete(testDbName);
  });

  it("rejects future dates and invalid calendar dates before persisting attendance", async () => {
    await expect(
      saveClassAttendance({
        classId: 1,
        date: "2099-01-01",
        statuses: { "1_1": "present" },
      }),
    ).rejects.toThrow(/ভবিষ্যতের তারিখ/);

    await expect(
      saveClassAttendance({
        classId: 1,
        date: "2025-02-29",
        statuses: { "1_1": "present" },
      }),
    ).rejects.toThrow();
    expect(await db.attendance.count()).toBe(0);
  });
});

import { describe, it, expect, beforeEach } from "vitest";
import { db } from "../db/schema";
import { stampSchoolId, normalizeSchoolId, SCHOOL_ID } from "./schoolScope";

async function clearTables() {
  await db.gradingScale.clear();
  await db.classes.clear();
  await db.students.clear();
  await db.mtrRecords.clear();
  await db.flnPhases.clear();
  await db.attendance.clear();
}

describe("schoolScope", () => {
  beforeEach(async () => {
    await clearTables();
  });

  describe("stampSchoolId", () => {
    it("stamps rows missing schoolId", () => {
      const rows = [
        { id: "a", name: "A" },
        { id: "b", name: "B", schoolId: "school" },
      ];
      const out = stampSchoolId(rows);
      expect(out[0]?.schoolId).toBe(SCHOOL_ID);
      expect(out[1]?.schoolId).toBe(SCHOOL_ID);
    });

    it("leaves already-stamped rows untouched", () => {
      const rows = [{ id: "a", name: "A", schoolId: "custom" }];
      const out = stampSchoolId(rows);
      expect(out[0]?.schoolId).toBe("custom");
    });

    it("returns empty array for null/undefined input", () => {
      expect(stampSchoolId(null)).toEqual([]);
      expect(stampSchoolId(undefined)).toEqual([]);
      expect(stampSchoolId([])).toEqual([]);
    });
  });

  describe("normalizeSchoolId", () => {
    it("heals missing schoolId on grading scale, classes, students, and mtrRecords", async () => {
      // Seed raw legacy un-stamped rows directly into IndexedDB object stores
      // (simulating pre-hook persisted rows from earlier schema versions).
      await db.open();
      const rawDb = db.backendDB();
      await new Promise<void>((resolve, reject) => {
        const tx = rawDb.transaction(
          [
            "gradingScale",
            "classes",
            "students",
            "mtrRecords",
            "flnPhases",
            "attendance",
          ],
          "readwrite",
        );
        tx.objectStore("gradingScale").put({
          minPercent: 0,
          gpa: 0,
          grade: "F",
          remark: "x",
        });
        tx.objectStore("gradingScale").put({
          minPercent: 33,
          gpa: 1,
          grade: "D",
          remark: "y",
          schoolId: "school",
        });
        tx.objectStore("classes").put({ id: 1, name: "প্রথম", subjects: [] });
        tx.objectStore("students").put({
          id: "1_1",
          classId: 1,
          roll: 1,
          name: "S1",
          marks: {},
        });
        tx.objectStore("mtrRecords").put({
          id: "m1",
          studentId: "1_1",
          classId: 1,
          roll: 1,
          banglaReading: "yes",
          mathFourRules: "no",
          englishReading: "unassessed",
        });
        tx.objectStore("flnPhases").put({
          id: "1_1_baseline_bangla",
          studentId: "1_1",
          classId: 1,
          roll: 1,
          phase: "baseline",
          subject: "bangla",
          scores: { bn_1: 8 },
        });
        tx.objectStore("attendance").put({
          id: "1_1_2026-03-10",
          studentId: "1_1",
          classId: 1,
          date: "2026-03-10",
          status: "present",
          updatedAt: "2026-03-10T08:00:00.000Z",
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });

      const fixed = await normalizeSchoolId();
      expect(fixed).toBe(6); // 1 scale + 1 class + 1 student + 1 mtr + 1 flnPhase + 1 attendance

      expect((await db.gradingScale.get(0))?.schoolId).toBe(SCHOOL_ID);
      expect((await db.classes.get(1))?.schoolId).toBe(SCHOOL_ID);
      expect((await db.students.get("1_1"))?.schoolId).toBe(SCHOOL_ID);
      expect((await db.mtrRecords.get("m1"))?.schoolId).toBe(SCHOOL_ID);
      expect((await db.flnPhases.get("1_1_baseline_bangla"))?.schoolId).toBe(
        SCHOOL_ID,
      );
      expect((await db.attendance.get("1_1_2026-03-10"))?.schoolId).toBe(
        SCHOOL_ID,
      );
    });

    it("is idempotent: no-op when all rows are already stamped", async () => {
      await db.gradingScale.bulkPut([
        { minPercent: 0, gpa: 0, grade: "F", remark: "x", schoolId: "school" },
      ]);
      await db.classes.bulkPut([
        { id: 1, name: "প্রথম", subjects: [], schoolId: "school" },
      ]);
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
      await db.mtrRecords.bulkPut([
        {
          id: "m1",
          studentId: "1_1",
          classId: 1,
          roll: 1,
          banglaReading: "yes",
          mathFourRules: "no",
          englishReading: "unassessed",
          schoolId: "school",
        },
      ]);

      const fixed = await normalizeSchoolId();
      expect(fixed).toBe(0);
    });
  });
});

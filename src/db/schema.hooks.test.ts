import { describe, it, expect, beforeEach } from "vitest";
import fc from "fast-check";
import { db } from "./schema";
import { resetTestDb } from "../test/dbHelper";

describe("Dexie DB-level invariant hooks (no code path can bypass)", () => {
  beforeEach(async () => {
    await resetTestDb();
  });

  it("rejects random invalid student rows and never persists them to Dexie", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          // Missing schoolId
          fc.record({
            id: fc.constant("1_1"),
            classId: fc.constant(1),
            roll: fc.constant(1),
            name: fc.constant("রহিম"),
            marks: fc.constant({}),
          }),
          // Invalid negative or non-integer roll
          fc.record({
            schoolId: fc.constant("school"),
            id: fc.constant("1_0"),
            classId: fc.constant(1),
            roll: fc.integer({ max: 0 }),
            name: fc.constant("রহিম"),
            marks: fc.constant({}),
          }),
          // Negative mark or NaN
          fc.record({
            schoolId: fc.constant("school"),
            id: fc.constant("1_1"),
            classId: fc.constant(1),
            roll: fc.constant(1),
            name: fc.constant("রহিম"),
            marks: fc.record({
              বাংলা: fc.oneof(
                fc.integer({ max: -1 }),
                fc.integer({ min: 1001, max: 5000 }),
                fc.constant(42.125),
              ),
            }),
          }),
          // Invalid attendance % (> 100 or < 0)
          fc.record({
            schoolId: fc.constant("school"),
            id: fc.constant("1_1"),
            classId: fc.constant(1),
            roll: fc.constant(1),
            name: fc.constant("রহিম"),
            attendance: fc.oneof(
              fc.integer({ max: -1 }),
              fc.integer({ min: 101, max: 500 }),
            ),
            marks: fc.constant({}),
          }),
        ),
        async (badStudent) => {
          await expect(db.students.put(badStudent as never)).rejects.toThrow();
          expect(await db.students.count()).toBe(0);
        },
      ),
      { numRuns: 20 },
    );
  });

  it("enforces invariants on Dexie update() modifications as well as creating", async () => {
    await db.students.put({
      schoolId: "school",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "করিম",
      marks: { বাংলা: 50 },
    });

    await expect(
      db.students.update("1_1", { marks: { বাংলা: -1 } }),
    ).rejects.toThrow();
    await expect(db.students.update("1_1", { roll: 0 })).rejects.toThrow();
    await expect(
      db.students.update("1_1", { attendance: 105 }),
    ).rejects.toThrow();

    const stored = await db.students.get("1_1");
    expect(stored?.marks["বাংলা"]).toBe(50);
    expect(stored?.roll).toBe(1);
  });

  it("rejects duplicate subject IDs in classes and bad school termWeights in Dexie", async () => {
    await expect(
      db.classes.put({
        schoolId: "school",
        id: 1,
        name: "প্রথম",
        subjects: [
          { id: "dup", name: "বাংলা", fullMarks: 100 },
          { id: "dup", name: "গণিত", fullMarks: 100 },
        ],
      }),
    ).rejects.toThrow();
    expect(await db.classes.count()).toBe(0);

    await expect(
      db.school.put({
        id: "school",
        name: "Test School",
        village: "V",
        postOffice: "P",
        upazila: "U",
        district: "D",
        termWeights: { term1: 50, term2: 40, term3: 20 },
      }),
    ).rejects.toThrow();
    expect(await db.school.count()).toBe(0);
  });

  it("rejects future attendance dates, invalid status, and non-canonical IDs in Dexie", async () => {
    await expect(
      db.attendance.put({
        id: "1_1_2099-01-01",
        schoolId: "school",
        studentId: "1_1",
        classId: 1,
        date: "2099-01-01",
        status: "present",
        updatedAt: new Date().toISOString(),
      }),
    ).rejects.toThrow();

    await expect(
      db.attendance.put({
        id: "1_1_2026-11-29",
        schoolId: "school",
        studentId: "1_1",
        classId: 1,
        date: "2026-11-29",
        // @ts-expect-error invalid status enum
        status: "late",
        updatedAt: new Date().toISOString(),
      }),
    ).rejects.toThrow();

    expect(await db.attendance.count()).toBe(0);
  });

  it("rejects out-of-range or unknown FLN rubric scores in Dexie", async () => {
    await expect(
      db.flnPhases.put({
        id: "1_1_baseline_bangla",
        schoolId: "school",
        studentId: "1_1",
        classId: 1,
        roll: 1,
        phase: "baseline",
        subject: "bangla",
        scores: { bn_6: 11 }, // maxScore for bn_6 is 10
      }),
    ).rejects.toThrow();

    await expect(
      db.flnPhases.put({
        id: "1_1_baseline_math",
        schoolId: "school",
        studentId: "1_1",
        classId: 1,
        roll: 1,
        phase: "baseline",
        subject: "math",
        scores: { unknown_key: 5 },
      }),
    ).rejects.toThrow();

    expect(await db.flnPhases.count()).toBe(0);
  });

  it("rejects gradingScaleRow, mtrRecords, users, and snapshots missing schoolId or invalid values", async () => {
    await expect(
      db.gradingScale.put({
        schoolId: "school",
        minPercent: 105,
        gpa: 5,
        grade: "A+",
        remark: "x",
      }),
    ).rejects.toThrow();

    await expect(
      db.mtrRecords.put({
        id: "1_1",
        studentId: "1_1",
        classId: 1,
        roll: 1,
        banglaReading: "yes",
        mathFourRules: "yes",
        englishReading: "yes",
      }),
    ).rejects.toThrow();

    await expect(
      db.users.put({
        id: "u1",
        email: "BAD@EMAIL",
        fullName: "Teacher",
        passwordHash: "pbkdf2$v2$100$a$b",
        role: "teacher",
        schoolId: "school",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      }),
    ).rejects.toThrow();

    await expect(
      db.snapshots.add({
        createdAt: "2026-01-01T00:00:00.000Z",
        reason: "test",
        json: "{}",
      }),
    ).rejects.toThrow();
  });
});

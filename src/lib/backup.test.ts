import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  buildBackup,
  applyBackup,
  downloadBackup,
  recordLastBackupTime,
  getLastBackupTime,
  getBackupFreshness,
  LAST_BACKUP_STORAGE_KEY,
} from "./backup";
import { encryptBackup, decryptBackup } from "./encryptedBackup";
import { db } from "../db/schema";
import type { Student } from "../types";

describe("backup", () => {
  beforeEach(async () => {
    localStorage.clear();
    await db.school.clear();
    await db.classes.clear();
    await db.students.clear();
    await db.gradingScale.clear();
    await db.mtrRecords.clear();
    await db.flnPhases.clear();
    await db.attendance.clear();
    await db.snapshots.clear();
    const { DEFAULT_SCHOOL, DEFAULT_CLASSES, DEFAULT_GRADING_SCALE } =
      await import("../db/seed");
    await db.school.put(DEFAULT_SCHOOL);
    await db.classes.bulkPut(DEFAULT_CLASSES.slice(0, 2));
    await db.gradingScale.bulkPut(DEFAULT_GRADING_SCALE);
  });

  it("builds backup with all fields at version 2", async () => {
    const backup = await buildBackup();
    expect(backup.version).toBe(2);
    expect(backup.school).toBeDefined();
    expect(backup.classes.length).toBeGreaterThan(0);
    expect(backup.gradingScale.length).toBeGreaterThan(0);
    expect(Array.isArray(backup.attendance)).toBe(true);
    expect(backup.exportedAt).toBeDefined();
  });

  it("applies backup and restores data", async () => {
    const backup = await buildBackup();
    const json = JSON.stringify(backup);
    await db.students.put({
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "Temp",
      marks: {},
      schoolId: "school",
    } as Student);
    await applyBackup(json);
    const students = await db.students.toArray();
    expect(students.length).toBe(backup.students.length);
  });

  it("throws on invalid JSON", async () => {
    await expect(applyBackup("not json")).rejects.toThrow();
  });

  it("throws on invalid structure", async () => {
    await expect(applyBackup(JSON.stringify({ foo: "bar" }))).rejects.toThrow();
  });

  it("correctly tracks and evaluates backup freshness SLA", () => {
    // 1. Initial state: no backup recorded
    const initial = getBackupFreshness();
    expect(initial.needsBackup).toBe(true);
    expect(initial.daysAgo).toBeNull();

    // 2. Record backup now
    recordLastBackupTime();
    const now = getLastBackupTime();
    expect(now).toBeDefined();
    const fresh = getBackupFreshness();
    expect(fresh.needsBackup).toBe(false);
    expect(fresh.daysAgo).toBe(0);

    // 3. Simulate backup taken 8 days ago
    const eightDaysAgo = new Date(
      Date.now() - 8 * 24 * 60 * 60 * 1000,
    ).toISOString();
    localStorage.setItem(LAST_BACKUP_STORAGE_KEY, eightDaysAgo);
    const stale = getBackupFreshness();
    expect(stale.needsBackup).toBe(true);
    expect(stale.daysAgo).toBe(8);
    expect(stale.message).toContain("8 দিন আগের");

    // 4. Simulate backup taken 2 days ago
    const twoDaysAgo = new Date(
      Date.now() - 2 * 24 * 60 * 60 * 1000,
    ).toISOString();
    localStorage.setItem(LAST_BACKUP_STORAGE_KEY, twoDaysAgo);
    const twoDays = getBackupFreshness();
    expect(twoDays.needsBackup).toBe(false);
    expect(twoDays.daysAgo).toBe(2);
    expect(twoDays.message).toContain("2 দিন আগে");

    // 5. Invalid date string
    localStorage.setItem(LAST_BACKUP_STORAGE_KEY, "invalid-date");
    expect(getBackupFreshness().needsBackup).toBe(true);
  });

  it("round-trips flnPhases and mtrRecords identically through applyBackup", async () => {
    await db.flnPhases.put({
      id: "1_1_baseline_bangla",
      schoolId: "school",
      studentId: "1_1",
      classId: 1,
      roll: 1,
      phase: "baseline",
      subject: "bangla",
      scores: { bn_1: 3, bn_2: null },
    });
    await db.mtrRecords.put({
      id: "m1",
      schoolId: "school",
      studentId: "1_1",
      classId: 1,
      roll: 1,
      banglaReading: "yes",
      mathFourRules: "no",
      englishReading: "yes",
      phase: "baseline",
    });
    const backup = await buildBackup();
    expect(backup.flnPhases.length).toBe(1);
    expect(backup.mtrRecords.length).toBe(1);
    await db.flnPhases.clear();
    await db.mtrRecords.clear();
    await applyBackup(JSON.stringify(backup));
    const phases = await db.flnPhases.toArray();
    const mtrs = await db.mtrRecords.toArray();
    expect(phases.length).toBe(1);
    expect(phases[0]?.subject).toBe("bangla");
    expect(phases[0]?.scores).toEqual({ bn_1: 3, bn_2: null });
    expect(mtrs.length).toBe(1);
    expect(mtrs[0]?.banglaReading).toBe("yes");
  });

  it("round-trips encrypted backup with flnPhases and mtrRecords identically through decrypt and applyBackup", async () => {
    await db.flnPhases.put({
      id: "1_2_midline_math",
      schoolId: "school",
      studentId: "1_2",
      classId: 1,
      roll: 2,
      phase: "midline",
      subject: "math",
      scores: { math_1: 4, math_2: 5 },
    });
    await db.mtrRecords.put({
      id: "m2",
      schoolId: "school",
      studentId: "1_2",
      classId: 1,
      roll: 2,
      banglaReading: "no",
      mathFourRules: "yes",
      englishReading: "no",
      phase: "midline",
    });
    const backup = await buildBackup();
    const json = JSON.stringify(backup);
    const encrypted = await encryptBackup(json, "TeacherP@ssword123!");
    const decrypted = await decryptBackup(encrypted, "TeacherP@ssword123!");
    await db.flnPhases.clear();
    await db.mtrRecords.clear();
    await applyBackup(decrypted);

    const phases = await db.flnPhases.toArray();
    const mtrs = await db.mtrRecords.toArray();
    expect(phases.length).toBe(1);
    expect(phases[0]?.id).toBe("1_2_midline_math");
    expect(phases[0]?.subject).toBe("math");
    expect(phases[0]?.scores).toEqual({ math_1: 4, math_2: 5 });
    expect(mtrs.length).toBe(1);
    expect(mtrs[0]?.mathFourRules).toBe("yes");
  });

  it("downloads backup file triggering blob download and SLA timestamp", async () => {
    const json = await downloadBackup();
    expect(json).toBeDefined();
    expect(getLastBackupTime()).not.toBeNull();
  });

  it("round-trips every domain table including attendance identically", async () => {
    await db.students.put({
      id: "1_1",
      schoolId: "school",
      classId: 1,
      roll: 1,
      name: "তানহা",
      marks: { বাংলা: 45 },
    });
    await db.mtrRecords.put({
      id: "1_1",
      schoolId: "school",
      studentId: "1_1",
      classId: 1,
      roll: 1,
      banglaReading: "yes",
      mathFourRules: "yes",
      englishReading: "no",
    });
    await db.flnPhases.put({
      id: "1_1_baseline_bangla",
      schoolId: "school",
      studentId: "1_1",
      classId: 1,
      roll: 1,
      phase: "baseline",
      subject: "bangla",
      scores: { bn_1: 10 },
    });
    await db.attendance.put({
      id: "1_1_2026-03-10",
      schoolId: "school",
      studentId: "1_1",
      classId: 1,
      date: "2026-03-10",
      status: "present",
      updatedAt: "2026-03-10T08:00:00.000Z",
    });

    const original = await buildBackup();
    expect(original.version).toBe(2);
    expect(original.attendance).toHaveLength(1);

    await Promise.all([
      db.school.clear(),
      db.gradingScale.clear(),
      db.classes.clear(),
      db.students.clear(),
      db.mtrRecords.clear(),
      db.flnPhases.clear(),
      db.attendance.clear(),
    ]);

    await applyBackup(JSON.stringify(original));

    expect(await db.school.get("school")).toEqual(original.school);
    expect(await db.gradingScale.toArray()).toEqual(original.gradingScale);
    expect(await db.classes.toArray()).toEqual(original.classes);
    expect(await db.students.toArray()).toEqual(original.students);
    expect(await db.mtrRecords.toArray()).toEqual(original.mtrRecords);
    expect(await db.flnPhases.toArray()).toEqual(original.flnPhases);
    expect(await db.attendance.toArray()).toEqual(original.attendance);
  });

  it("restores legacy v1 backup missing attendance and optional mtrRecords", async () => {
    const legacyV1 = {
      version: 1,
      exportedAt: "2026-01-01T00:00:00.000Z",
      school: await db.school.get("school"),
      gradingScale: await db.gradingScale.toArray(),
      classes: await db.classes.toArray(),
      students: [
        {
          id: "1_2",
          classId: 1,
          roll: 2,
          name: "পুরোনো শিক্ষার্থী",
          marks: { বাংলা: 40 },
        },
      ],
    };

    await applyBackup(JSON.stringify(legacyV1));
    expect((await db.students.get("1_2"))?.name).toBe("পুরোনো শিক্ষার্থী");
    expect(await db.mtrRecords.toArray()).toEqual([]);
    expect(await db.flnPhases.toArray()).toEqual([]);
    expect(await db.attendance.toArray()).toEqual([]);
  });

  it("rejects malformed backup inputs before mutating DB and filters invalid class rows", async () => {
    await db.students.put({
      id: "1_9",
      schoolId: "school",
      classId: 1,
      roll: 9,
      name: "Protected Student",
      marks: {},
    });

    const malformedPayloads = [
      "null",
      "[]",
      '"just a string"',
      "42",
      JSON.stringify({
        school: null,
        gradingScale: [],
        classes: [{ id: 1, name: "পথম", subjects: [] }],
        students: [],
      }),
      JSON.stringify({
        school: [],
        gradingScale: [],
        classes: [{ id: 1, name: "প্রথম", subjects: [] }],
        students: [],
      }),
      JSON.stringify({
        gradingScale: "bad",
        classes: [{ id: 1, name: "প্রথম", subjects: [] }],
        students: [],
      }),
      JSON.stringify({
        gradingScale: [],
        classes: [{ id: 1, name: "প্রথম", subjects: [] }],
        students: [],
        mtrRecords: "not-an-array",
      }),
      JSON.stringify({
        gradingScale: [],
        classes: [{ id: 1, name: "প্রথম", subjects: [] }],
        students: [],
        attendance: { bad: true },
      }),
      JSON.stringify({
        gradingScale: [{ minPercent: "bad" }],
        classes: [{ id: 1, name: "প্রথম", subjects: [] }],
        students: [],
      }),
    ];

    for (const payload of malformedPayloads) {
      await expect(applyBackup(payload)).rejects.toThrow();
    }

    // Existing DB data must remain completely untouched after every rejected backup
    expect((await db.students.get("1_9"))?.name).toBe("Protected Student");

    // Mixed valid + invalid classes must write ONLY the validated classes array
    await applyBackup(
      JSON.stringify({
        version: 2,
        exportedAt: "2026-03-10T00:00:00.000Z",
        gradingScale: [],
        classes: [{ id: 1, name: "প্রথম", subjects: [] }, { broken: true }],
        students: [],
      }),
    );
    const savedClasses = await db.classes.toArray();
    expect(savedClasses).toHaveLength(1);
    expect(savedClasses[0]?.id).toBe(1);

    // Mid-transaction failure must roll back ALL writes cleanly (nothing changes)
    await db.students.put({
      id: "1_50",
      schoolId: "school",
      classId: 1,
      roll: 50,
      name: "Should Survive Rollback",
      marks: {},
    });
    const putSpy = vi
      .spyOn(db.attendance, "bulkPut")
      .mockRejectedValueOnce(new Error("Simulated mid-tx write failure"));

    await expect(
      applyBackup(
        JSON.stringify({
          version: 2,
          exportedAt: "2026-03-10T00:00:00.000Z",
          gradingScale: [],
          classes: [{ id: 1, name: "প্রথম", subjects: [] }],
          students: [
            { id: "1_1", classId: 1, roll: 1, name: "Replaced", marks: {} },
          ],
          attendance: [
            {
              id: "1_1_2026-03-10",
              studentId: "1_1",
              classId: 1,
              date: "2026-03-10",
              status: "present",
              updatedAt: "2026-03-10T08:00:00.000Z",
            },
          ],
        }),
      ),
    ).rejects.toThrow("Simulated mid-tx write failure");
    putSpy.mockRestore();

    expect((await db.students.get("1_50"))?.name).toBe(
      "Should Survive Rollback",
    );
    expect(await db.students.get("1_1")).toBeUndefined();
  });
});

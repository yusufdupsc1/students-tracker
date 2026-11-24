import { describe, it, expect, beforeEach } from "vitest";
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
    await db.snapshots.clear();
    const { DEFAULT_SCHOOL, DEFAULT_CLASSES, DEFAULT_GRADING_SCALE } =
      await import("../db/seed");
    await db.school.put(DEFAULT_SCHOOL);
    await db.classes.bulkPut(DEFAULT_CLASSES.slice(0, 2));
    await db.gradingScale.bulkPut(DEFAULT_GRADING_SCALE);
  });

  it("builds backup with all fields", async () => {
    const backup = await buildBackup();
    expect(backup.version).toBe(1);
    expect(backup.school).toBeDefined();
    expect(backup.classes.length).toBeGreaterThan(0);
    expect(backup.gradingScale.length).toBeGreaterThan(0);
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
      scores: { odd: 3, even: null },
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
    expect(phases[0].subject).toBe("bangla");
    expect(phases[0].scores).toEqual({ odd: 3, even: null });
    expect(mtrs.length).toBe(1);
    expect(mtrs[0].banglaReading).toBe("yes");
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
      scores: { level1: 4, level2: 5 },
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
    expect(phases[0].id).toBe("1_2_midline_math");
    expect(phases[0].subject).toBe("math");
    expect(phases[0].scores).toEqual({ level1: 4, level2: 5 });
    expect(mtrs.length).toBe(1);
    expect(mtrs[0].mathFourRules).toBe("yes");
  });

  it("downloads backup file triggering blob download and SLA timestamp", async () => {
    const json = await downloadBackup();
    expect(json).toBeDefined();
    expect(getLastBackupTime()).not.toBeNull();
  });
});

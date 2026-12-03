import { describe, it, expect, beforeEach } from "vitest";
import { db } from "../db/schema";
import type { ImportResult } from "./importXlsx";
import type { Student } from "../types";
import { computeImportDiff } from "./importDiff";

const baseSchool = {
  id: "school",
  name: "S",
  village: "",
  postOffice: "",
  upazila: "",
  district: "",
};

const baseStudent = (overrides: Partial<Student> = {}): Student => ({
  schoolId: "school",
  id: "1_1",
  classId: 1,
  roll: 1,
  name: "X",
  marks: {},
  ...overrides,
});

const baseResult = (overrides: Partial<ImportResult> = {}): ImportResult => ({
  school: baseSchool,
  gradingScale: [],
  classes: [{ schoolId: "school", id: 1, name: "প্রথম", subjects: [] }],
  students: [],
  issues: [],
  ...overrides,
});

describe("computeImportDiff", () => {
  beforeEach(async () => {
    localStorage.clear();
    await db.students.clear();
    await db.classes.clear();
  });

  it("counts added, updated, unchanged and skipped students", async () => {
    await db.students.put({
      ...baseStudent({ id: "1_1", name: "Old", roll: 1 }),
    });
    await db.students.put({
      ...baseStudent({ id: "1_2", name: "Same", roll: 2 }),
    });

    const result = baseResult({
      students: [
        { ...baseStudent({ id: "1_1", name: "New", roll: 1 }) },
        { ...baseStudent({ id: "1_2", name: "Same", roll: 2 }) },
        { ...baseStudent({ id: "1_3", name: "Added", roll: 3 }) },
      ],
      issues: ["সারি 2: নাম নেই — বাদ দেওয়া হয়েছে"],
    });

    const diff = await computeImportDiff(result);
    expect(diff.classesAffected).toEqual([1]);
    expect(diff.incomingStudents).toBe(3);
    expect(diff.existingStudents).toBe(2);
    expect(diff.added.length).toBe(1);
    expect(diff.added[0]?.name).toBe("Added");
    expect(diff.updated.length).toBe(1);
    expect(diff.updated[0]?.existing.name).toBe("Old");
    expect(diff.updated[0]?.incoming.name).toBe("New");
    expect(diff.unchanged).toBe(1);
    expect(diff.skipped).toBe(1);
  });

  it("reports duplicate roll warnings from issues", async () => {
    const result = baseResult({
      students: [],
      issues: ["সারি 3: ক্লাস 1 এ রোল 5 ডুপ্লিকেট — বাদ"],
    });

    const diff = await computeImportDiff(result);
    expect(diff.duplicateRollWarnings.length).toBe(1);
    expect(diff.duplicateRollWarnings[0]).toContain("ডুপ্লিকেট");
  });

  it("detects updates when termMarks differ", async () => {
    await db.students.put({
      ...baseStudent({
        id: "1_1",
        name: "Test",
        roll: 1,
        termMarks: { term1: { বাংলা: 40 } },
      }),
    });

    const result = baseResult({
      students: [
        {
          ...baseStudent({
            id: "1_1",
            name: "Test",
            roll: 1,
            termMarks: { term1: { বাংলা: 45 } },
          }),
        },
      ],
    });

    const diff = await computeImportDiff(result);
    expect(diff.updated.length).toBe(1);
    expect(diff.unchanged).toBe(0);
  });

  it("handles empty import against empty database", async () => {
    const result = baseResult({ students: [], issues: [] });
    const diff = await computeImportDiff(result);
    expect(diff.added).toEqual([]);
    expect(diff.updated).toEqual([]);
    expect(diff.unchanged).toBe(0);
    expect(diff.skipped).toBe(0);
  });
});

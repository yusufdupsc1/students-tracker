import { describe, expect, it } from "vitest";
import { DEFAULT_GRADING_SCALE } from "../db/seed";
import type { ClassConfig, Student } from "../types";
import {
  computeClassSubjectMatrix,
  computeTermProgressComparison,
  countStudentsWithMarksForTerm,
  findMissingSubjectNames,
  findWeakestSubject,
} from "./dashboardTermAnalytics";

const CLASS_1: ClassConfig = {
  id: 1,
  name: "প্রথম শ্রেণি",
  subjects: [
    { id: "bn", name: "বাংলা", fullMarks: 100 },
    { id: "en", name: "ইংরেজি", fullMarks: 100 },
    { id: "math", name: "গণিত", fullMarks: 100 },
    { id: "rel", name: "ধর্ম", fullMarks: 0 },
  ],
};

function makeStudent(overrides: Partial<Student> & { id: string }): Student {
  return {
    roll: 1,
    name: "শিক্ষার্থী",
    classId: 1,
    marks: {},
    ...overrides,
  };
}

describe("dashboardTermAnalytics", () => {
  const classMap = new Map<number, ClassConfig>([[1, CLASS_1]]);

  it("counts students with marks per term without double-counting blanks", () => {
    const students: Student[] = [
      makeStudent({
        id: "s1",
        marks: { বাংলা: 80, ইংরেজি: 70, গণিত: 90 },
        termMarks: {
          term1: { বাংলা: 80, ইংরেজি: 70, গণিত: 90 },
          term2: { বাংলা: 85, ইংরেজি: 75, গণিত: 95 },
        },
      }),
      makeStudent({
        id: "s2",
        marks: { বাংলা: 40 },
        termMarks: {
          term1: { বাংলা: 40 },
          term2: {},
        },
      }),
      makeStudent({
        id: "s3",
        marks: {},
      }),
    ];

    expect(countStudentsWithMarksForTerm(students, classMap, "term1")).toBe(2);
    expect(countStudentsWithMarksForTerm(students, classMap, "term2")).toBe(1);
    expect(countStudentsWithMarksForTerm(students, classMap, "term3")).toBe(0);
  });

  it("detects weakest active subject and missing active subjects for a term", () => {
    const s = makeStudent({
      id: "s1",
      termMarks: {
        term1: { বাংলা: 75, ইংরেজি: 28, গণিত: null },
      },
    });

    const weakest = findWeakestSubject(s, CLASS_1, "term1");
    expect(weakest?.subjectName).toBe("ইংরেজি");
    expect(weakest?.mark).toBe(28);
    expect(weakest?.pct).toBeCloseTo(28, 1);

    const missing = findMissingSubjectNames(s, CLASS_1, "term1");
    expect(missing).toEqual(["গণিত"]);
  });

  it("computes Term 1 -> Term 2 progress only for students fully evaluated in both terms", () => {
    const students: Student[] = [
      // Improved (+10%)
      makeStudent({
        id: "s1",
        roll: 1,
        name: "আরিফ",
        termMarks: {
          term1: { বাংলা: 60, ইংরেজি: 60, গণিত: 60 },
          term2: { বাংলা: 70, ইংরেজি: 70, গণিত: 70 },
        },
      }),
      // Declined (-10%)
      makeStudent({
        id: "s2",
        roll: 2,
        name: "মিম",
        termMarks: {
          term1: { বাংলা: 80, ইংরেজি: 80, গণিত: 80 },
          term2: { বাংলা: 70, ইংরেজি: 70, গণিত: 70 },
        },
      }),
      // Unchanged (0%)
      makeStudent({
        id: "s3",
        roll: 3,
        name: "রাফি",
        termMarks: {
          term1: { বাংলা: 50, ইংরেজি: 50, গণিত: 50 },
          term2: { বাংলা: 50, ইংরেজি: 50, গণিত: 50 },
        },
      }),
      // Incomplete in term2 — must be excluded to prevent false drop
      makeStudent({
        id: "s4",
        roll: 4,
        name: "তানিয়া",
        termMarks: {
          term1: { বাংলা: 90, ইংরেজি: 90, গণিত: 90 },
          term2: { বাংলা: 90 },
        },
      }),
    ];

    const summary = computeTermProgressComparison(
      students,
      classMap,
      DEFAULT_GRADING_SCALE,
      "term1",
      "term2",
    );

    expect(summary.comparedCount).toBe(3);
    expect(summary.improvedCount).toBe(1);
    expect(summary.declinedCount).toBe(1);
    expect(summary.unchangedCount).toBe(1);
    expect(summary.avgDelta).toBeCloseTo(0, 2);
  });

  it("computes Class x Subject matrix with bands and pass rates for selected term", () => {
    const students: Student[] = [
      makeStudent({
        id: "s1",
        roll: 1,
        termMarks: { term1: { বাংলা: 90, ইংরেজি: 30, গণিত: 60 } },
      }),
      makeStudent({
        id: "s2",
        roll: 2,
        termMarks: { term1: { বাংলা: 80, ইংরেজি: 40, গণিত: 70 } },
      }),
    ];

    const matrix = computeClassSubjectMatrix([CLASS_1], students, "term1", 40);
    expect(matrix.subjects).toEqual(["বাংলা", "ইংরেজি", "গণিত"]);
    const row = matrix.rows[0];
    expect(row?.cells["বাংলা"]?.band).toBe("strong");
    expect(row?.cells["বাংলা"]?.avgPct).toBeCloseTo(85, 1);
    expect(row?.cells["বাংলা"]?.passRatePct).toBeCloseTo(100, 1);
    expect(row?.cells["ইংরেজি"]?.band).toBe("risk");
    expect(row?.cells["ইংরেজি"]?.passRatePct).toBeCloseTo(50, 1);
    expect(row?.cells["গণিত"]?.band).toBe("good");
  });
});

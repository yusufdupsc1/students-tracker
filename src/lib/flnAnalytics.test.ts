import { describe, it, expect } from "vitest";
import {
  buildFLNRecordId,
  findFLNRecord,
  computeStudentPhaseSubjectAvg,
  computeSkillGapMatrix,
} from "./flnAnalytics";
import type { ClassConfig, FLNPhaseRecord, Student } from "../types";

const CLASSES: ClassConfig[] = [
  { id: 1, name: "প্রথম", subjects: [], schoolId: "school" },
  { id: 2, name: "দ্বিতীয়", subjects: [], schoolId: "school" },
];

const STUDENTS: Student[] = [
  {
    id: "1_1",
    classId: 1,
    roll: 1,
    name: "মেঘনা",
    marks: {},
    schoolId: "school",
  },
  {
    id: "1_2",
    classId: 1,
    roll: 2,
    name: "রহিম",
    marks: {},
    schoolId: "school",
  },
  {
    id: "2_1",
    classId: 2,
    roll: 1,
    name: "করিম",
    marks: {},
    schoolId: "school",
  },
];

describe("flnAnalytics", () => {
  it("builds stable composite FLN record IDs", () => {
    expect(buildFLNRecordId(1, 5, "baseline", "bangla")).toBe(
      "1_5_baseline_bangla",
    );
    expect(buildFLNRecordId(3, 12, "endline", "math")).toBe(
      "3_12_endline_math",
    );
  });

  it("finds records by studentId or fallback classId + roll", () => {
    const records: FLNPhaseRecord[] = [
      {
        id: "1_1_baseline_bangla",
        studentId: "1_1",
        classId: 1,
        roll: 1,
        phase: "baseline",
        subject: "bangla",
        scores: { bn_1: 8 },
      },
      {
        id: "legacy_1_2",
        studentId: "old_id",
        classId: 1,
        roll: 2,
        phase: "midline",
        subject: "math",
        scores: { math_1: 15 },
      },
    ];

    expect(
      findFLNRecord(records, STUDENTS[0], "bangla", "baseline")?.scores.bn_1,
    ).toBe(8);
    expect(
      findFLNRecord(records, STUDENTS[1], "math", "midline")?.scores.math_1,
    ).toBe(15);
    expect(
      findFLNRecord(records, STUDENTS[2], "english", "endline"),
    ).toBeUndefined();
    expect(
      findFLNRecord(undefined, STUDENTS[0], "bangla", "baseline"),
    ).toBeUndefined();
  });

  it("computes student phase subject average across entered skills", () => {
    const records: FLNPhaseRecord[] = [
      {
        id: "1_1_baseline_bangla",
        studentId: "1_1",
        classId: 1,
        roll: 1,
        phase: "baseline",
        subject: "bangla",
        scores: {
          bn_1: 15, // 15/30 = 50%
          bn_2: 10, // 10/10 = 100%
          bn_3: null,
        },
      },
    ];

    const res = computeStudentPhaseSubjectAvg(
      records,
      STUDENTS[0],
      "bangla",
      "baseline",
    );
    expect(res.enteredCount).toBe(2);
    expect(res.totalSkills).toBe(10);
    expect(res.avgPct).toBeCloseTo(75, 5);

    const empty = computeStudentPhaseSubjectAvg(
      records,
      STUDENTS[1],
      "bangla",
      "baseline",
    );
    expect(empty.avgPct).toBeNull();
    expect(empty.enteredCount).toBe(0);
  });

  it("computes live skill-gap matrix strictly from evaluated FLN records", () => {
    const records: FLNPhaseRecord[] = [
      {
        id: "1_1_baseline_bangla",
        studentId: "1_1",
        classId: 1,
        roll: 1,
        phase: "baseline",
        subject: "bangla",
        scores: {
          bn_1: 6, // 20% of 30 -> atRisk under 40
          bn_2: 9, // 90% -> safe
        },
      },
      {
        id: "1_2_baseline_bangla",
        studentId: "1_2",
        classId: 1,
        roll: 2,
        phase: "baseline",
        subject: "bangla",
        scores: {
          bn_1: 24, // 80% of 30 -> safe
          bn_2: 1, // 10% -> atRisk under 40
        },
      },
    ];

    const matrix = computeSkillGapMatrix(
      STUDENTS,
      records,
      "bangla",
      "baseline",
      40,
      CLASSES,
    );

    expect(matrix.skills).toHaveLength(10);
    const row1 = matrix.rows.find((r) => r.classId === 1)!;
    expect(row1.evaluatedStudents).toBe(2);
    expect(row1.tasks.bn_1).toEqual({
      atRiskCount: 1,
      evaluatedCount: 2,
      atRiskPct: 50,
      avgScorePct: 50,
    });
    expect(row1.tasks.bn_2).toEqual({
      atRiskCount: 1,
      evaluatedCount: 2,
      atRiskPct: 50,
      avgScorePct: 50,
    });
    expect(row1.tasks.bn_3.evaluatedCount).toBe(0);
    expect(row1.tasks.bn_3.atRiskPct).toBeNull();

    // Class 2 has no FLN entries yet -> null (no fabricated roll%3 data)
    const row2 = matrix.rows.find((r) => r.classId === 2)!;
    expect(row2.evaluatedStudents).toBe(0);
    expect(row2.avgRiskPct).toBeNull();

    expect(matrix.schoolTasks.bn_1.atRiskPct).toBe(50);
    expect(matrix.vulnerableSkills.length).toBeGreaterThan(0);
    expect(matrix.totalEvaluatedEntries).toBe(4);
  });

  it("filters skill-gap matrix to selectedSkillKeys when specified", () => {
    const matrix = computeSkillGapMatrix(
      STUDENTS,
      [],
      "math",
      "midline",
      40,
      CLASSES,
      ["math_1", "math_4"],
    );
    expect(matrix.skills.map((s) => s.key)).toEqual(["math_1", "math_4"]);
    expect(matrix.overallRiskPct).toBeNull();
  });
});

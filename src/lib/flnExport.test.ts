import { describe, expect, it } from "vitest";
import { buildFlnSheetData } from "./flnExport";
import { getFLSkills } from "./flnSkills";
import type { ClassConfig, FLNPhaseRecord, Student } from "../types";

const CLASS_2: ClassConfig = { id: 2, name: "দ্বিতীয়", subjects: [] };

const STUDENTS: Student[] = [
  { id: "2_1", classId: 2, roll: 1, name: "আরিফ", marks: {} },
  { id: "2_2", classId: 2, roll: 2, name: "=CMD()", marks: {} },
];

describe("flnExport", () => {
  it("builds FLN 10-skill competency sheet with mastery summary, weak skills, and formula sanitization", () => {
    const banglaSkills = getFLSkills("bangla");
    const fullScores: Record<string, number> = {};
    const weakScores: Record<string, number> = {};
    for (const sk of banglaSkills) {
      fullScores[sk.key] = sk.maxScore; // 100%
      weakScores[sk.key] = Math.floor(sk.maxScore * 0.4); // 40% (<60%)
    }

    const records: FLNPhaseRecord[] = [
      {
        id: "2_1_baseline_bangla",
        studentId: "2_1",
        classId: 2,
        roll: 1,
        phase: "baseline",
        subject: "bangla",
        scores: fullScores,
      },
      {
        id: "2_2_baseline_bangla",
        studentId: "2_2",
        classId: 2,
        roll: 2,
        phase: "baseline",
        subject: "bangla",
        scores: weakScores,
      },
    ];

    const data = buildFlnSheetData({
      schoolName: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
      classConfig: CLASS_2,
      students: STUDENTS,
      flnRecords: records,
      subject: "bangla",
      phase: "baseline",
    });

    expect(data.fileName).toBe("fln-class-2-bangla-baseline.xlsx");
    expect(data.rows).toHaveLength(2);

    const r0 = data.rows[0]!;
    const r1 = data.rows[1]!;

    expect(r0[1]).toBe("আরিফ");
    expect(r0[r0.length - 3]).toBe(100);
    expect(r0[r0.length - 2]).toBe("উত্তম (A)");
    expect(r0[r0.length - 1]).toBe("নেই");

    expect(r1[1]).toBe("'=CMD()");
    expect(r1[r1.length - 2]).toBe("সহায়তা প্রয়োজন (C/D)");
    expect(String(r1[r1.length - 1]).length).toBeGreaterThan(3);

    const supportRow = data.summaryRows.find(
      (r) => r[0] === "সহায়তা প্রয়োজন (<৬০%)",
    );
    expect(supportRow?.[1]).toBe(1);
  });
});

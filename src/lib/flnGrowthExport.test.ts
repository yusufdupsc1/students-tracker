import { describe, expect, it } from "vitest";
import { buildFlnGrowthSheetData } from "./flnGrowthExport";
import { getFLSkills } from "./flnSkills";
import type { ClassConfig, FLNPhaseRecord, Student } from "../types";

const CLASS_CFG: ClassConfig = { id: 2, name: "দ্বিতীয়", subjects: [] };

const STUDENTS: Student[] = [
  { id: "2_1", classId: 2, roll: 1, name: "মেঘনা", marks: {} },
  { id: "2_2", classId: 2, roll: 2, name: "=HYPERLINK()", marks: {} },
];

function makeAllScores(
  subject: "bangla",
  ratio: number,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const sk of getFLSkills(subject)) {
    out[sk.key] = Math.round(sk.maxScore * ratio);
  }
  return out;
}

describe("buildFlnGrowthSheetData", () => {
  it("computes baseline-to-endline delta, flags improvements/declines, and sanitizes formulas", () => {
    const records: FLNPhaseRecord[] = [
      {
        id: "r1",
        studentId: "2_1",
        classId: 2,
        roll: 1,
        subject: "bangla",
        phase: "baseline",
        scores: makeAllScores("bangla", 0.5),
      },
      {
        id: "r2",
        studentId: "2_1",
        classId: 2,
        roll: 1,
        subject: "bangla",
        phase: "endline",
        scores: makeAllScores("bangla", 0.8),
      },
      {
        id: "r3",
        studentId: "2_2",
        classId: 2,
        roll: 2,
        subject: "bangla",
        phase: "baseline",
        scores: makeAllScores("bangla", 0.6),
      },
      {
        id: "r4",
        studentId: "2_2",
        classId: 2,
        roll: 2,
        subject: "bangla",
        phase: "midline",
        scores: makeAllScores("bangla", 0.5),
      },
    ];

    const data = buildFlnGrowthSheetData({
      schoolName: "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়",
      classConfig: CLASS_CFG,
      students: STUDENTS,
      flnRecords: records,
      subject: "bangla",
    });

    expect(data.fileName).toBe("fln-growth-class-2-bangla.xlsx");
    expect(data.rows).toHaveLength(2);

    // Student 1 improved from ~50% to ~80%
    expect(data.rows[0]?.[1]).toBe("মেঘনা");
    expect(String(data.rows[0]?.[5])).toMatch(/^\+/);
    expect(data.rows[0]?.[6]).toBe("উন্নতি হয়েছে");

    // Student 2 declined from baseline to midline & name sanitized
    expect(String(data.rows[1]?.[1])).toMatch(/^'=HYPERLINK/);
    expect(Number(data.rows[1]?.[5])).toBeLessThan(0);
    expect(data.rows[1]?.[6]).toBe("অবনতি (মনোযোগ দিন)");

    const summaryMap = new Map(data.summaryRows.map((r) => [r[0], r[1]]));
    expect(summaryMap.get("উন্নতি করেছে (Δ > ০%)")).toBe(1);
    expect(summaryMap.get("অপরিবর্তিত / অবনতি (Δ ≤ ০%)")).toBe(1);
  });
});

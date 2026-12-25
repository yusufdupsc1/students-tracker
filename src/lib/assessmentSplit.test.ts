import { describe, expect, it } from "vitest";
import type { Student } from "../types";
import {
  calculateSubjectAnnualSplit,
  computeSplitTotal,
  getClassAssessmentPolicy,
  getNctb2026Grade,
  getSubjectMarkSplit,
} from "./assessmentSplit";

describe("assessmentSplit (Bangladesh NCTB/DPE Class 1-5 guidelines)", () => {
  it("applies 50% Formative / 50% Summative for Classes 1 and 2", () => {
    expect(getClassAssessmentPolicy(1)).toMatchObject({
      formativePct: 50,
      summativePct: 50,
    });
    expect(getClassAssessmentPolicy(2)).toMatchObject({
      formativePct: 50,
      summativePct: 50,
    });
    expect(getSubjectMarkSplit(50, 1)).toEqual({
      formativeFull: 25,
      summativeFull: 25,
      totalFull: 50,
      formativePct: 50,
      summativePct: 50,
      formativeOnly: false,
    });
  });

  it("applies 30% Formative / 70% Summative for Classes 3, 4, and 5", () => {
    for (const cls of [3, 4, 5]) {
      expect(getClassAssessmentPolicy(cls)).toMatchObject({
        formativePct: 30,
        summativePct: 70,
      });
      expect(getSubjectMarkSplit(100, cls)).toEqual({
        formativeFull: 30,
        summativeFull: 70,
        totalFull: 100,
        formativePct: 30,
        summativePct: 70,
        formativeOnly: false,
      });
      expect(getSubjectMarkSplit(50, cls)).toEqual({
        formativeFull: 15,
        summativeFull: 35,
        totalFull: 50,
        formativePct: 30,
        summativePct: 70,
        formativeOnly: false,
      });
    }
  });

  it("computes combined totals cleanly and handles blanks", () => {
    expect(computeSplitTotal(null, null)).toBeNull();
    expect(computeSplitTotal(22, 23)).toBe(45);
    expect(computeSplitTotal(20, null)).toBe(20);
    expect(computeSplitTotal(null, 0)).toBe(0);
  });

  it("computes weighted annual formative and summative averages across terms", () => {
    const student: Student = {
      id: "3_1",
      classId: 3,
      roll: 1,
      name: "মেঘনা",
      marks: { বাংলা: 90 },
      termMarks: {
        term1: { বাংলা: 90 },
        term2: { বাংলা: 80 },
        split: {
          term1: { বাংলা: { formative: 28, summative: 62 } },
          term2: { বাংলা: { formative: 24, summative: 56 } },
        },
      },
    };
    const annual = calculateSubjectAnnualSplit(student, "বাংলা", {
      term1: 50,
      term2: 50,
      term3: 0,
    });
    expect(annual.formative).toBe(26);
    expect(annual.summative).toBe(59);
  });

  it("applies 100% Formative for NCTB 2026 Teacher-Guide-only subjects and grades A/B/C/D", () => {
    expect(getSubjectMarkSplit(50, 3, "শিল্পকলা")).toEqual({
      formativeFull: 50,
      summativeFull: 0,
      totalFull: 50,
      formativePct: 100,
      summativePct: 0,
      formativeOnly: true,
    });
    expect(getNctb2026Grade(85).grade).toBe("A");
    expect(getNctb2026Grade(68).grade).toBe("B");
    expect(getNctb2026Grade(45).grade).toBe("C");
    expect(getNctb2026Grade(35).grade).toBe("D");
  });
});

import { describe, it, expect } from "vitest";
import {
  getActiveSubjects,
  getStudentTermMarks,
  calculateTotal,
  calculateAverage,
  lookupGpaAndGrade,
  passThreshold,
  calculateResult,
  calculateMeritRank,
  calculateAnnualSummary,
  calculateSubjectAnnualMark,
  calculateAnnualMeritRank,
  generateAutoRemarks,
  generateWhatsAppMessage,
} from "./calculations";
import type { Student, ClassConfig, GradingScaleRow } from "../types";

const SCALE: GradingScaleRow[] = [
  { schoolId: "test", minPercent: 0, gpa: 0, grade: "F", remark: "উন্নতির জন্য" },
  {
    schoolId: "test",
    minPercent: 33,
    gpa: 1,
    grade: "D",
    remark: "আরও অনুশীলন",
  },
  { schoolId: "test", minPercent: 40, gpa: 2, grade: "C", remark: "সন্তোষজনক" },
  { schoolId: "test", minPercent: 50, gpa: 3, grade: "B", remark: "ভালো" },
  { schoolId: "test", minPercent: 80, gpa: 5, grade: "A+", remark: "অসাধারণ" },
];

function subject(id: string, name: string, fullMarks: number) {
  return { id, name, fullMarks };
}

function classConfig(
  subjects: { name: string; fullMarks: number }[],
): ClassConfig {
  return {
    schoolId: "test",
    id: 1,
    name: "প্রথম",
    subjects: subjects.map((s) => subject(s.name, s.name, s.fullMarks)),
  };
}

function student(roll: number, marks: Record<string, number | null>): Student {
  return {
    schoolId: "test",
    id: `1_${roll}`,
    classId: 1,
    roll,
    name: `S${roll}`,
    marks,
  };
}

describe("getActiveSubjects", () => {
  it("excludes slots whose fullMarks is 0", () => {
    const cc = classConfig([
      { name: "বাংলা", fullMarks: 50 },
      { name: "English", fullMarks: 0 },
      { name: "গণিত", fullMarks: 50 },
    ]);
    expect(getActiveSubjects(cc).map((s) => s.name)).toEqual(["বাংলা", "গণিত"]);
  });
});

describe("calculateTotal", () => {
  const cc = classConfig([
    { name: "বাংলা", fullMarks: 50 },
    { name: "English", fullMarks: 50 },
    { name: "গণিত", fullMarks: 50 },
  ]);
  it("sums only entered marks, skipping blank (null is NOT 0)", () => {
    const s = student(1, { বাংলা: 50, English: null, গণিত: 40 });
    expect(calculateTotal(s, cc)).toBe(90);
  });
  it("counts an explicit 0 as a real mark", () => {
    const s = student(2, { বাংলা: 0, English: 10, গণিত: 20 });
    expect(calculateTotal(s, cc)).toBe(30);
  });
});

describe("calculateAverage", () => {
  const cc = classConfig([
    { name: "বাংলা", fullMarks: 50 },
    { name: "English", fullMarks: 50 },
    { name: "গণিত", fullMarks: 50 },
  ]);
  it("uses the FULL denominator even when some marks are blank (trap #1)", () => {
    // 50 obtained of 150 full = 33.33%, NOT 50/50 = 100%.
    const s = student(1, { বাংলা: 50, English: null, গণিত: null });
    expect(calculateAverage(s, cc)).toBeCloseTo(33.3333, 3);
  });
  it("computes a plain average when all marks present", () => {
    const s = student(2, { বাংলা: 40, English: 35, গণিত: 45 });
    expect(calculateAverage(s, cc)).toBeCloseTo((120 / 150) * 100, 3);
  });
});

describe("lookupGpaAndGrade", () => {
  it("maps ascending boundaries (VLOOKUP TRUE)", () => {
    expect(lookupGpaAndGrade(0, SCALE).grade).toBe("F");
    expect(lookupGpaAndGrade(33, SCALE).grade).toBe("D");
    expect(lookupGpaAndGrade(80, SCALE).grade).toBe("A+");
    expect(lookupGpaAndGrade(95, SCALE).grade).toBe("A+");
    expect(lookupGpaAndGrade(79.9, SCALE).grade).toBe("B");
  });
});

describe("passThreshold", () => {
  it("derives the lowest non-F boundary from the scale", () => {
    expect(passThreshold(SCALE)).toBe(33);
  });
  it("falls back to 33 only when the scale has no non-F row", () => {
    expect(
      passThreshold([
        { schoolId: "test", minPercent: 0, gpa: 0, grade: "F", remark: "" },
      ]),
    ).toBe(33);
  });
});

describe("calculateResult", () => {
  const cc = classConfig([
    { name: "বাংলা", fullMarks: 50 },
    { name: "English", fullMarks: 50 },
    { name: "গণিত", fullMarks: 50 },
  ]);
  it("returns Incomplete when any active subject is blank (never Fail)", () => {
    const s = student(1, { বাংলা: 50, English: 50, গণিত: null });
    expect(calculateResult(s, cc, SCALE)).toBe("Incomplete");
  });
  it("returns Pass when every subject is at/above threshold", () => {
    const s = student(2, { বাংলা: 40, English: 35, গণিত: 45 });
    expect(calculateResult(s, cc, SCALE)).toBe("Pass");
  });
  it("returns Fail when a subject is below threshold", () => {
    const s = student(3, { বাংলা: 10, English: 45, গণিত: 45 });
    expect(calculateResult(s, cc, SCALE)).toBe("Fail");
  });
});

describe("calculateMeritRank", () => {
  const cc = classConfig([
    { name: "বাংলা", fullMarks: 50 },
    { name: "English", fullMarks: 50 },
    { name: "গণিত", fullMarks: 50 },
  ]);
  describe("lookupGpaAndGrade (defensive)", () => {
    it("returns a safe fallback (no crash) for an empty grading scale", () => {
      const r = lookupGpaAndGrade(50, []);
      expect(r.gpa).toBe(0);
      expect(r.grade).toBe("\u2014");
      expect(r.remark).toBe("");
    });
  });

  it("ranks by total descending with competition ties", () => {
    const list = [
      student(1, { বাংলা: 50, English: 50, গণিত: 50 }), // 150
      student(2, { বাংলা: 40, English: 40, গণিত: 40 }), // 120
      student(3, { বাংলা: 0, English: 0, গণিত: 0 }), // 0
      student(4, { বাংলা: 40, English: 40, গণিত: 40 }), // 120 (tie with roll 2)
    ];
    const ranks = calculateMeritRank(list, cc);
    expect(ranks["1_1"]).toBe(1);
    expect(ranks["1_2"]).toBe(2);
    expect(ranks["1_4"]).toBe(2); // tie shares rank 2
    expect(ranks["1_3"]).toBe(4);
  });

  it("omits students with no entered marks instead of tying everyone at rank 1", () => {
    const list = [
      student(1, {}),
      student(2, { বাংলা: null, English: null, গণিত: null }),
    ];
    const ranks = calculateMeritRank(list, cc);
    expect(ranks["1_1"]).toBeUndefined();
    expect(ranks["1_2"]).toBeUndefined();
  });
});

describe("calculateAnnualSummary", () => {
  const cc = classConfig([
    { name: "বাংলা", fullMarks: 50 },
    { name: "English", fullMarks: 50 },
    { name: "গণিত", fullMarks: 50 },
  ]);

  it("computes weighted average across terms with Policy A fail check", () => {
    const s: Student = {
      schoolId: "test",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "Test Student",
      marks: { বাংলা: 40, English: 40, গণিত: 40 }, // term1: 80%
      termMarks: {
        term1: { বাংলা: 40, English: 40, গণিত: 40 }, // 80%
        term2: { বাংলা: 50, English: 50, গণিত: 50 }, // 100%
        term3: { বাংলা: null, English: null, গণিত: null }, // Incomplete
      },
    };

    const summary = calculateAnnualSummary(s, cc, SCALE, {
      term1: 50,
      term2: 50,
      term3: 0,
    });
    // Weighted avg = (80 * 50 + 100 * 50) / 100 = 90%
    expect(summary.weightedAvgPct).toBeCloseTo(90, 1);
    expect(summary.grade).toBe("A+");
    expect(summary.gpa).toBe(5);
    expect(summary.result).toBe("Pass");
  });

  it("enforces Policy A: fails annual if any active subject in a term failed", () => {
    const s: Student = {
      schoolId: "test",
      id: "1_2",
      classId: 1,
      roll: 2,
      name: "Failing Student",
      marks: { বাংলা: 10, English: 40, গণিত: 40 }, // term1 বাংলা < 33% = Fail
      termMarks: {
        term1: { বাংলা: 10, English: 40, গণিত: 40 },
        term2: { বাংলা: 50, English: 50, গণিত: 50 },
      },
    };

    const summary = calculateAnnualSummary(s, cc, SCALE);
    expect(summary.result).toBe("Fail");
    expect(summary.grade).toBe("F");
    expect(summary.gpa).toBe(0);
  });
});

describe("calculateAnnualMeritRank", () => {
  const cc = classConfig([
    { name: "বাংলা", fullMarks: 50 },
    { name: "গণিত", fullMarks: 50 },
  ]);

  it("ranks students correctly by annual weighted average", () => {
    const s1: Student = {
      schoolId: "test",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "First",
      marks: {},
      termMarks: {
        term1: { বাংলা: 45, গণিত: 45 }, // 90%
      },
    };
    const s2: Student = {
      schoolId: "test",
      id: "1_2",
      classId: 1,
      roll: 2,
      name: "Second",
      marks: {},
      termMarks: {
        term1: { বাংলা: 35, গণিত: 35 }, // 70%
      },
    };

    const ranks = calculateAnnualMeritRank([s1, s2], cc, SCALE);
    expect(ranks["1_1"]).toBe(1);
    expect(ranks["1_2"]).toBe(2);
  });

  it("ranks passing students strictly above failing students even with lower average", () => {
    const passing: Student = {
      schoolId: "test",
      id: "1_pass",
      classId: 1,
      roll: 1,
      name: "Passing",
      marks: {},
      termMarks: { term1: { বাংলা: 35, গণিত: 35 } }, // 70% Pass
    };
    const failing: Student = {
      schoolId: "test",
      id: "1_fail",
      classId: 1,
      roll: 2,
      name: "Failing",
      marks: {},
      termMarks: { term1: { বাংলা: 50, গণিত: 10 } }, // 60% avg, failed গণিত (<33%)
    };
    const failingHighAvg: Student = {
      schoolId: "test",
      id: "1_fail_hi",
      classId: 1,
      roll: 3,
      name: "Failing High Avg",
      marks: {},
      termMarks: { term1: { বাংলা: 50, গণিত: 16 } }, // 66% avg, failed গণিত (32%)
    };
    const ranks = calculateAnnualMeritRank(
      [failing, failingHighAvg, passing],
      cc,
      SCALE,
    );
    expect(ranks["1_pass"]).toBe(1);
    expect(ranks["1_fail_hi"]).toBe(2);
    expect(ranks["1_fail"]).toBe(3);
  });

  it("omits unassessed students (0 completed terms) instead of tying them at rank 1", () => {
    const unassessedA: Student = {
      schoolId: "test",
      id: "1_empty_a",
      classId: 1,
      roll: 1,
      name: "Empty A",
      marks: {},
      termMarks: {},
    };
    const unassessedB: Student = {
      schoolId: "test",
      id: "1_empty_b",
      classId: 1,
      roll: 2,
      name: "Empty B",
      marks: {},
      termMarks: {},
    };
    const ranks = calculateAnnualMeritRank(
      [unassessedA, unassessedB],
      cc,
      SCALE,
    );
    expect(ranks["1_empty_a"]).toBeUndefined();
    expect(ranks["1_empty_b"]).toBeUndefined();
  });
});

describe("generateAutoRemarks", () => {
  it("generates appropriate remarks based on result, grade, and weakest subject", () => {
    const passRemark = generateAutoRemarks({
      grade: "A+",
      gpa: 5,
      weakestSubject: "বাংলা",
    });
    expect(passRemark).toContain("মেধা");

    const failRemark = generateAutoRemarks({
      grade: "F",
      gpa: 0,
      weakestSubject: "গণিত",
    });
    expect(failRemark).toContain("গণিত");
  });
});

describe("generateWhatsAppMessage", () => {
  it("formats Bangla SMS message accurately", () => {
    const s: Student = {
      schoolId: "test",
      id: "1_1",
      classId: 1,
      roll: 5,
      name: "আরিফুল ইসলাম",
      marks: {},
    };
    const msg = generateWhatsAppMessage({
      student: s,
      termTitle: "১ম প্রান্তিক",
      total: 285,
      avgPct: 95.0,
      gpa: 5.0,
      grade: "A+",
      merit: 1,
    });

    expect(msg).toContain("আরিফুল ইসলাম");
    expect(msg).toContain("১ম প্রান্তিক");
    expect(msg).toContain("জিপিএ (GPA): ৫.০০");
    expect(msg).toContain("১তম");
  });
});

describe("getStudentTermMarks", () => {
  const base: Student = {
    schoolId: "test",
    id: "1_1",
    classId: 1,
    roll: 1,
    name: "S",
    marks: { বাংলা: 10, English: 20 },
  };

  it("term2/term3 take precedence over legacy marks", () => {
    const s: Student = {
      ...base,
      termMarks: { term2: { বাংলা: 40, English: 40 } },
    };
    expect(getStudentTermMarks(s, "term2")).toEqual({ বাংলা: 40, English: 40 });
    expect(getStudentTermMarks(s, "term3")).toEqual({});
  });

  it("falls back to legacy marks for term1 when no termMarks", () => {
    expect(getStudentTermMarks(base)).toEqual({ বাংলা: 10, English: 20 });
    expect(getStudentTermMarks(base, "term1")).toEqual({
      বাংলা: 10,
      English: 20,
    });
  });

  it("returns empty object when nothing defined", () => {
    expect(
      getStudentTermMarks({ ...base, marks: {}, termMarks: {} }, "term2"),
    ).toEqual({});
  });
});

describe("calculateAnnualSummary edge cases", () => {
  const cc = classConfig([
    { name: "বাংলা", fullMarks: 50 },
    { name: "English", fullMarks: 50 },
  ]);

  it("all terms incomplete => Incomplete, termsCompleted 0", () => {
    const s: Student = {
      schoolId: "test",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "S",
      marks: {},
      termMarks: {
        term1: { বাংলা: null, English: null },
        term2: { বাংলা: null, English: null },
        term3: { বাংলা: null, English: null },
      },
    };
    const summary = calculateAnnualSummary(s, cc, SCALE);
    expect(summary.result).toBe("Incomplete");
    expect(summary.termsCompleted).toBe(0);
    expect(summary.weightedAvgPct).toBe(0);
  });

  it("mixed complete/incomplete terms => weighted avg over completed terms only", () => {
    const s: Student = {
      schoolId: "test",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "S",
      marks: {},
      termMarks: {
        term1: { বাংলা: 40, English: 40 }, // 80%
        term2: { বাংলা: null, English: null },
        term3: { বাংলা: 50, English: 50 }, // 100%
      },
    };
    const summary = calculateAnnualSummary(s, cc, SCALE);
    expect(summary.termsCompleted).toBe(2);
    expect(summary.weightedAvgPct).toBeCloseTo((80 * 34 + 100 * 33) / 67, 1);
    expect(summary.result).toBe("Pass");
  });
});

describe("calculateAnnualMeritRank attendance tie-break", () => {
  const cc = classConfig([
    { name: "বাংলা", fullMarks: 50 },
    { name: "English", fullMarks: 50 },
  ]);
  const make = (roll: number, pct: number, attendance: number): Student => ({
    schoolId: "test",
    id: `1_${roll}`,
    classId: 1,
    roll,
    name: `S${roll}`,
    marks: {},
    termMarks: { term1: { বাংলা: pct / 2, English: pct / 2 } },
    attendance,
  });

  it("ranks by weighted avg, ties broken by attendance descending", () => {
    const s1 = make(1, 80, 90);
    const s2 = make(2, 80, 100); // same avg, higher attendance -> sort first
    const ranks = calculateAnnualMeritRank([s1, s2], cc, SCALE);
    // Competition ranking: same weightedAvgPct => same rank; attendance only affects sort order
    expect(ranks["1_2"]).toBe(1);
    expect(ranks["1_1"]).toBe(1);
  });
});

describe("generateAutoRemarks branches", () => {
  it("covers A+ / A / B / C-D / F branches", () => {
    expect(generateAutoRemarks({ grade: "A+", gpa: 5 })).toContain("মেধা");
    expect(
      generateAutoRemarks({ grade: "A", gpa: 4.5, weakestSubject: "বাংলা" }),
    ).toContain("বাংলা");
    expect(generateAutoRemarks({ grade: "B", gpa: 3.5 })).toContain("ভালো");
    expect(
      generateAutoRemarks({ grade: "C", gpa: 2, weakestSubject: "গণিত" }),
    ).toContain("গণিত");
    expect(generateAutoRemarks({ grade: "D", gpa: 1 })).toContain("পাস");
    expect(
      generateAutoRemarks({ grade: "F", gpa: 0, weakestSubject: "English" }),
    ).toContain("English");
  });
});

describe("calculations regression guards (0 active subjects, annual fail remark, subject annual marks, WhatsApp attendance)", () => {
  it("returns Incomplete when class has zero active subjects instead of Pass", () => {
    const emptyClass = classConfig([
      { name: "বাংলা", fullMarks: 0 },
      { name: "গণিত", fullMarks: 0 },
    ]);
    const student: Student = {
      schoolId: "test",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "মেঘনা",
      marks: {},
    };
    expect(calculateResult(student, emptyClass, SCALE)).toBe("Incomplete");
  });

  it("updates remark to fail remark when annual result fails despite high weighted average", () => {
    const cc = classConfig([
      { name: "বাংলা", fullMarks: 50 },
      { name: "English", fullMarks: 50 },
    ]);
    const student: Student = {
      schoolId: "test",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "রহিম",
      marks: {},
      termMarks: {
        // Term 1 high (96%) but Term 2 failed in English (10%) -> weighted avg ~80%+ (would map to A+)
        term1: { বাংলা: 50, English: 50 },
        term2: { বাংলা: 50, English: 5 },
        term3: { বাংলা: 50, English: 50 },
      },
    };
    const summary = calculateAnnualSummary(student, cc, SCALE);
    expect(summary.result).toBe("Fail");
    expect(summary.grade).toBe("F");
    expect(summary.gpa).toBe(0);
    expect(summary.remark).toBe("উন্নতির জন্য");
  });

  it("computes per-subject weighted annual marks and uses explicit attendancePct in WhatsApp messages", () => {
    const student: Student = {
      schoolId: "test",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "তানভীর",
      marks: {},
      attendance: 95,
      termMarks: {
        term1: { বাংলা: 40 },
        term2: { বাংলা: 50 },
      },
    };
    // (40*34 + 50*33) / 67 = 44.925 -> 44.9
    expect(calculateSubjectAnnualMark(student, "বাংলা")).toBeCloseTo(44.9, 1);
    expect(calculateSubjectAnnualMark(student, "গণিত")).toBeNull();

    const msgWithLive = generateWhatsAppMessage({
      student,
      termTitle: "বার্ষিক সমন্বিত ফলাফল",
      total: 90,
      avgPct: 90,
      gpa: 5,
      grade: "A+",
      attendancePct: 82,
    });
    expect(msgWithLive).toContain("উপস্থিতি: ৮২%");

    const msgWithNull = generateWhatsAppMessage({
      student,
      termTitle: "বার্ষিক সমন্বিত ফলাফল",
      total: 90,
      avgPct: 90,
      gpa: 5,
      grade: "A+",
      attendancePct: null,
    });
    expect(msgWithNull).not.toContain("উপস্থিতি:");
  });

  it("passes special-needs students at 33% even when grading scale pass threshold is 40%", () => {
    const scale40 = [
      { minPercent: 80, gpa: 5, grade: "A+", remark: "অতি উত্তম" },
      { minPercent: 40, gpa: 2, grade: "C", remark: "সন্তোষজনক" },
      { minPercent: 0, gpa: 0, grade: "F", remark: "সহায়তা প্রয়োজন" },
    ];
    const cc = {
      id: 3,
      name: "তৃতীয়",
      subjects: [
        { id: "bn", name: "বাংলা", fullMarks: 100 },
        { id: "en", name: "English", fullMarks: 100 },
      ],
    };
    const base = {
      id: "3_99",
      classId: 3,
      roll: 99,
      name: "পরীক্ষা",
      marks: { বাংলা: 35, English: 35 },
      termMarks: { term1: { বাংলা: 35, English: 35 } },
    };
    expect(calculateResult(base, cc, scale40, "term1")).toBe("Fail");
    expect(
      calculateResult({ ...base, specialNeeds: true }, cc, scale40, "term1"),
    ).toBe("Pass");
  });
});

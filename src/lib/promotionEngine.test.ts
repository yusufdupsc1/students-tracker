import { beforeEach, describe, expect, it } from "vitest";
import {
  buildRolloverPlan,
  DEFAULT_PROMOTION_POLICY,
  detectNewYearRollover,
  evaluateStudentPromotion,
  loadPromotionPolicy,
  savePromotionPolicy,
} from "./promotionEngine";
import type {
  AttendanceRecord,
  ClassConfig,
  GradingScaleRow,
  Student,
} from "../types";

const SCALE: GradingScaleRow[] = [
  { minPercent: 80, gpa: 5.0, grade: "A+", remark: "অতি উত্তম" },
  { minPercent: 60, gpa: 4.0, grade: "A", remark: "উত্তম" },
  { minPercent: 40, gpa: 3.0, grade: "B", remark: "সন্তোষজনক" },
  { minPercent: 0, gpa: 0.0, grade: "F", remark: "সহায়তা প্রয়োজন" },
];

const CLASSES: ClassConfig[] = [1, 2, 3, 4, 5].map((id) => ({
  id,
  name: `শ্রেণি ${id}`,
  subjects: [
    { id: "bn", name: "বাংলা", fullMarks: 100 },
    { id: "en", name: "ইংরেজি", fullMarks: 100 },
    { id: "mt", name: "গণিত", fullMarks: 100 },
  ],
}));

function makeStudent(
  id: string,
  classId: number,
  roll: number,
  marks: Record<string, number>,
): Student {
  return {
    id,
    classId,
    roll,
    name: `শিক্ষার্থী ${id}`,
    guardian: "অভিভাবক",
    marks,
    termMarks: {
      term1: marks,
      term2: marks,
      term3: marks,
    },
  };
}

describe("NCTB 2026 Promotion Engine", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("loads default policy and persists valid custom policies safely", () => {
    expect(loadPromotionPolicy()).toEqual(DEFAULT_PROMOTION_POLICY);

    savePromotionPolicy({
      autoPromoteOnNewYear: false,
      passThresholdPct: 33,
      specialNeedsThresholdPct: 30,
      requireAttendance85: true,
      rollMode: "preserve",
      lastAutoRunYear: "2027",
    });
    expect(loadPromotionPolicy()).toEqual({
      autoPromoteOnNewYear: false,
      passThresholdPct: 33,
      specialNeedsThresholdPct: 30,
      requireAttendance85: true,
      rollMode: "preserve",
      lastAutoRunYear: "2027",
    });

    // Handles corrupted JSON and out-of-range thresholds safely
    localStorage.setItem("bejkhonda-promotion-policy-v1", "{bad-json");
    expect(loadPromotionPolicy()).toEqual(DEFAULT_PROMOTION_POLICY);

    localStorage.setItem(
      "bejkhonda-promotion-policy-v1",
      JSON.stringify({
        passThresholdPct: 99,
        specialNeedsThresholdPct: 5,
        rollMode: "invalid",
      }),
    );
    expect(loadPromotionPolicy().passThresholdPct).toBe(
      DEFAULT_PROMOTION_POLICY.passThresholdPct,
    );
    expect(loadPromotionPolicy().rollMode).toBe("merit");
  });

  it("promotes passing Class 1-4 students (>= 40%) and graduates Class 5 students", () => {
    const s1 = makeStudent("1_1", 1, 1, { বাংলা: 85, ইংরেজি: 80, গণিত: 90 });
    const s5 = makeStudent("5_1", 5, 1, { বাংলা: 75, ইংরেজি: 70, গণিত: 65 });
    const sFail = makeStudent("2_1", 2, 1, { বাংলা: 30, ইংরেজি: 35, গণিত: 25 });

    const ev1 = evaluateStudentPromotion(s1, CLASSES[0], SCALE, []);
    expect(ev1.eligible).toBe(true);
    expect(ev1.nctbGrade).toBe("A");
    expect(ev1.recommendedAction).toBe("promote");
    expect(ev1.targetClassId).toBe(2);

    const ev5 = evaluateStudentPromotion(s5, CLASSES[4], SCALE, []);
    expect(ev5.eligible).toBe(true);
    expect(ev5.nctbGrade).toBe("B");
    expect(ev5.recommendedAction).toBe("graduate");
    expect(ev5.targetClassId).toBeNull();

    const evFail = evaluateStudentPromotion(sFail, CLASSES[1], SCALE, []);
    expect(evFail.eligible).toBe(false);
    expect(evFail.nctbGrade).toBe("D");
    expect(evFail.recommendedAction).toBe("retain");
    expect(evFail.failedSubjects.length).toBe(3);
  });

  it("falls back to active marks, handles blank marks, and enforces 85% attendance when enabled", () => {
    const activeOnlyStudent: Student = {
      id: "1_10",
      classId: 1,
      roll: 10,
      name: "সক্রিয় নম্বর",
      marks: { বাংলা: 60, ইংরেজি: 35, গণিত: 70 },
      attendance: 90,
    };
    const evActive = evaluateStudentPromotion(
      activeOnlyStudent,
      CLASSES[0],
      SCALE,
      [],
    );
    expect(evActive.eligible).toBe(false);
    expect(evActive.failedSubjects).toEqual(["ইংরেজি"]);
    expect(evActive.attendancePct).toBe(90);

    const blankStudent: Student = {
      id: "1_11",
      classId: 1,
      roll: 11,
      name: "নম্বর নেই",
      marks: {},
    };
    const evBlank = evaluateStudentPromotion(
      blankStudent,
      CLASSES[0],
      SCALE,
      [],
    );
    expect(evBlank.eligible).toBe(false);
    expect(evBlank.annualPct).toBeNull();
    expect(evBlank.reasonsBn[0]).toContain("অসম্পূর্ণ");

    const passingStudent = makeStudent("3_1", 3, 1, {
      বাংলা: 80,
      ইংরেজি: 80,
      গণিত: 80,
    });
    const lowAttendanceRecords: AttendanceRecord[] = [
      {
        id: "a1",
        studentId: "3_1",
        classId: 3,
        date: "2026-01-01",
        status: "present",
        updatedAt: "2026-01-01T00:00:00Z",
      },
      {
        id: "a2",
        studentId: "3_1",
        classId: 3,
        date: "2026-01-02",
        status: "absent",
        updatedAt: "2026-01-02T00:00:00Z",
      },
    ];
    const evLowAtt = evaluateStudentPromotion(
      passingStudent,
      CLASSES[2],
      SCALE,
      lowAttendanceRecords,
      { ...DEFAULT_PROMOTION_POLICY, requireAttendance85: true },
    );
    expect(evLowAtt.attendancePct).toBe(50);
    expect(evLowAtt.eligible).toBe(false);
    expect(evLowAtt.reasonsBn.some((r) => r.includes("উপস্থিতি"))).toBe(true);
  });

  it("supports merit-based and preserve roll modes, Class 5 graduation mapping, and manual overrides", () => {
    const sLow = makeStudent("1_1", 1, 1, { বাংলা: 50, ইংরেজি: 50, গণিত: 50 });
    const sHigh = makeStudent("1_2", 1, 2, { বাংলা: 95, ইংরেজি: 90, গণিত: 92 });
    const sFail = makeStudent("1_3", 1, 3, { বাংলা: 20, ইংরেজি: 25, গণিত: 20 });
    const s5 = makeStudent("5_1", 5, 1, { বাংলা: 80, ইংরেজি: 80, গণিত: 80 });

    const plan = buildRolloverPlan(
      [s5, sLow, sHigh, sFail],
      CLASSES,
      SCALE,
      [],
      { ...DEFAULT_PROMOTION_POLICY, rollMode: "merit" },
      { "1_3": "promote", "5_1": "promote" },
    );

    expect(plan.counts.promote).toBe(3);
    expect(plan.counts.graduate).toBe(1);
    expect(plan.counts.retain).toBe(0);
    expect(plan.counts.manualOverrides).toBe(2);

    const tHigh = plan.transitions.find(
      (t) => t.evaluation.studentId === "1_2",
    );
    const tLow = plan.transitions.find((t) => t.evaluation.studentId === "1_1");
    const tFail = plan.transitions.find(
      (t) => t.evaluation.studentId === "1_3",
    );
    const t5 = plan.transitions.find((t) => t.evaluation.studentId === "5_1");

    expect(tHigh?.nextClassId).toBe(2);
    expect(tHigh?.nextRoll).toBe(1);
    expect(tLow?.nextRoll).toBe(2);
    expect(tFail?.nextClassId).toBe(2);
    expect(tFail?.nextRoll).toBe(3);
    expect(t5?.selectedAction).toBe("graduate");
    expect(t5?.nextClassId).toBeNull();

    // Preserve roll order mode keeps original roll ordering
    const preservePlan = buildRolloverPlan([sLow, sHigh], CLASSES, SCALE, [], {
      ...DEFAULT_PROMOTION_POLICY,
      rollMode: "preserve",
    });
    expect(
      preservePlan.transitions.find((t) => t.evaluation.studentId === "1_1")
        ?.nextRoll,
    ).toBe(1);
    expect(
      preservePlan.transitions.find((t) => t.evaluation.studentId === "1_2")
        ?.nextRoll,
    ).toBe(2);
  });

  it("detects new calendar year rollover autonomously and handles invalid/same-year inputs", () => {
    const statusDue = detectNewYearRollover(
      "2026",
      { ...DEFAULT_PROMOTION_POLICY, autoPromoteOnNewYear: true },
      new Date("2027-01-01T09:00:00Z"),
    );
    expect(statusDue.isNewYearDue).toBe(true);
    expect(statusDue.shouldAutoRun).toBe(true);
    expect(statusDue.nextAcademicYear).toBe("2027");
    expect(statusDue.nextSession).toBe("2027-2028");

    const statusAlreadyRan = detectNewYearRollover(
      "2026",
      {
        ...DEFAULT_PROMOTION_POLICY,
        autoPromoteOnNewYear: true,
        lastAutoRunYear: "2027",
      },
      new Date("2027-01-02T09:00:00Z"),
    );
    expect(statusAlreadyRan.shouldAutoRun).toBe(false);

    const statusSameYear = detectNewYearRollover(
      undefined,
      DEFAULT_PROMOTION_POLICY,
      new Date("2026-06-15T09:00:00Z"),
    );
    expect(statusSameYear.isNewYearDue).toBe(false);
    expect(statusSameYear.nextAcademicYear).toBe("2027");
  });

  it("applies 33% NCTB 2026 pass threshold for special-needs students while enforcing 40% for general students", () => {
    const cc = {
      id: 3,
      name: "তৃতীয়",
      subjects: [
        { id: "bn", name: "বাংলা", fullMarks: 100 },
        { id: "math", name: "গণিত", fullMarks: 100 },
      ],
    };
    const scale = [
      { minPercent: 40, gpa: 2, grade: "C", remark: "সন্তোষজনক" },
      { minPercent: 0, gpa: 0, grade: "F", remark: "সহায়তা প্রয়োজন" },
    ];
    const generalStudent = {
      id: "3_10",
      classId: 3,
      roll: 10,
      name: "সাধারণ শিক্ষার্থী",
      marks: { বাংলা: 36, গণিত: 36 },
      termMarks: { term1: { বাংলা: 36, গণিত: 36 } },
    };
    const specialStudent = {
      ...generalStudent,
      id: "3_11",
      roll: 11,
      name: "বিশেষ শিক্ষার্থী",
      specialNeeds: true,
    };

    const genEval = evaluateStudentPromotion(
      generalStudent,
      cc,
      scale,
      [],
      DEFAULT_PROMOTION_POLICY,
    );
    expect(genEval.eligible).toBe(false);
    expect(genEval.recommendedAction).toBe("retain");

    const spEval = evaluateStudentPromotion(
      specialStudent,
      cc,
      scale,
      [],
      DEFAULT_PROMOTION_POLICY,
    );
    expect(spEval.eligible).toBe(true);
    expect(spEval.recommendedAction).toBe("promote");
    expect(spEval.reasonsBn.join(" ")).toContain("বিশেষ চাহিদা (৩৩%)");
  });
});

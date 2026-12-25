import { describe, expect, it } from "vitest";
import {
  buildRolloverPlan,
  DEFAULT_PROMOTION_POLICY,
  detectNewYearRollover,
  evaluateStudentPromotion,
} from "./promotionEngine";
import type { ClassConfig, GradingScaleRow, Student } from "../types";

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

  it("supports merit-based roll re-ranking and manual student overrides", () => {
    const sLow = makeStudent("1_1", 1, 1, { বাংলা: 50, ইংরেজি: 50, গণিত: 50 });
    const sHigh = makeStudent("1_2", 1, 2, { বাংলা: 95, ইংরেজি: 90, গণিত: 92 });
    const sFail = makeStudent("1_3", 1, 3, { বাংলা: 20, ইংরেজি: 25, গণিত: 20 });

    // Override sFail manually to promote!
    const plan = buildRolloverPlan(
      [sLow, sHigh, sFail],
      CLASSES,
      SCALE,
      [],
      { ...DEFAULT_PROMOTION_POLICY, rollMode: "merit" },
      { "1_3": "promote" },
    );

    expect(plan.counts.promote).toBe(3);
    expect(plan.counts.manualOverrides).toBe(1);

    const tHigh = plan.transitions.find(
      (t) => t.evaluation.studentId === "1_2",
    );
    const tLow = plan.transitions.find((t) => t.evaluation.studentId === "1_1");
    const tFail = plan.transitions.find(
      (t) => t.evaluation.studentId === "1_3",
    );

    expect(tHigh?.nextClassId).toBe(2);
    expect(tHigh?.nextRoll).toBe(1); // highest merit gets Roll 1
    expect(tLow?.nextRoll).toBe(2);
    expect(tFail?.nextClassId).toBe(2);
    expect(tFail?.nextRoll).toBe(3);
    expect(tFail?.isManualOverride).toBe(true);
  });

  it("detects new calendar year rollover autonomously and prevents duplicate runs", () => {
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
  });
});

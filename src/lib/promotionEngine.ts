import {
  calculateAnnualSummary,
  calculateAverage,
  lookupGpaAndGrade,
} from "./calculations";
import {
  getNctb2026Grade,
  NCTB_2026_ATTENDANCE_MIN_PERCENT,
  NCTB_2026_PASS_PERCENT,
  NCTB_2026_SPECIAL_NEEDS_PASS_PERCENT,
} from "./assessmentSplit";
import { toBn } from "./numerals";
import type {
  AttendanceRecord,
  ClassConfig,
  GradingScaleRow,
  Student,
} from "../types";

export type PromotionAction = "promote" | "graduate" | "retain";
export type RollAssignmentMode = "merit" | "preserve";

export interface PromotionPolicy {
  /** Automatically run rollover when calendar year advances past school.academicYear */
  readonly autoPromoteOnNewYear: boolean;
  /** NCTB 2026 default: 40% */
  readonly passThresholdPct: number;
  /** NCTB 2026 optional special-needs threshold: 33% */
  readonly specialNeedsThresholdPct: number;
  /** NCTB 2026 Section 3: require >= 85% attendance when attendance data exists */
  readonly requireAttendance85: boolean;
  /** How to assign rolls in the destination class */
  readonly rollMode: RollAssignmentMode;
  /** Last calendar year for which autonomous promotion already executed */
  readonly lastAutoRunYear?: string | undefined;
}

export const DEFAULT_PROMOTION_POLICY: PromotionPolicy = {
  autoPromoteOnNewYear: false,
  passThresholdPct: NCTB_2026_PASS_PERCENT,
  specialNeedsThresholdPct: NCTB_2026_SPECIAL_NEEDS_PASS_PERCENT,
  requireAttendance85: false,
  rollMode: "merit",
};

const POLICY_STORAGE_KEY = "bejkhonda-promotion-policy-v1";

export function loadPromotionPolicy(): PromotionPolicy {
  try {
    const raw = localStorage.getItem(POLICY_STORAGE_KEY);
    if (!raw) return DEFAULT_PROMOTION_POLICY;
    const parsed = JSON.parse(raw) as Partial<PromotionPolicy>;
    return {
      autoPromoteOnNewYear:
        typeof parsed.autoPromoteOnNewYear === "boolean"
          ? parsed.autoPromoteOnNewYear
          : DEFAULT_PROMOTION_POLICY.autoPromoteOnNewYear,
      passThresholdPct:
        typeof parsed.passThresholdPct === "number" &&
        parsed.passThresholdPct >= 20 &&
        parsed.passThresholdPct <= 80
          ? parsed.passThresholdPct
          : DEFAULT_PROMOTION_POLICY.passThresholdPct,
      specialNeedsThresholdPct:
        typeof parsed.specialNeedsThresholdPct === "number" &&
        parsed.specialNeedsThresholdPct >= 20 &&
        parsed.specialNeedsThresholdPct <= 60
          ? parsed.specialNeedsThresholdPct
          : DEFAULT_PROMOTION_POLICY.specialNeedsThresholdPct,
      requireAttendance85: Boolean(parsed.requireAttendance85),
      rollMode: parsed.rollMode === "preserve" ? "preserve" : "merit",
      lastAutoRunYear:
        typeof parsed.lastAutoRunYear === "string"
          ? parsed.lastAutoRunYear
          : undefined,
    };
  } catch {
    return DEFAULT_PROMOTION_POLICY;
  }
}

export function savePromotionPolicy(policy: PromotionPolicy): void {
  try {
    localStorage.setItem(POLICY_STORAGE_KEY, JSON.stringify(policy));
  } catch {
    // ignore storage quota errors
  }
}

export interface StudentPromotionEvaluation {
  readonly studentId: string;
  readonly studentName: string;
  readonly guardian: string;
  readonly currentClassId: number;
  readonly currentRoll: number;
  readonly annualPct: number | null;
  readonly gpa: number;
  readonly nctbGrade: "A" | "B" | "C" | "D" | "—";
  readonly nctbLabelBn: string;
  readonly failedSubjects: readonly string[];
  readonly attendancePct: number | null;
  readonly termsCompleted: number;
  readonly eligible: boolean;
  readonly recommendedAction: PromotionAction;
  readonly targetClassId: number | null; // null when graduating from Class 5
  readonly reasonsBn: readonly string[];
}

export interface PlannedStudentTransition {
  readonly evaluation: StudentPromotionEvaluation;
  readonly selectedAction: PromotionAction;
  readonly isManualOverride: boolean;
  readonly nextClassId: number | null;
  readonly nextRoll: number;
}

export interface RolloverPlan {
  readonly transitions: readonly PlannedStudentTransition[];
  readonly counts: {
    readonly total: number;
    readonly promote: number;
    readonly graduate: number;
    readonly retain: number;
    readonly manualOverrides: number;
  };
}

/**
 * Evaluates a single student's promotion eligibility according to NCTB 2026 rules:
 * - Uses 3-term annual average when term marks exist; falls back to active marks.
 * - Checks overall average >= passThresholdPct (40% default) and zero subject failures below threshold.
 * - Optionally enforces >= 85% attendance when requireAttendance85 is enabled and records exist.
 */
export function evaluateStudentPromotion(
  student: Student,
  classConfig: ClassConfig | undefined,
  scale: readonly GradingScaleRow[],
  attendanceRecords: readonly AttendanceRecord[],
  policy: PromotionPolicy = DEFAULT_PROMOTION_POLICY,
): StudentPromotionEvaluation {
  const activeSubjects = (classConfig?.subjects ?? []).filter(
    (s) => s.fullMarks > 0,
  );
  const scaleArr = [...scale];
  const effectiveThreshold = student.specialNeeds
    ? policy.specialNeedsThresholdPct
    : policy.passThresholdPct;

  const annual = classConfig
    ? calculateAnnualSummary(student, classConfig, scaleArr)
    : null;

  let effectivePct: number | null = null;
  let effectiveGpa = 0;
  const failedSubjects: string[] = [];

  if (annual && annual.termsCompleted > 0) {
    effectivePct = Math.round(annual.weightedAvgPct * 100) / 100;
    effectiveGpa = annual.gpa;
    // Check subject averages across completed terms
    for (const sub of activeSubjects) {
      const termVals: number[] = [];
      for (const tk of ["term1", "term2", "term3"] as const) {
        const v = student.termMarks?.[tk]?.[sub.name];
        if (v != null && typeof v === "number") termVals.push(v);
      }
      const activeMark = student.marks?.[sub.name];
      if (termVals.length === 0 && typeof activeMark === "number") {
        termVals.push(activeMark);
      }
      if (termVals.length > 0) {
        const avgMark = termVals.reduce((a, b) => a + b, 0) / termVals.length;
        const pct = (avgMark / sub.fullMarks) * 100;
        if (pct < effectiveThreshold) {
          failedSubjects.push(sub.name);
        }
      }
    }
  } else if (classConfig && activeSubjects.length > 0) {
    const hasAnyMark = activeSubjects.some(
      (s) => student.marks?.[s.name] != null,
    );
    if (hasAnyMark) {
      const avgVal = calculateAverage(student, classConfig);
      const { gpa } = lookupGpaAndGrade(avgVal, scaleArr);
      effectivePct = Math.round(avgVal * 100) / 100;
      effectiveGpa = gpa;
      for (const sub of activeSubjects) {
        const v = student.marks?.[sub.name];
        if (v != null) {
          const pct = (v / sub.fullMarks) * 100;
          if (pct < effectiveThreshold) {
            failedSubjects.push(sub.name);
          }
        }
      }
    }
  }

  // Compute attendance % from live records or stored student.attendance
  const stuAtt = attendanceRecords.filter((r) => r.studentId === student.id);
  let attendancePct: number | null = null;
  if (stuAtt.length > 0) {
    const present = stuAtt.filter((r) => r.status === "present").length;
    attendancePct = Math.round((present / stuAtt.length) * 100);
  } else if (typeof student.attendance === "number") {
    attendancePct = student.attendance;
  }

  const nctb = getNctb2026Grade(effectivePct, effectiveThreshold);
  const reasonsBn: string[] = [];

  let eligible = false;
  if (effectivePct == null) {
    reasonsBn.push("নম্বর এন্ট্রি অসম্পূর্ণ");
  } else {
    const passedAvg = effectivePct >= effectiveThreshold;
    const passedSubjects = failedSubjects.length === 0;
    const passedAttendance =
      !policy.requireAttendance85 ||
      attendancePct == null ||
      attendancePct >= NCTB_2026_ATTENDANCE_MIN_PERCENT;

    eligible = passedAvg && passedSubjects && passedAttendance;

    if (eligible) {
      reasonsBn.push(
        `গড় ${toBn(effectivePct.toFixed(1))}% • গ্রেড ${nctb.grade} (${nctb.labelBn})${student.specialNeeds ? " • বিশেষ চাহিদা (৩৩%)" : ""}`,
      );
    } else {
      if (!passedAvg) {
        reasonsBn.push(
          `গড় নম্বর ${toBn(effectivePct.toFixed(1))}% (< ${toBn(effectiveThreshold)}%)`,
        );
      }
      if (!passedSubjects) {
        reasonsBn.push(`অকৃতকার্য: ${failedSubjects.join(", ")}`);
      }
      if (!passedAttendance && attendancePct != null) {
        reasonsBn.push(
          `উপস্থিতি ${toBn(attendancePct)}% (< ${toBn(NCTB_2026_ATTENDANCE_MIN_PERCENT)}%)`,
        );
      }
    }
  }

  const isClass5 = student.classId >= 5;
  const recommendedAction: PromotionAction = eligible
    ? isClass5
      ? "graduate"
      : "promote"
    : "retain";

  const targetClassId =
    recommendedAction === "promote"
      ? student.classId + 1
      : recommendedAction === "graduate"
        ? null
        : student.classId;

  return {
    studentId: student.id,
    studentName: student.name,
    guardian: student.guardian || "",
    currentClassId: student.classId,
    currentRoll: student.roll,
    annualPct: effectivePct,
    gpa: effectiveGpa,
    nctbGrade: nctb.grade,
    nctbLabelBn: nctb.labelBn,
    failedSubjects,
    attendancePct,
    termsCompleted: annual?.termsCompleted ?? 0,
    eligible,
    recommendedAction,
    targetClassId,
    reasonsBn,
  };
}

/**
 * Builds a complete school-wide rollover plan with optional per-student manual overrides
 * and collision-free roll assignment in destination classes.
 */
export function buildRolloverPlan(
  students: readonly Student[],
  classes: readonly ClassConfig[],
  scale: readonly GradingScaleRow[],
  attendanceRecords: readonly AttendanceRecord[],
  policy: PromotionPolicy = DEFAULT_PROMOTION_POLICY,
  overrides: Readonly<Record<string, PromotionAction>> = {},
): RolloverPlan {
  const classMap = new Map<number, ClassConfig>();
  for (const c of classes) classMap.set(c.id, c);

  const evaluations = students.map((s) =>
    evaluateStudentPromotion(
      s,
      classMap.get(s.classId),
      scale,
      attendanceRecords,
      policy,
    ),
  );

  // Determine selected action & target class for each student
  const preliminary = evaluations.map((ev) => {
    const override = overrides[ev.studentId];
    let selectedAction: PromotionAction = override ?? ev.recommendedAction;
    // Class 5 cannot promote to Class 6 — map "promote" to "graduate"
    if (ev.currentClassId >= 5 && selectedAction === "promote") {
      selectedAction = "graduate";
    }
    const nextClassId =
      selectedAction === "promote"
        ? ev.currentClassId + 1
        : selectedAction === "graduate"
          ? null
          : ev.currentClassId;

    return {
      evaluation: ev,
      selectedAction,
      isManualOverride:
        override !== undefined && override !== ev.recommendedAction,
      nextClassId,
    };
  });

  // Group destination students by nextClassId to assign collision-free rolls
  const byNextClass = new Map<number, typeof preliminary>();
  for (const item of preliminary) {
    if (item.nextClassId == null) continue;
    const list = byNextClass.get(item.nextClassId) ?? [];
    list.push(item);
    byNextClass.set(item.nextClassId, list);
  }

  const assignedRollMap = new Map<string, number>();
  for (const [, group] of byNextClass) {
    const sorted = [...group].sort((a, b) => {
      if (policy.rollMode === "merit") {
        const pctDiff =
          (b.evaluation.annualPct ?? -1) - (a.evaluation.annualPct ?? -1);
        if (Math.abs(pctDiff) > 0.001) return pctDiff;
      }
      return a.evaluation.currentRoll - b.evaluation.currentRoll;
    });
    sorted.forEach((item, idx) => {
      assignedRollMap.set(item.evaluation.studentId, idx + 1);
    });
  }

  const transitions: PlannedStudentTransition[] = preliminary.map((item) => ({
    ...item,
    nextRoll:
      item.nextClassId == null
        ? item.evaluation.currentRoll
        : (assignedRollMap.get(item.evaluation.studentId) ??
          item.evaluation.currentRoll),
  }));

  // Sort transitions by current class ascending, then current roll ascending
  transitions.sort((a, b) => {
    if (a.evaluation.currentClassId !== b.evaluation.currentClassId) {
      return a.evaluation.currentClassId - b.evaluation.currentClassId;
    }
    return a.evaluation.currentRoll - b.evaluation.currentRoll;
  });

  let promote = 0;
  let graduate = 0;
  let retain = 0;
  let manualOverrides = 0;
  for (const t of transitions) {
    if (t.selectedAction === "promote") promote += 1;
    else if (t.selectedAction === "graduate") graduate += 1;
    else retain += 1;
    if (t.isManualOverride) manualOverrides += 1;
  }

  return {
    transitions,
    counts: {
      total: transitions.length,
      promote,
      graduate,
      retain,
      manualOverrides,
    },
  };
}

export interface NewYearRolloverStatus {
  readonly currentCalendarYear: number;
  readonly schoolAcademicYear: number;
  readonly isNewYearDue: boolean;
  readonly shouldAutoRun: boolean;
  readonly nextAcademicYear: string;
  readonly nextSession: string;
}

/**
 * Autonomously checks whether a new academic year has started relative to school.academicYear.
 */
export function detectNewYearRollover(
  schoolAcademicYearStr: string | undefined,
  policy: PromotionPolicy = DEFAULT_PROMOTION_POLICY,
  nowDate: Date = new Date(),
): NewYearRolloverStatus {
  const currentCalendarYear = nowDate.getFullYear();
  const parsed = Number.parseInt(schoolAcademicYearStr ?? "", 10);
  const schoolAcademicYear = Number.isFinite(parsed)
    ? parsed
    : currentCalendarYear;

  const isNewYearDue = currentCalendarYear > schoolAcademicYear;
  const alreadyRanThisYear =
    policy.lastAutoRunYear === String(currentCalendarYear);
  const shouldAutoRun =
    isNewYearDue && policy.autoPromoteOnNewYear && !alreadyRanThisYear;

  const targetYear = isNewYearDue
    ? currentCalendarYear
    : schoolAcademicYear + 1;

  return {
    currentCalendarYear,
    schoolAcademicYear,
    isNewYearDue,
    shouldAutoRun,
    nextAcademicYear: String(targetYear),
    nextSession: `${targetYear}-${targetYear + 1}`,
  };
}

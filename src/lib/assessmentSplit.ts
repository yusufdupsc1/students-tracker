import type {
  ClassConfig,
  Student,
  SubjectAssessmentSplit,
  TermKey,
} from "../types";

export const NCTB_2026_PASS_PERCENT = 40;
export const NCTB_2026_SPECIAL_NEEDS_PASS_PERCENT = 33;
export const NCTB_2026_ATTENDANCE_MIN_PERCENT = 85;
export const NCTB_2026_SUBJECT_FULL_MARKS = 100;

export interface Nctb2026GradeBand {
  readonly minPercent: number;
  readonly maxPercent: number;
  readonly grade: "A" | "B" | "C" | "D";
  readonly labelBn: string;
}

/**
 * Official NCTB Primary Assessment Guideline 2026 (Section 4.2, Pages 11-14)
 * 4-tier learning achievement grading scale.
 */
export const NCTB_2026_GRADE_BANDS: readonly Nctb2026GradeBand[] = [
  { minPercent: 80, maxPercent: 100, grade: "A", labelBn: "অতি উত্তম" },
  { minPercent: 60, maxPercent: 79, grade: "B", labelBn: "উত্তম" },
  { minPercent: 40, maxPercent: 59, grade: "C", labelBn: "সন্তোষজনক" },
  { minPercent: 0, maxPercent: 39, grade: "D", labelBn: "সহায়তা প্রয়োজন" },
];

export interface Nctb2026GradeResult {
  readonly grade: "A" | "B" | "C" | "D" | "—";
  readonly labelBn: string;
  readonly passed: boolean;
}

/**
 * Computes official NCTB 2026 Grade (A/B/C/D) and Learning Achievement label from percentage.
 */
export function getNctb2026Grade(
  pct: number | null | undefined,
  passThreshold: number = NCTB_2026_PASS_PERCENT,
): Nctb2026GradeResult {
  if (pct == null || Number.isNaN(pct)) {
    return { grade: "—", labelBn: "অসম্পূর্ণ", passed: false };
  }
  const safe = Math.max(0, Math.min(100, pct));
  if (safe >= 80) {
    return { grade: "A", labelBn: "অতি উত্তম", passed: safe >= passThreshold };
  }
  if (safe >= 60) {
    return { grade: "B", labelBn: "উত্তম", passed: safe >= passThreshold };
  }
  if (safe >= 40) {
    return { grade: "C", labelBn: "সন্তোষজনক", passed: safe >= passThreshold };
  }
  return {
    grade: "D",
    labelBn: "সহায়তা প্রয়োজন",
    passed: safe >= passThreshold,
  };
}

export interface ClassAssessmentPolicy {
  readonly classId: number;
  readonly formativePct: number;
  readonly summativePct: number;
  readonly labelBn: string;
  readonly shortLabelBn: string;
}

export interface SubjectMarkSplit {
  readonly formativeFull: number;
  readonly summativeFull: number;
  readonly totalFull: number;
  readonly formativePct: number;
  readonly summativePct: number;
  readonly formativeOnly?: boolean;
}

/**
 * NCTB 2026 Section 2.2: Teacher-Guide-only subjects are assessed 100% Formatively (50 marks).
 * - Classes 1-5: শিল্পকলা, শারীরিক ও মানসিক স্বাস্থ্য শিক্ষা, চারু ও কারুকলা
 * - Classes 1-2 additionally: সামাজিক বিজ্ঞান ও বিজ্ঞান (সমন্বিত), ধর্মশিক্ষা
 */
export function isFormativeOnlySubject(
  subjectName: string,
  classId: number,
): boolean {
  const s = subjectName.trim().toLowerCase();
  if (!s) return false;
  if (
    s.includes("শিল্পকলা") ||
    s.includes("চারু") ||
    s.includes("শারীরিক") ||
    s.includes("স্বাস্থ্য") ||
    s.includes("সংগীত") ||
    s.includes("art") ||
    s.includes("physical") ||
    s.includes("music")
  ) {
    return true;
  }
  if (
    classId <= 2 &&
    (s.includes("সামাজিক বিজ্ঞান") ||
      s.includes("ধর্ম") ||
      s.includes("religion"))
  ) {
    return true;
  }
  return false;
}

/**
 * Official Bangladesh Primary Education (NCTB 2026 Guideline) assessment split:
 * - Class 1 & 2 (textbook subjects): 50% Formative (ধারাবাহিক) + 50% Summative (সামষ্টিক)
 * - Class 3, 4 & 5 (textbook subjects): 30% Formative (ধারাবাহিক) + 70% Summative (সামষ্টিক)
 * - Teacher-Guide-only subjects (Classes 1-5): 100% Formative
 */
export function getClassAssessmentPolicy(
  classId: number,
): ClassAssessmentPolicy {
  if (classId <= 2) {
    return {
      classId,
      formativePct: 50,
      summativePct: 50,
      labelBn:
        "এনসিটিবি ২০২৬ • ১ম–২য় শ্রেণি: ৫০% গাঠনিক + ৫০% সামষ্টিক • শিক্ষক সহায়িকা বিষয়: ১০০% ধারাবাহিক • পূর্ণমান ১০০",
      shortLabelBn: "৫০% গাঠনিক • ৫০% সামষ্টিক",
    };
  }
  return {
    classId,
    formativePct: 30,
    summativePct: 70,
    labelBn: "এনসিটিবি ২০২৬ • ৩য়–৫ম শ্রেণি: ৩০% ধারাবাহিক + ৭০% সামষ্টিক",
    shortLabelBn: "৩০% ধারাবাহিক • ৭০% সামষ্টিক",
  };
}

/**
 * Computes exact Formative and Summative full marks for a subject in a given class.
 */
export function getSubjectMarkSplit(
  fullMarks: number,
  classId: number,
  subjectName?: string,
): SubjectMarkSplit {
  const safeFull = Math.max(0, fullMarks);
  if (subjectName && isFormativeOnlySubject(subjectName, classId)) {
    return {
      formativeFull: safeFull,
      summativeFull: 0,
      totalFull: safeFull,
      formativePct: 100,
      summativePct: 0,
      formativeOnly: true,
    };
  }
  const policy = getClassAssessmentPolicy(classId);
  const formativeFull = Math.round((safeFull * policy.formativePct) / 100);
  const summativeFull = Math.max(0, safeFull - formativeFull);
  return {
    formativeFull,
    summativeFull,
    totalFull: safeFull,
    formativePct: policy.formativePct,
    summativePct: policy.summativePct,
    formativeOnly: false,
  };
}

/**
 * Returns the saved formative/summative split map for a student and term.
 */
export function getStudentTermSplit(
  student: Student,
  term: TermKey,
): Record<string, SubjectAssessmentSplit> {
  return student.termMarks?.split?.[term] ?? {};
}

/**
 * Computes the combined total mark from formative and summative inputs.
 * Returns null only when BOTH parts are blank (null/undefined).
 */
export function computeSplitTotal(
  formative: number | null | undefined,
  summative: number | null | undefined,
): number | null {
  if (formative == null && summative == null) return null;
  const raw = (formative ?? 0) + (summative ?? 0);
  return Math.round(raw * 100) / 100;
}

/**
 * Computes weighted annual Formative and Summative averages for a subject across completed terms.
 */
export function calculateSubjectAnnualSplit(
  student: Student,
  subjectName: string,
  weights: { term1: number; term2: number; term3: number } = {
    term1: 34,
    term2: 33,
    term3: 33,
  },
): SubjectAssessmentSplit {
  const terms: { key: TermKey; weight: number }[] = [
    { key: "term1", weight: weights.term1 },
    { key: "term2", weight: weights.term2 },
    { key: "term3", weight: weights.term3 },
  ];

  let fSum = 0;
  let fWeight = 0;
  let sSum = 0;
  let sWeight = 0;

  for (const { key, weight } of terms) {
    const split = getStudentTermSplit(student, key)[subjectName];
    if (split?.formative != null) {
      fSum += split.formative * weight;
      fWeight += weight;
    }
    if (split?.summative != null) {
      sSum += split.summative * weight;
      sWeight += weight;
    }
  }

  return {
    formative: fWeight > 0 ? Math.round((fSum / fWeight) * 10) / 10 : null,
    summative: sWeight > 0 ? Math.round((sSum / sWeight) * 10) / 10 : null,
  };
}

/**
 * Returns total formative and summative full marks across all active subjects of a class.
 */
export function getClassTotalSplitFullMarks(classConfig: ClassConfig): {
  formativeFull: number;
  summativeFull: number;
  totalFull: number;
} {
  let formativeFull = 0;
  let summativeFull = 0;
  for (const sub of classConfig.subjects) {
    if (sub.fullMarks <= 0) continue;
    const sp = getSubjectMarkSplit(sub.fullMarks, classConfig.id, sub.name);
    formativeFull += sp.formativeFull;
    summativeFull += sp.summativeFull;
  }
  return {
    formativeFull,
    summativeFull,
    totalFull: formativeFull + summativeFull,
  };
}

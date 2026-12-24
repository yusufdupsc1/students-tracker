import type {
  ClassConfig,
  Student,
  SubjectAssessmentSplit,
  TermKey,
} from "../types";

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
}

/**
 * Official Bangladesh Primary Education (NCTB / DPE 2025-2026) assessment split:
 * - Class 1 & 2: 50% Formative (ধারাবাহিক) + 50% Summative (সামষ্টিক)
 * - Class 3, 4 & 5: 30% Formative (ধারাবাহিক) + 70% Summative (সামষ্টিক)
 */
export function getClassAssessmentPolicy(
  classId: number,
): ClassAssessmentPolicy {
  if (classId <= 2) {
    return {
      classId,
      formativePct: 50,
      summativePct: 50,
      labelBn: "১ম–২য় শ্রেণি: ৫০% ধারাবাহিক + ৫০% সামষ্টিক",
      shortLabelBn: "৫০% ধারাবাহিক • ৫০% সামষ্টিক",
    };
  }
  return {
    classId,
    formativePct: 30,
    summativePct: 70,
    labelBn: "৩য়–৫ম শ্রেণি: ৩০% ধারাবাহিক + ৭০% সামষ্টিক",
    shortLabelBn: "৩০% ধারাবাহিক • ৭০% সামষ্টিক",
  };
}

/**
 * Computes exact Formative and Summative full marks for a subject in a given class.
 */
export function getSubjectMarkSplit(
  fullMarks: number,
  classId: number,
): SubjectMarkSplit {
  const policy = getClassAssessmentPolicy(classId);
  const safeFull = Math.max(0, fullMarks);
  const formativeFull = Math.round((safeFull * policy.formativePct) / 100);
  const summativeFull = Math.max(0, safeFull - formativeFull);
  return {
    formativeFull,
    summativeFull,
    totalFull: safeFull,
    formativePct: policy.formativePct,
    summativePct: policy.summativePct,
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
    const sp = getSubjectMarkSplit(sub.fullMarks, classConfig.id);
    formativeFull += sp.formativeFull;
    summativeFull += sp.summativeFull;
  }
  return {
    formativeFull,
    summativeFull,
    totalFull: formativeFull + summativeFull,
  };
}

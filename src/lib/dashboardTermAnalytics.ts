import {
  calculateAverage,
  calculateResult,
  getActiveSubjects,
  getStudentTermMarks,
  lookupGpaAndGrade,
} from "./calculations";
import type { ClassConfig, GradingScaleRow, Student, TermKey } from "../types";

export interface TermOption {
  key: TermKey;
  label: string;
  shortLabel: string;
}

export const DASHBOARD_TERM_OPTIONS: readonly TermOption[] = [
  { key: "term1", label: "১ম প্রান্তিক", shortLabel: "১ম" },
  { key: "term2", label: "২য় প্রান্তিক", shortLabel: "২য়" },
  { key: "term3", label: "৩য় প্রান্তিক", shortLabel: "৩য়" },
] as const;

export function getTermLabel(term: TermKey): string {
  return (
    DASHBOARD_TERM_OPTIONS.find((t) => t.key === term)?.label ?? "১ম প্রান্তিক"
  );
}

export interface WeakestSubjectInfo {
  subjectName: string;
  mark: number;
  fullMarks: number;
  pct: number;
}

export interface StudentTermProgressRow {
  student: Student;
  classId: number;
  className: string;
  fromAvg: number;
  toAvg: number;
  delta: number;
  toGrade: string;
  direction: "improved" | "unchanged" | "declined";
}

export interface TermProgressSummary {
  fromTerm: TermKey;
  toTerm: TermKey;
  comparedCount: number;
  fromOverallAvg: number;
  toOverallAvg: number;
  avgDelta: number;
  improvedCount: number;
  unchangedCount: number;
  declinedCount: number;
  rows: StudentTermProgressRow[];
}

/** Counts students with at least one entered active-subject mark in `term`. */
export function countStudentsWithMarksForTerm(
  students: Student[],
  classMap: Map<number, ClassConfig>,
  term: TermKey,
): number {
  let count = 0;
  for (const student of students) {
    const cc = classMap.get(student.classId);
    if (!cc) continue;
    const marks = getStudentTermMarks(student, term);
    const hasAny = getActiveSubjects(cc).some(
      (subj) => marks[subj.name] != null,
    );
    if (hasAny) count += 1;
  }
  return count;
}

/** Returns the active subject with the lowest percentage score for `student` in `term`. */
export function findWeakestSubject(
  student: Student,
  classConfig: ClassConfig,
  term: TermKey,
): WeakestSubjectInfo | null {
  const marks = getStudentTermMarks(student, term);
  let weakest: WeakestSubjectInfo | null = null;
  for (const subj of getActiveSubjects(classConfig)) {
    const mark = marks[subj.name];
    if (mark == null || subj.fullMarks <= 0) continue;
    const pct = (mark / subj.fullMarks) * 100;
    if (!weakest || pct < weakest.pct) {
      weakest = {
        subjectName: subj.name,
        mark,
        fullMarks: subj.fullMarks,
        pct,
      };
    }
  }
  return weakest;
}

/** Returns names of active subjects that still have blank marks for `student` in `term`. */
export function findMissingSubjectNames(
  student: Student,
  classConfig: ClassConfig,
  term: TermKey,
): string[] {
  const marks = getStudentTermMarks(student, term);
  const missing: string[] = [];
  for (const subj of getActiveSubjects(classConfig)) {
    if (marks[subj.name] == null) {
      missing.push(subj.name);
    }
  }
  return missing;
}

const UNCHANGED_EPSILON = 0.5;

/**
 * Compares students who are fully evaluated (all active subjects entered) in BOTH
 * `fromTerm` and `toTerm` so partial mark entry never produces false drops.
 */
export function computeTermProgressComparison(
  students: Student[],
  classMap: Map<number, ClassConfig>,
  scale: GradingScaleRow[],
  fromTerm: TermKey = "term1",
  toTerm: TermKey = "term2",
): TermProgressSummary {
  const rows: StudentTermProgressRow[] = [];
  let fromSum = 0;
  let toSum = 0;
  let improvedCount = 0;
  let unchangedCount = 0;
  let declinedCount = 0;

  for (const student of students) {
    const cc = classMap.get(student.classId);
    if (!cc) continue;
    const fromRes = calculateResult(student, cc, scale, fromTerm);
    const toRes = calculateResult(student, cc, scale, toTerm);
    if (fromRes === "Incomplete" || toRes === "Incomplete") continue;

    const fromAvg = calculateAverage(student, cc, fromTerm);
    const toAvg = calculateAverage(student, cc, toTerm);
    if (Number.isNaN(fromAvg) || Number.isNaN(toAvg)) continue;

    const delta = toAvg - fromAvg;
    const direction: StudentTermProgressRow["direction"] =
      delta >= UNCHANGED_EPSILON
        ? "improved"
        : delta <= -UNCHANGED_EPSILON
          ? "declined"
          : "unchanged";

    if (direction === "improved") improvedCount += 1;
    else if (direction === "declined") declinedCount += 1;
    else unchangedCount += 1;

    fromSum += fromAvg;
    toSum += toAvg;
    rows.push({
      student,
      classId: cc.id,
      className: cc.name,
      fromAvg,
      toAvg,
      delta,
      toGrade: lookupGpaAndGrade(toAvg, scale).grade,
      direction,
    });
  }

  const comparedCount = rows.length;
  const fromOverallAvg = comparedCount > 0 ? fromSum / comparedCount : 0;
  const toOverallAvg = comparedCount > 0 ? toSum / comparedCount : 0;

  return {
    fromTerm,
    toTerm,
    comparedCount,
    fromOverallAvg,
    toOverallAvg,
    avgDelta: comparedCount > 0 ? toOverallAvg - fromOverallAvg : 0,
    improvedCount,
    unchangedCount,
    declinedCount,
    rows,
  };
}

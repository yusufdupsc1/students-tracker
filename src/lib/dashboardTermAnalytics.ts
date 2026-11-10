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

export interface ClassSubjectCell {
  subjectName: string;
  avgPct: number | null;
  passRatePct: number | null;
  enteredCount: number;
  totalStudents: number;
  band: "strong" | "good" | "risk" | "empty";
}

export interface ClassSubjectMatrixRow {
  classId: number;
  className: string;
  studentCount: number;
  cells: Record<string, ClassSubjectCell>;
}

export interface ClassSubjectMatrix {
  subjects: string[];
  rows: ClassSubjectMatrixRow[];
}

const CORE_SUBJECT_ORDER = ["বাংলা", "English", "ইংরেজি", "গণিত"];

/**
 * Computes a Class x Subject performance matrix for a given term,
 * returning average % and pass rate % per (class, subject) pair.
 */
export function computeClassSubjectMatrix(
  classes: readonly ClassConfig[],
  students: readonly Student[],
  term: TermKey,
  passMarkPct: number,
): ClassSubjectMatrix {
  const sortedClasses = [...classes].sort((a, b) => a.id - b.id);
  const subjectSet = new Set<string>();
  for (const cc of sortedClasses) {
    for (const sub of getActiveSubjects(cc)) {
      subjectSet.add(sub.name);
    }
  }
  const subjects = Array.from(subjectSet).sort((a, b) => {
    const ai = CORE_SUBJECT_ORDER.indexOf(a);
    const bi = CORE_SUBJECT_ORDER.indexOf(b);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.localeCompare(b, "bn");
  });

  const rows: ClassSubjectMatrixRow[] = sortedClasses.map((cc) => {
    const clsStudents = students.filter((st) => st.classId === cc.id);
    const activeByName = new Map(
      getActiveSubjects(cc).map((sub) => [sub.name, sub]),
    );
    const cells: Record<string, ClassSubjectCell> = {};

    for (const subjectName of subjects) {
      const slot = activeByName.get(subjectName);
      if (!slot || slot.fullMarks <= 0) {
        cells[subjectName] = {
          subjectName,
          avgPct: null,
          passRatePct: null,
          enteredCount: 0,
          totalStudents: clsStudents.length,
          band: "empty",
        };
        continue;
      }

      let pctSum = 0;
      let passCount = 0;
      let enteredCount = 0;
      for (const st of clsStudents) {
        const mark = getStudentTermMarks(st, term)[subjectName];
        if (mark == null || !Number.isFinite(mark)) continue;
        const pct = (mark / slot.fullMarks) * 100;
        pctSum += pct;
        if (pct >= passMarkPct) passCount += 1;
        enteredCount += 1;
      }

      if (enteredCount === 0) {
        cells[subjectName] = {
          subjectName,
          avgPct: null,
          passRatePct: null,
          enteredCount: 0,
          totalStudents: clsStudents.length,
          band: "empty",
        };
      } else {
        const avgPct = pctSum / enteredCount;
        const passRatePct = (passCount / enteredCount) * 100;
        const band: ClassSubjectCell["band"] =
          avgPct >= 80 ? "strong" : avgPct >= 50 ? "good" : "risk";
        cells[subjectName] = {
          subjectName,
          avgPct,
          passRatePct,
          enteredCount,
          totalStudents: clsStudents.length,
          band,
        };
      }
    }

    return {
      classId: cc.id,
      className: cc.name,
      studentCount: clsStudents.length,
      cells,
    };
  });

  return { subjects, rows };
}

import type {
  ClassConfig,
  FLNPhaseRecord,
  GradingScaleRow,
  Student,
  SubjectAssessmentSplit,
} from "../types";
import { getSubjectMarkSplit } from "./assessmentSplit";
import {
  calculateSubjectAnnualMark,
  getActiveSubjects,
  getStudentTermMarks,
  lookupGpaAndGrade,
  passThreshold,
} from "./calculations";
import { computeStudentPhaseSubjectAvg } from "./flnAnalytics";
import { getFLSkills, type FLNPhase, type FLNSubject } from "./flnSkills";

export interface SubjectMarkRow {
  readonly name: string;
  readonly full: number;
  readonly formativeFull: number;
  readonly summativeFull: number;
  readonly formativePct: number;
  readonly summativePct: number;
  readonly formativeOnly: boolean;
  readonly formative: string;
  readonly summative: string;
  readonly obtained: string;
  readonly pct: string;
  readonly gpa: string;
  readonly grade: string;
  readonly status: "Pass" | "Fail" | "—";
  readonly remark: string;
}

export interface IncompleteStudentSummary {
  readonly id: string;
  readonly name: string;
  readonly roll: number;
  readonly missing: string[];
}

export interface FlnPhaseAverages {
  readonly baseline: {
    readonly bangla: number | null;
    readonly math: number | null;
    readonly english: number | null;
  };
  readonly midline: {
    readonly bangla: number | null;
    readonly math: number | null;
    readonly english: number | null;
  };
  readonly endline: {
    readonly bangla: number | null;
    readonly math: number | null;
    readonly english: number | null;
  };
}

export function subjectRow(
  name: string,
  full: number,
  obtained: number | null,
  scale: GradingScaleRow[],
  options?: {
    readonly classId?: number | undefined;
    readonly split?: SubjectAssessmentSplit | undefined;
  },
): SubjectMarkRow {
  const limits = getSubjectMarkSplit(full, options?.classId ?? 1, name);
  const formativeOnly = Boolean(limits.formativeOnly);
  const formative =
    options?.split?.formative != null
      ? String(options.split.formative)
      : formativeOnly && obtained != null
        ? String(obtained)
        : "—";
  const summative = formativeOnly
    ? "—"
    : options?.split?.summative != null
      ? String(options.split.summative)
      : "—";

  if (obtained == null) {
    return {
      name,
      full,
      formativeFull: limits.formativeFull,
      summativeFull: limits.summativeFull,
      formativePct: limits.formativePct,
      summativePct: limits.summativePct,
      formativeOnly,
      formative,
      summative,
      obtained: "—",
      pct: "—",
      gpa: "—",
      grade: "—",
      status: "—",
      remark: "—",
    };
  }
  const pct = (obtained / full) * 100;
  const { gpa, grade, remark } = lookupGpaAndGrade(pct, scale);
  const status = pct < passThreshold(scale) ? "Fail" : "Pass";
  return {
    name,
    full,
    formativeFull: limits.formativeFull,
    summativeFull: limits.summativeFull,
    formativePct: limits.formativePct,
    summativePct: limits.summativePct,
    formativeOnly,
    formative,
    summative,
    obtained: String(obtained),
    pct: pct.toFixed(2),
    gpa: gpa.toFixed(2),
    grade,
    status,
    remark,
  };
}

export function promotionLabel(result: string): string {
  if (result === "Pass") return "উত্তীর্ণ (Promoted)";
  if (result === "Fail") return "অনুত্তীর্ণ (Not Promoted)";
  return "মুলতুবি (Pending)";
}

export function promotionShortBn(result: string): string {
  if (result === "Pass") return "উত্তীর্ণ";
  if (result === "Fail") return "অনুত্তীর্ণ";
  return "মুলতুবি";
}

export function resultShortBn(result: string): string {
  if (result === "Pass") return "উত্তীর্ণ";
  if (result === "Fail") return "অনুত্তীর্ণ";
  return "অসম্পূর্ণ";
}

export function getPhaseAvg(
  records: FLNPhaseRecord[] | undefined,
  student: Pick<Student, "id" | "classId" | "roll">,
  subject: FLNSubject,
  phase: FLNPhase,
): number | null {
  return computeStudentPhaseSubjectAvg(records, student, subject, phase).avgPct;
}

export function computeAllFlnPhaseAvgs(
  records: FLNPhaseRecord[] | undefined,
  student: Pick<Student, "id" | "classId" | "roll">,
): FlnPhaseAverages {
  return {
    baseline: {
      bangla: getPhaseAvg(records, student, "bangla", "baseline"),
      math: getPhaseAvg(records, student, "math", "baseline"),
      english: getPhaseAvg(records, student, "english", "baseline"),
    },
    midline: {
      bangla: getPhaseAvg(records, student, "bangla", "midline"),
      math: getPhaseAvg(records, student, "math", "midline"),
      english: getPhaseAvg(records, student, "english", "midline"),
    },
    endline: {
      bangla: getPhaseAvg(records, student, "bangla", "endline"),
      math: getPhaseAvg(records, student, "math", "endline"),
      english: getPhaseAvg(records, student, "english", "endline"),
    },
  };
}

export function getOverallPhaseAvg(
  avgs: FlnPhaseAverages,
  phase: FLNPhase,
): number | null {
  const vals = [
    avgs[phase].bangla,
    avgs[phase].math,
    avgs[phase].english,
  ].filter((v): v is number => v != null);
  return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

/** Pre-flight check: returns students missing marks or FLN data for the batch. */
export function incompleteStudents(
  students: Student[],
  classConfig: ClassConfig,
  term: "term1" | "term2" | "term3" | "annual",
  flnRecords: FLNPhaseRecord[],
): IncompleteStudentSummary[] {
  const active = getActiveSubjects(classConfig);
  const result: IncompleteStudentSummary[] = [];
  for (const s of students) {
    const missing: string[] = [];
    if (term === "annual") {
      for (const sub of active) {
        if (calculateSubjectAnnualMark(s, sub.name) == null) {
          missing.push(sub.name);
        }
      }
    } else {
      const termMarks = getStudentTermMarks(s, term);
      for (const sub of active) {
        if (termMarks[sub.name] == null) missing.push(sub.name);
      }
    }
    for (const subject of ["bangla", "math", "english"] as const) {
      const skills = getFLSkills(subject);
      let hasAnyFln = false;
      for (const phase of ["baseline", "midline", "endline"] as const) {
        const rec = flnRecords.find(
          (r) =>
            r.studentId === s.id && r.subject === subject && r.phase === phase,
        );
        if (rec && rec.scores) {
          for (const skill of skills) {
            if (rec.scores[skill.key] != null) hasAnyFln = true;
          }
        }
      }
      if (!hasAnyFln) missing.push(`${subject} FLN`);
    }
    if (missing.length > 0) {
      result.push({ id: s.id, name: s.name, roll: s.roll, missing });
    }
  }
  return result;
}

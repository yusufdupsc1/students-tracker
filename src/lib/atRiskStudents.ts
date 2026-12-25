import { NCTB_2026_ATTENDANCE_MIN_PERCENT } from "./assessmentSplit";
import { computeStudentAttendanceRate } from "./attendance";
import { calculateAverage, calculateResult } from "./calculations";
import { toBn } from "./numerals";
import type {
  AttendanceRecord,
  ClassConfig,
  GradingScaleRow,
  Student,
  TermKey,
} from "../types";

export interface AtRiskStudentItem {
  readonly student: Student;
  readonly className: string;
  readonly attendancePct: number | null;
  readonly avgPct: number;
  readonly lowAttendance: boolean;
  readonly academicFail: boolean;
}

export interface FindAtRiskParams {
  readonly students: readonly Student[];
  readonly classes: readonly ClassConfig[];
  readonly scale: GradingScaleRow[];
  readonly attendanceRecords: readonly AttendanceRecord[];
  readonly term?: TermKey;
}

/**
 * Identifies students needing immediate teacher/guardian outreach under NCTB 2026
 * guidelines: attendance < 85% and/or academic failure. Sorted by highest urgency first.
 */
export function findAtRiskStudents({
  students,
  classes,
  scale,
  attendanceRecords,
  term = "term1",
}: FindAtRiskParams): AtRiskStudentItem[] {
  const classMap = new Map<number, ClassConfig>();
  for (const c of classes) classMap.set(c.id, c);

  const recordsByStudent = new Map<string, AttendanceRecord[]>();
  for (const r of attendanceRecords) {
    const list = recordsByStudent.get(r.studentId);
    if (list) list.push(r);
    else recordsByStudent.set(r.studentId, [r]);
  }

  const flagged: AtRiskStudentItem[] = [];
  for (const student of students) {
    const cc = classMap.get(student.classId);
    if (!cc) continue;

    const stRecords = recordsByStudent.get(student.id) ?? [];
    const attPct = computeStudentAttendanceRate(student, stRecords).pct;
    const lowAttendance =
      attPct != null && attPct < NCTB_2026_ATTENDANCE_MIN_PERCENT;

    const result =
      scale.length > 0
        ? calculateResult(student, cc, scale, term)
        : "Incomplete";
    const academicFail = result === "Fail";

    if (!lowAttendance && !academicFail) continue;

    const avgPct = calculateAverage(student, cc, term);
    flagged.push({
      student,
      className: cc.name,
      attendancePct: attPct,
      avgPct,
      lowAttendance,
      academicFail,
    });
  }

  return flagged.sort((a, b) => {
    const aScore = (a.lowAttendance ? 1 : 0) + (a.academicFail ? 1 : 0);
    const bScore = (b.lowAttendance ? 1 : 0) + (b.academicFail ? 1 : 0);
    if (bScore !== aScore) return bScore - aScore;
    const aAtt = a.attendancePct ?? 100;
    const bAtt = b.attendancePct ?? 100;
    if (aAtt !== bAtt) return aAtt - bAtt;
    return a.avgPct - b.avgPct;
  });
}

/**
 * Builds a polite, concise Bengali WhatsApp outreach message for a guardian.
 */
export function buildGuardianFollowupMessage({
  student,
  className,
  schoolName,
  attendancePct,
  academicFail,
}: {
  readonly student: Student;
  readonly className: string;
  readonly schoolName?: string | undefined;
  readonly attendancePct: number | null;
  readonly academicFail: boolean;
}): string {
  const school = schoolName || "সরকারি প্রাথমিক বিদ্যালয়";
  const reasons: string[] = [];
  if (
    attendancePct != null &&
    attendancePct < NCTB_2026_ATTENDANCE_MIN_PERCENT
  ) {
    reasons.push(`উপস্থিতি ${toBn(attendancePct)}% (ন্যূনতম ৮৫% প্রয়োজন)`);
  }
  if (academicFail) {
    reasons.push("পড়াশোনায় অতিরিক্ত সহায়তা প্রয়োজন");
  }
  const detail = reasons.length > 0 ? reasons.join(" এবং ") : "নিয়মিত খোঁজখবর";
  return (
    `আসসালামু আলাইকুম। ${school} থেকে বলছি।\n` +
    `আপনার সন্তান ${student.name} (${className}, রোল ${toBn(student.roll)})-এর ${detail}।\n` +
    `অনুগ্রহ করে নিয়মিত বিদ্যালয়ে উপস্থিতি ও পড়াশোনায় সহযোগিতা করুন। ধন্যবাদ।`
  );
}

import { toBn } from "./numerals";
import type { AttendanceRecord, ClassConfig, Student } from "../types";

export interface AbsenteeOutreachItem {
  readonly student: Student;
  readonly className: string;
  readonly date: string;
  readonly consecutiveAbsentDays: number;
}

/**
 * Counts how many consecutive recorded school days up to `targetDate` a student was marked `absent`.
 */
export function computeConsecutiveAbsentDays(
  records: readonly AttendanceRecord[],
  targetDate: string,
): number {
  const upToDate = records
    .filter((r) => r.date <= targetDate)
    .sort((a, b) => b.date.localeCompare(a.date));

  let streak = 0;
  for (const rec of upToDate) {
    if (rec.status === "absent") streak += 1;
    else break;
  }
  return streak;
}

/**
 * Returns students marked `absent` on `targetDate`, sorted by highest consecutive absence streak first.
 */
export function findAbsenteesForDate({
  students,
  classes,
  attendanceRecords,
  targetDate,
}: {
  readonly students: readonly Student[];
  readonly classes: readonly ClassConfig[];
  readonly attendanceRecords: readonly AttendanceRecord[];
  readonly targetDate: string;
}): AbsenteeOutreachItem[] {
  const classMap = new Map<number, string>();
  for (const c of classes) classMap.set(c.id, c.name);

  const studentMap = new Map<string, Student>();
  for (const s of students) studentMap.set(s.id, s);

  const byStudent = new Map<string, AttendanceRecord[]>();
  const absentTodayIds = new Set<string>();

  for (const r of attendanceRecords) {
    const list = byStudent.get(r.studentId);
    if (list) list.push(r);
    else byStudent.set(r.studentId, [r]);
    if (r.date === targetDate && r.status === "absent") {
      absentTodayIds.add(r.studentId);
    }
  }

  const items: AbsenteeOutreachItem[] = [];
  for (const studentId of absentTodayIds) {
    const student = studentMap.get(studentId);
    if (!student) continue;
    const records = byStudent.get(studentId) ?? [];
    items.push({
      student,
      className:
        classMap.get(student.classId) ?? `শ্রেণি ${toBn(student.classId)}`,
      date: targetDate,
      consecutiveAbsentDays: computeConsecutiveAbsentDays(records, targetDate),
    });
  }

  return items.sort((a, b) => {
    if (b.consecutiveAbsentDays !== a.consecutiveAbsentDays) {
      return b.consecutiveAbsentDays - a.consecutiveAbsentDays;
    }
    if (a.student.classId !== b.student.classId) {
      return a.student.classId - b.student.classId;
    }
    return a.student.roll - b.student.roll;
  });
}

/**
 * Builds a polite, concise Bengali absence follow-up message for WhatsApp or SMS.
 */
export function buildAbsenteeNoticeMessage({
  student,
  className,
  schoolName,
  date,
  consecutiveAbsentDays,
}: {
  readonly student: Student;
  readonly className: string;
  readonly schoolName?: string | undefined;
  readonly date: string;
  readonly consecutiveAbsentDays: number;
}): string {
  const school = schoolName || "সরকারি প্রাথমিক বিদ্যালয়";
  const streakNote =
    consecutiveAbsentDays >= 2
      ? ` (টানা ${toBn(consecutiveAbsentDays)} দিন)`
      : "";
  return (
    `আসসালামু আলাইকুম। ${school} থেকে বলছি।\n` +
    `আজ (${toBn(date)}) আপনার সন্তান ${student.name} (${className}, রোল ${toBn(student.roll)}) বিদ্যালয়ে অনুপস্থিত${streakNote}।\n` +
    `অনুগ্রহ করে অনুপস্থিতির কারণ জানাবেন এবং আগামীকাল নিয়মিত পাঠাবেন। ধন্যবাদ।`
  );
}

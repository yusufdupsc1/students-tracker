import { db } from "../db/schema";
import {
  formatIsoDateDhaka,
  generateUuidV7,
  getMaxAllowedAttendanceDate,
  makeAttendanceRecordId,
  parseIsoDate,
  validateAttendanceRecord,
} from "../domain";
import { SCHOOL_ID } from "./schoolScope";
import type { AttendanceRecord, AttendanceStatus, Student } from "../types";

export function getTodayIsoDate(now = new Date()): string {
  return formatIsoDateDhaka(now);
}

export function makeAttendanceId(studentId: string, date: string): string {
  return makeAttendanceRecordId(studentId, date);
}

export interface SaveClassAttendanceParams {
  classId: number;
  date: string;
  statuses: Record<string, AttendanceStatus | undefined>;
  schoolId?: string;
}

/**
 * Persists attendance for a class and date using deterministic `${studentId}_${date}` keys
 * and the &[studentId+date] compound index so repeated saves overwrite without duplicates.
 */
export async function saveClassAttendance({
  classId,
  date,
  statuses,
  schoolId,
}: SaveClassAttendanceParams): Promise<AttendanceRecord[]> {
  const dateRes = parseIsoDate(date, "date");
  if (!dateRes.ok) {
    throw new Error(dateRes.error.messageBn);
  }
  const todayIso = getMaxAllowedAttendanceDate();
  if (dateRes.value > todayIso) {
    throw new Error("ভবিষ্যতের তারিখে হাজিরা দেওয়া যাবে না");
  }

  const effectiveSchoolId = schoolId || SCHOOL_ID;
  const nowIso = new Date().toISOString();
  const records: AttendanceRecord[] = [];

  for (const [studentId, status] of Object.entries(statuses)) {
    if (!status) continue;
    const candidate: AttendanceRecord = {
      id: makeAttendanceId(studentId, date),
      schoolId: effectiveSchoolId,
      studentId,
      classId,
      date,
      status,
      updatedAt: nowIso,
    };
    const res = validateAttendanceRecord(candidate, todayIso);
    if (!res.ok) {
      throw new Error(res.error.messageBn);
    }
    records.push(candidate);
  }

  if (records.length === 0) {
    throw new Error("কমপক্ষে একজন শিক্ষার্থীর উপস্থিতি নির্বাচন করুন");
  }

  await db.transaction("rw", [db.attendance, db.students], async () => {
    const versionedRecords: AttendanceRecord[] = [];
    for (const rec of records) {
      const existingAtt =
        (await db.attendance
          .where("[schoolId+studentId+date]")
          .equals([effectiveSchoolId, rec.studentId, rec.date])
          .first()) ?? (await db.attendance.get(rec.id));
      versionedRecords.push({
        ...rec,
        id: existingAtt?.id ?? generateUuidV7(),
        version: existingAtt ? (existingAtt.version ?? 1) + 1 : 1,
        updatedAt: nowIso,
      });
    }
    await db.attendance.bulkPut(versionedRecords);
    records.splice(0, records.length, ...versionedRecords);

    // Recompute each affected student's cumulative attendance % from daily logs
    // so ReportCard, StudentSearch, ClassRoster, and Analytics stay synced.
    const classLogs = (
      await db.attendance.where("classId").equals(classId).toArray()
    ).filter((r) => r.schoolId === effectiveSchoolId);
    const byStudent = new Map<string, { present: number; total: number }>();
    for (const log of classLogs) {
      const curr = byStudent.get(log.studentId) ?? { present: 0, total: 0 };
      curr.total++;
      if (log.status === "present") curr.present++;
      byStudent.set(log.studentId, curr);
    }

    for (const rec of records) {
      const stats = byStudent.get(rec.studentId);
      if (!stats || stats.total === 0) continue;
      const pct = Math.round((stats.present / stats.total) * 1000) / 10;
      const existingStudent = await db.students.get(rec.studentId);
      if (existingStudent) {
        await db.students.put({
          ...existingStudent,
          attendance: pct,
          version: (existingStudent.version ?? 1) + 1,
          updatedAt: nowIso,
        });
      }
    }
  });

  return records;
}

export interface StudentAttendanceSummary {
  pct: number | null;
  presentDays: number;
  absentDays: number;
  leaveDays: number;
  totalDays: number;
  latestStatus?: AttendanceStatus | undefined;
  latestDate?: string | undefined;
}

/**
 * Computes a student's live attendance percentage and daily breakdown from
 * `db.attendance` logs, falling back to `student.attendance` when no daily logs exist.
 */
export function computeStudentAttendanceRate(
  student: Pick<Student, "id" | "attendance">,
  attendanceRecords?: AttendanceRecord[],
): StudentAttendanceSummary {
  let presentDays = 0;
  let absentDays = 0;
  let leaveDays = 0;
  let latestStatus: AttendanceStatus | undefined;
  let latestDate: string | undefined;

  for (const r of attendanceRecords ?? []) {
    if (r.studentId !== student.id) continue;
    if (r.status === "present") presentDays++;
    else if (r.status === "absent") absentDays++;
    else if (r.status === "leave") leaveDays++;

    if (!latestDate || r.date >= latestDate) {
      latestDate = r.date;
      latestStatus = r.status;
    }
  }

  const totalDays = presentDays + absentDays + leaveDays;
  if (totalDays > 0) {
    return {
      pct: Math.round((presentDays / totalDays) * 1000) / 10,
      presentDays,
      absentDays,
      leaveDays,
      totalDays,
      latestStatus,
      latestDate,
    };
  }

  const fallback =
    student.attendance != null &&
    Number.isFinite(student.attendance) &&
    student.attendance >= 0 &&
    student.attendance <= 100
      ? Math.round(student.attendance * 10) / 10
      : null;

  return {
    pct: fallback,
    presentDays: 0,
    absentDays: 0,
    leaveDays: 0,
    totalDays: 0,
  };
}

export interface ClassDailyAttendanceSummary {
  present: number;
  absent: number;
  leave: number;
  unmarked: number;
  total: number;
  recorded: number;
  todayPct: number | null;
  cumulativePct: number | null;
}

/**
 * Summarizes daily attendance for a given class & date alongside its cumulative rate.
 */
export function computeClassDailyAttendanceSummary(
  students: Pick<Student, "id" | "attendance">[],
  attendanceRecords?: AttendanceRecord[],
  date = getTodayIsoDate(),
): ClassDailyAttendanceSummary {
  const studentSet = new Set(students.map((s) => s.id));
  const dailyStatuses: Record<string, AttendanceStatus | undefined> = {};
  let cumSum = 0;
  let cumCount = 0;

  for (const r of attendanceRecords ?? []) {
    if (r.date === date && studentSet.has(r.studentId)) {
      dailyStatuses[r.studentId] = r.status;
    }
  }

  for (const s of students) {
    const rate = computeStudentAttendanceRate(s, attendanceRecords);
    if (rate.pct != null) {
      cumSum += rate.pct;
      cumCount++;
    }
  }

  const base = summarizeAttendance(students, dailyStatuses);
  const recorded = base.present + base.absent + base.leave;
  const todayPct =
    recorded > 0 ? Math.round((base.present / recorded) * 1000) / 10 : null;
  const cumulativePct =
    cumCount > 0 ? Math.round((cumSum / cumCount) * 10) / 10 : null;

  return {
    ...base,
    recorded,
    todayPct,
    cumulativePct,
  };
}

export interface AttendanceSummary {
  present: number;
  absent: number;
  leave: number;
  unmarked: number;
  total: number;
}

export function summarizeAttendance(
  students: Pick<Student, "id">[],
  statuses: Record<string, AttendanceStatus | undefined>,
): AttendanceSummary {
  let present = 0;
  let absent = 0;
  let leave = 0;
  let unmarked = 0;

  for (const s of students) {
    const st = statuses[s.id];
    if (st === "present") present++;
    else if (st === "absent") absent++;
    else if (st === "leave") leave++;
    else unmarked++;
  }

  return {
    present,
    absent,
    leave,
    unmarked,
    total: students.length,
  };
}

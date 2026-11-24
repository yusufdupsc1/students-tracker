import { db } from "../db/schema";
import { SCHOOL_ID } from "./schoolScope";
import type { AttendanceRecord, AttendanceStatus, Student } from "../types";

export function getTodayIsoDate(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function makeAttendanceId(studentId: string, date: string): string {
  return `${studentId}_${date}`;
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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("সঠিক তারিখ (YYYY-MM-DD) দিন");
  }

  const effectiveSchoolId = schoolId || SCHOOL_ID;
  const nowIso = new Date().toISOString();
  const records: AttendanceRecord[] = [];

  for (const [studentId, status] of Object.entries(statuses)) {
    if (!status) continue;
    records.push({
      id: makeAttendanceId(studentId, date),
      schoolId: effectiveSchoolId,
      studentId,
      classId,
      date,
      status,
      updatedAt: nowIso,
    });
  }

  if (records.length === 0) {
    throw new Error("কমপক্ষে একজন শিক্ষার্থীর উপস্থিতি নির্বাচন করুন");
  }

  await db.transaction("rw", db.attendance, async () => {
    await db.attendance.bulkPut(records);
  });

  return records;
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

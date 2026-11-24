import { useLiveQuery } from "dexie-react-hooks";
import type { Actor } from "../auth/policy";
import { db } from "../db/schema";
import {
  saveClassAttendanceAuthorized,
  updateStudentAttendancePctAuthorized,
} from "../services";
import type { AttendanceRecord, AttendanceStatus } from "../types";

/**
 * Live attendance records query hook, optionally passing through preloaded records.
 */
export function useAttendanceRecords(
  preloaded?: AttendanceRecord[],
): AttendanceRecord[] | undefined {
  return useLiveQuery(
    () => (preloaded ? Promise.resolve(preloaded) : db.attendance.toArray()),
    [preloaded],
  );
}

/**
 * Class attendance register query & save hook for AttendanceWidget.
 */
export function useClassAttendanceRegister(classId: number, date: string) {
  const savedRecords = useLiveQuery(
    () =>
      db.attendance.where("[classId+date]").equals([classId, date]).toArray(),
    [classId, date],
  );
  const classAllRecords = useLiveQuery(
    () => db.attendance.where("classId").equals(classId).toArray(),
    [classId],
  );

  const saveDailyAttendance = (
    actor: Actor,
    input: {
      classId: number;
      date: string;
      statuses: Record<string, AttendanceStatus | undefined>;
    },
  ) => saveClassAttendanceAuthorized(actor, input);

  return { savedRecords, classAllRecords, saveDailyAttendance };
}

/**
 * Quick attendance percentage updater action hook.
 */
export function useQuickAttendanceUpdater() {
  return (actor: Actor, studentId: string, pct: number) =>
    updateStudentAttendancePctAuthorized(actor, studentId, pct);
}

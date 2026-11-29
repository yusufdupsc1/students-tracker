import { db } from "../db/schema";
import { assertCan, type Actor } from "../auth/policy";
import {
  saveClassAttendance,
  type SaveClassAttendanceParams,
} from "../lib/attendance";
import { appendAuditEntry } from "../repositories/auditRepo";
import { createScopedRepositories } from "../repositories/scopedRepo";
import type { AttendanceRecord } from "../types";

export async function listAttendance(
  actor: Actor,
  classId?: number,
): Promise<AttendanceRecord[]> {
  assertCan(actor, "read", {
    type: "attendance",
    schoolId: actor.scope.schoolId,
    classId,
  });
  const repo = createScopedRepositories(actor.scope);
  return classId !== undefined
    ? repo.attendance.listByClass(classId)
    : repo.attendance.list();
}

export const listAttendanceAuthorized = listAttendance;

export async function takeAttendance(
  actor: Actor,
  params: Omit<SaveClassAttendanceParams, "schoolId">,
): Promise<AttendanceRecord[]> {
  assertCan(actor, "create", {
    type: "attendance",
    schoolId: actor.scope.schoolId,
    classId: params.classId,
    resourceId: `${params.classId}_${params.date}`,
  });

  let saved!: AttendanceRecord[];
  await db.transaction(
    "rw",
    [db.attendance, db.students, db.auditLogs],
    async () => {
      saved = await saveClassAttendance({
        ...params,
        schoolId: actor.scope.schoolId,
      });

      await appendAuditEntry({
        actor,
        action: "create",
        resourceType: "attendance",
        resourceId: `${params.classId}_${params.date}`,
        classId: params.classId,
        before: null,
        after: {
          date: params.date,
          count: saved.length,
          statuses: saved.map((r) => ({ id: r.id, status: r.status })),
        },
      });
    },
  );

  return saved;
}

export const saveClassAttendanceAuthorized = takeAttendance;

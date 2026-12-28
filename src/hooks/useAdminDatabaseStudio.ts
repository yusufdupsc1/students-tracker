import { useCallback } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import type { Actor } from "../auth/policy";
import { db } from "../db/schema";
import {
  adminBulkDeleteRecords,
  adminClearStudentTermMarks,
  adminUpdateStudentFields,
  type AdminStudioTable,
  type StudentQuickPatch,
  type TermResetScope,
} from "../services/adminDatabaseService";

/**
 * Live data and mutation hook backing the Admin Database Studio organism.
 */
export function useAdminDatabaseStudio(actor: Actor | null | undefined) {
  const schoolId = actor?.scope.schoolId ?? "";

  const students = useLiveQuery(
    () =>
      schoolId
        ? db.students
            .where("schoolId")
            .equals(schoolId)
            .toArray()
            .then((rows) =>
              rows.sort((a, b) =>
                a.classId !== b.classId
                  ? a.classId - b.classId
                  : a.roll - b.roll,
              ),
            )
        : [],
    [schoolId],
  );

  const attendance = useLiveQuery(
    () =>
      schoolId
        ? db.attendance
            .where("schoolId")
            .equals(schoolId)
            .toArray()
            .then((rows) => rows.sort((a, b) => b.date.localeCompare(a.date)))
        : [],
    [schoolId],
  );

  const flnPhases = useLiveQuery(
    () =>
      schoolId ? db.flnPhases.where("schoolId").equals(schoolId).toArray() : [],
    [schoolId],
  );

  const mtrRecords = useLiveQuery(
    () =>
      schoolId
        ? db.mtrRecords.where("schoolId").equals(schoolId).toArray()
        : [],
    [schoolId],
  );

  const updateStudent = useCallback(
    (studentId: string, patch: StudentQuickPatch) =>
      adminUpdateStudentFields(actor, studentId, patch),
    [actor],
  );

  const clearStudentTerms = useCallback(
    (studentIds: readonly string[], termScope: TermResetScope) =>
      adminClearStudentTermMarks(actor, studentIds, termScope),
    [actor],
  );

  const bulkDelete = useCallback(
    (table: AdminStudioTable, ids: readonly string[]) =>
      adminBulkDeleteRecords(actor, table, ids),
    [actor],
  );

  return {
    students: students ?? [],
    attendance: attendance ?? [],
    flnPhases: flnPhases ?? [],
    mtrRecords: mtrRecords ?? [],
    updateStudent,
    clearStudentTerms,
    bulkDelete,
  };
}

import { db } from "../db/schema";
import { captureSnapshotInTx } from "../db/snapshots";
import { assertCan, type Actor } from "../auth/policy";
import {
  makeCanonicalStudentId,
  parseClassId,
  unwrapResult,
  validateMarkValue,
  validateRollUniqueInClass,
  validateStudentClassInSchool,
  validateStudentRecord,
} from "../domain";
import { appendAuditEntry } from "../repositories/auditRepo";
import { createScopedRepositories } from "../repositories/scopedRepo";
import type { Student } from "../types";

export interface StudentMutationCascades {
  readonly mtrCount: number;
  readonly flnCount: number;
  readonly attendanceCount: number;
}

export interface DeleteStudentResult {
  readonly deleted: Student | null;
  readonly snapshotId?: number;
  readonly cascades: StudentMutationCascades;
}

export async function listStudents(actor: Actor): Promise<Student[]> {
  assertCan(actor, "read", { type: "student", schoolId: actor.scope.schoolId });
  const repo = createScopedRepositories(actor.scope);
  return repo.students.list();
}

export const listStudentsAuthorized = listStudents;

export async function saveStudent(
  actor: Actor,
  student: Student,
  opts?: { previousId?: string; expectedVersion?: number },
): Promise<Student> {
  const effectiveSchoolId = student.schoolId || actor.scope.schoolId;
  // Pre-transaction auth check on target resource before touching IndexedDB.
  assertCan(actor, "update", {
    type: "student",
    schoolId: effectiveSchoolId,
    classId: student.classId,
    resourceId: student.id,
  });

  const candidate: Student = {
    ...student,
    schoolId: effectiveSchoolId,
  };
  unwrapResult(validateStudentRecord(candidate), "studentService.save");

  const repo = createScopedRepositories(actor.scope);
  const lookupId = opts?.previousId ?? candidate.id;

  let savedStudent!: Student;
  await db.transaction(
    "rw",
    [
      db.classes,
      db.students,
      db.mtrRecords,
      db.flnPhases,
      db.attendance,
      db.auditLogs,
    ],
    async () => {
      const existing = await db.students.get(lookupId);
      const action = existing ? "update" : "create";
      assertCan(actor, action, {
        type: "student",
        schoolId: effectiveSchoolId,
        classId: candidate.classId,
        resourceId: candidate.id,
      });

      if (existing) {
        assertCan(actor, "update", {
          type: "student",
          schoolId: existing.schoolId,
          classId: existing.classId,
          resourceId: existing.id,
        });
      }

      const classesInSchool = await repo.classes.list();
      if (classesInSchool.length > 0) {
        unwrapResult(
          validateStudentClassInSchool(candidate, classesInSchool),
          "studentService.save",
        );
      }

      const peers = await repo.students.listByClass(candidate.classId);
      unwrapResult(
        validateRollUniqueInClass(
          {
            id: lookupId,
            schoolId: candidate.schoolId,
            classId: candidate.classId,
            roll: candidate.roll,
          },
          peers,
        ),
        "studentService.save",
      );

      let beforeForAudit: unknown = existing ?? null;
      if (existing && lookupId !== candidate.id) {
        const res = await repo.students.cascadeMigrateStudentId({
          previousId: lookupId,
          candidate,
          expectedVersion: opts?.expectedVersion ?? student.version,
        });
        savedStudent = res.saved;
        beforeForAudit = { ...res.before, cascades: res.cascades };
      } else {
        const res = await repo.students.putWithOcc(
          candidate,
          opts?.expectedVersion ?? (existing ? student.version : undefined),
        );
        savedStudent = res.saved;
        beforeForAudit = res.before ?? null;
      }

      await appendAuditEntry({
        actor,
        action,
        resourceType: "student",
        resourceId: savedStudent.id,
        classId: savedStudent.classId,
        before: beforeForAudit,
        after: savedStudent,
      });
    },
  );

  return savedStudent;
}

export const saveStudentAuthorized = saveStudent;

export async function changeStudentRoll(
  actor: Actor,
  params: { studentId: string; newRoll: number; expectedVersion?: number },
): Promise<Student> {
  const repo = createScopedRepositories(actor.scope);
  const existing = await repo.students.get(params.studentId);
  if (!existing) {
    assertCan(actor, "update", {
      type: "student",
      schoolId: actor.scope.schoolId,
      resourceId: params.studentId,
    });
    throw new Error("শিক্ষার্থী পাওয়া যায়নি");
  }
  const classRes = unwrapResult(
    parseClassId(existing.classId),
    "studentService.changeRoll",
  );
  const newId = makeCanonicalStudentId(classRes, params.newRoll);
  return saveStudent(
    actor,
    {
      ...existing,
      id: newId,
      roll: params.newRoll,
    },
    {
      previousId: existing.id,
      expectedVersion: params.expectedVersion ?? existing.version,
    },
  );
}

export async function changeStudentClass(
  actor: Actor,
  params: {
    studentId: string;
    targetClassId: number;
    targetRoll?: number;
    expectedVersion?: number;
  },
): Promise<Student> {
  const repo = createScopedRepositories(actor.scope);
  const existing = await repo.students.get(params.studentId);
  if (!existing) {
    assertCan(actor, "update", {
      type: "student",
      schoolId: actor.scope.schoolId,
      classId: params.targetClassId,
      resourceId: params.studentId,
    });
    throw new Error("শিক্ষার্থী পাওয়া যায়নি");
  }
  const roll = params.targetRoll ?? existing.roll;
  const classRes = unwrapResult(
    parseClassId(params.targetClassId),
    "studentService.changeClass",
  );
  const newId = makeCanonicalStudentId(classRes, roll);
  return saveStudent(
    actor,
    {
      ...existing,
      id: newId,
      classId: params.targetClassId,
      roll,
    },
    {
      previousId: existing.id,
      expectedVersion: params.expectedVersion ?? existing.version,
    },
  );
}

export async function deleteStudent(
  actor: Actor,
  studentId: string,
  opts?: { expectedVersion?: number; captureUndoSnapshot?: boolean },
): Promise<DeleteStudentResult> {
  // Fail-fast role/school check before opening the write transaction.
  assertCan(actor, "delete", {
    type: "student",
    schoolId: actor.scope.schoolId,
    resourceId: studentId,
  });

  const repo = createScopedRepositories(actor.scope);
  let result: DeleteStudentResult = {
    deleted: null,
    cascades: { mtrCount: 0, flnCount: 0, attendanceCount: 0 },
  };

  await db.transaction(
    "rw",
    [
      db.school,
      db.gradingScale,
      db.classes,
      db.students,
      db.mtrRecords,
      db.flnPhases,
      db.attendance,
      db.snapshots,
      db.auditLogs,
    ],
    async () => {
      const existing = await repo.students.get(studentId);
      if (!existing) {
        if (opts?.expectedVersion !== undefined && opts.expectedVersion >= 1) {
          await repo.students.cascadeDeleteWithRelations(
            studentId,
            opts.expectedVersion,
          );
        }
        return;
      }

      assertCan(actor, "delete", {
        type: "student",
        schoolId: existing.schoolId,
        classId: existing.classId,
        resourceId: existing.id,
      });

      let snapshotId: number | undefined;
      if (opts?.captureUndoSnapshot) {
        snapshotId = await captureSnapshotInTx(
          `শিক্ষার্থী মুছে ফেলার আগে: ${existing.name} (রোল ${existing.roll})`,
          existing.schoolId ?? actor.scope.schoolId,
        );
      }

      const deletedOutcome = await repo.students.cascadeDeleteWithRelations(
        studentId,
        opts?.expectedVersion,
      );
      if (!deletedOutcome) return;

      await appendAuditEntry({
        actor,
        action: "delete",
        resourceType: "student",
        resourceId: deletedOutcome.deleted.id,
        classId: deletedOutcome.deleted.classId,
        before: {
          ...deletedOutcome.deleted,
          cascades: deletedOutcome.cascades,
        },
        after: null,
      });

      result = {
        deleted: deletedOutcome.deleted,
        snapshotId,
        cascades: deletedOutcome.cascades,
      };
    },
  );

  return result;
}

export const deleteStudentAuthorized = deleteStudent;

export async function updateStudentAttendancePct(
  actor: Actor,
  studentId: string,
  pct: number,
  opts?: { expectedVersion?: number },
): Promise<Student> {
  // Pre-tx fast role guard using an assigned class (if scoped) so viewer/unauthenticated fails immediately.
  assertCan(actor, "update", {
    type: "attendance",
    schoolId: actor.scope.schoolId,
    classId:
      actor.scope.classIds === "all" ? undefined : actor.scope.classIds[0],
    resourceId: studentId,
  });

  const rounded = Math.round(pct * 10) / 10;
  const check = validateMarkValue(rounded, 100, "উপস্থিতি %");
  if (!check.ok || check.value === null) {
    throw new Error(check.ok ? "সঠিক উপস্থিতি % দিন" : check.error.messageBn);
  }
  const attendanceValue = check.value;

  const repo = createScopedRepositories(actor.scope);
  let savedStudent!: Student;

  await db.transaction("rw", [db.students, db.auditLogs], async () => {
    const existing = await repo.students.get(studentId);
    if (!existing) {
      throw new Error("শিক্ষার্থী পাওয়া যায়নি");
    }

    assertCan(actor, "update", {
      type: "attendance",
      schoolId: existing.schoolId,
      classId: existing.classId,
      resourceId: existing.id,
    });

    const { saved, before } = await repo.students.putWithOcc(
      { ...existing, attendance: attendanceValue },
      opts?.expectedVersion,
    );
    savedStudent = saved;

    await appendAuditEntry({
      actor,
      action: "update",
      resourceType: "attendance",
      resourceId: existing.id,
      classId: existing.classId,
      before: before ? { attendance: before.attendance } : null,
      after: { attendance: saved.attendance },
    });
  });

  return savedStudent;
}

export const updateStudentAttendancePctAuthorized = updateStudentAttendancePct;

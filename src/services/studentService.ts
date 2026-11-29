import { db } from "../db/schema";
import { assertCan, type Actor } from "../auth/policy";
import {
  unwrapResult,
  validateMarkValue,
  validateRollUniqueInClass,
  validateStudentClassInSchool,
  validateStudentRecord,
} from "../domain";
import { appendAuditEntry } from "../repositories/auditRepo";
import { createScopedRepositories } from "../repositories/scopedRepo";
import type { Student } from "../types";

export async function listStudentsAuthorized(actor: Actor): Promise<Student[]> {
  assertCan(actor, "read", { type: "student", schoolId: actor.scope.schoolId });
  const repo = createScopedRepositories(actor.scope);
  return repo.students.list();
}

export async function saveStudentAuthorized(
  actor: Actor,
  student: Student,
  opts?: { previousId?: string },
): Promise<Student> {
  const effectiveSchoolId = student.schoolId || actor.scope.schoolId;
  const repo = createScopedRepositories(actor.scope);

  const existing = await db.students.get(opts?.previousId ?? student.id);
  const action = existing ? "update" : "create";
  assertCan(actor, action, {
    type: "student",
    schoolId: effectiveSchoolId,
    classId: student.classId,
    resourceId: student.id,
  });

  if (existing && existing.classId !== student.classId) {
    assertCan(actor, "update", {
      type: "student",
      schoolId: effectiveSchoolId,
      classId: existing.classId,
      resourceId: existing.id,
    });
  }

  const candidate: Student = {
    ...student,
    schoolId: effectiveSchoolId,
  };
  unwrapResult(validateStudentRecord(candidate), "studentService.save");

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
        id: opts?.previousId ?? candidate.id,
        schoolId: candidate.schoolId,
        classId: candidate.classId,
        roll: candidate.roll,
      },
      peers,
    ),
    "studentService.save",
  );

  await db.transaction(
    "rw",
    [db.students, db.mtrRecords, db.flnPhases, db.attendance, db.auditLogs],
    async () => {
      if (opts?.previousId && opts.previousId !== candidate.id) {
        await repo.students.deleteWithRelations(opts.previousId);
      }
      await repo.students.put(candidate);
      await appendAuditEntry({
        actor,
        action,
        resourceType: "student",
        resourceId: candidate.id,
        classId: candidate.classId,
        before: existing ?? null,
        after: candidate,
      });
    },
  );

  return candidate;
}

export async function deleteStudentAuthorized(
  actor: Actor,
  studentId: string,
): Promise<void> {
  const repo = createScopedRepositories(actor.scope);
  const existing = await repo.students.get(studentId);
  if (!existing) {
    assertCan(actor, "delete", {
      type: "student",
      schoolId: actor.scope.schoolId,
      resourceId: studentId,
    });
    return;
  }

  assertCan(actor, "delete", {
    type: "student",
    schoolId: existing.schoolId,
    classId: existing.classId,
    resourceId: existing.id,
  });

  await db.transaction(
    "rw",
    [db.students, db.mtrRecords, db.flnPhases, db.attendance, db.auditLogs],
    async () => {
      await repo.students.deleteWithRelations(studentId);
      await appendAuditEntry({
        actor,
        action: "delete",
        resourceType: "student",
        resourceId: existing.id,
        classId: existing.classId,
        before: existing,
        after: null,
      });
    },
  );
}

export async function updateStudentAttendancePctAuthorized(
  actor: Actor,
  studentId: string,
  pct: number,
): Promise<Student> {
  const repo = createScopedRepositories(actor.scope);
  const existing = await repo.students.get(studentId);
  if (!existing) {
    assertCan(actor, "update", {
      type: "attendance",
      schoolId: actor.scope.schoolId,
      resourceId: studentId,
    });
    throw new Error("শিক্ষার্থী পাওয়া যায়নি");
  }

  assertCan(actor, "update", {
    type: "attendance",
    schoolId: existing.schoolId,
    classId: existing.classId,
    resourceId: existing.id,
  });

  const rounded = Math.round(pct * 10) / 10;
  const check = validateMarkValue(rounded, 100, "উপস্থিতি %");
  if (!check.ok || check.value === null) {
    throw new Error(check.ok ? "সঠিক উপস্থিতি % দিন" : check.error.messageBn);
  }

  const next: Student = { ...existing, attendance: check.value };
  await db.transaction("rw", [db.students, db.auditLogs], async () => {
    await repo.students.put(next);
    await appendAuditEntry({
      actor,
      action: "update",
      resourceType: "attendance",
      resourceId: existing.id,
      classId: existing.classId,
      before: { attendance: existing.attendance },
      after: { attendance: next.attendance },
    });
  });
  return next;
}

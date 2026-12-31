import { db } from "../db/schema";
import { captureSnapshotInTx } from "../db/snapshots";
import { assertCan, type Actor } from "../auth/policy";
import {
  generateUuidV7,
  isUuid,
  makeCanonicalStudentId,
  parseClassId,
  unwrapResult,
  validateMarkValue,
  validateRollUniqueInClass,
  validateStudentClassInSchool,
  validateStudentRecord,
} from "../domain";
import { appendAuditEntry } from "../repositories/auditRepo";
import { runIdempotentInTx } from "../repositories/idempotencyRepo";
import { enqueueOutboxInTx } from "../repositories/outboxRepo";
import { createScopedRepositories } from "../repositories/scopedRepo";
import { NotFoundError, ValidationError } from "../lib/errors";
import { compressStudentPhotoDataUrl } from "../lib/studentPhoto";
import type { Student } from "../types";
import { runLoggedServiceCall } from "./serviceLogger";

export interface StudentMutationCascades {
  readonly mtrCount: number;
  readonly flnCount: number;
  readonly attendanceCount: number;
}

export interface DeleteStudentResult {
  readonly deleted: Student | null;
  readonly snapshotId?: number | undefined;
  readonly cascades: StudentMutationCascades;
}

export async function listStudents(actor: Actor): Promise<Student[]> {
  return runLoggedServiceCall({
    actor,
    operation: "listStudents",
    meta: { entity: "student" },
    fn: async () => {
      assertCan(actor, "read", {
        type: "student",
        schoolId: actor.scope.schoolId,
      });
      const repo = createScopedRepositories(actor.scope);
      return repo.students.list();
    },
  });
}

export const listStudentsAuthorized = listStudents;

async function persistStudentInTx(params: {
  actor: Actor;
  repo: ReturnType<typeof createScopedRepositories>;
  candidate: Student;
  lookupId: string;
  expectedVersion?: number | undefined;
  existing: Student | undefined;
  opId: string;
}): Promise<Student> {
  const { actor, repo, candidate, lookupId, expectedVersion, existing, opId } =
    params;
  const action = existing ? "update" : "create";
  assertCan(actor, action, {
    type: "student",
    schoolId: candidate.schoolId,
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

  let outStudent: Student;
  let beforeForAudit: unknown = existing ?? null;
  if (
    existing &&
    (lookupId !== candidate.id ||
      existing.roll !== candidate.roll ||
      existing.classId !== candidate.classId)
  ) {
    const res = await repo.students.cascadeMigrateStudentId({
      previousId: lookupId,
      candidate,
      expectedVersion: expectedVersion ?? existing.version,
    });
    outStudent = res.saved;
    beforeForAudit = { ...res.before, cascades: res.cascades };
  } else {
    const res = await repo.students.putWithOcc(
      candidate,
      expectedVersion ?? (existing ? existing.version : undefined),
    );
    outStudent = res.saved;
    beforeForAudit = res.before ?? null;
  }

  await appendAuditEntry({
    actor,
    action,
    resourceType: "student",
    resourceId: outStudent.id,
    classId: outStudent.classId,
    before: beforeForAudit,
    after: outStudent,
  });

  await enqueueOutboxInTx({
    opId,
    actor,
    entity: "student",
    entityId: outStudent.id,
    classId: outStudent.classId,
    operation: "upsert",
    baseVersion: existing?.version,
    baseSnapshot: existing ? { ...existing } : undefined,
    payload: { ...outStudent },
  });

  return outStudent;
}

export async function saveStudent(
  actor: Actor,
  student: Student,
  opts?: {
    previousId?: string | undefined;
    expectedVersion?: number | undefined;
    opId?: string | undefined;
  },
): Promise<Student> {
  return runLoggedServiceCall({
    actor,
    operation: "saveStudent",
    opId: opts?.opId,
    meta: { entity: "student", classId: student.classId },
    fn: async (logMeta) => {
      const effectiveSchoolId = student.schoolId || actor.scope.schoolId;
      const resolvedId = student.id?.trim()
        ? student.id.trim()
        : generateUuidV7();

      assertCan(actor, "update", {
        type: "student",
        schoolId: effectiveSchoolId,
        classId: student.classId,
        resourceId: resolvedId,
      });

      const optimizedPhotoUrl = student.photoUrl
        ? await compressStudentPhotoDataUrl(student.photoUrl)
        : undefined;
      const candidate: Student = {
        ...student,
        id: resolvedId,
        schoolId: effectiveSchoolId,
        ...(optimizedPhotoUrl !== undefined
          ? { photoUrl: optimizedPhotoUrl }
          : { photoUrl: undefined }),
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
          db.processedOps,
          db.syncOutbox,
        ],
        async () => {
          const {
            result,
            replayed,
            opId: resolvedOpId,
          } = await runIdempotentInTx({
            opId: opts?.opId,
            actor,
            operation: "saveStudent",
            payload: {
              candidate,
              previousId: opts?.previousId ?? null,
              expectedVersion: opts?.expectedVersion ?? null,
            },
            fn: async ({ opId }) => {
              const existing = await db.students.get(lookupId);
              return persistStudentInTx({
                actor,
                repo,
                candidate,
                lookupId,
                expectedVersion: opts?.expectedVersion ?? student.version,
                existing,
                opId,
              });
            },
          });
          logMeta.replayed = replayed;
          logMeta.opId = resolvedOpId;
          logMeta.entityId = result.id;
          savedStudent = result;
        },
      );

      return savedStudent;
    },
  });
}

export const saveStudentAuthorized = saveStudent;

export async function changeStudentRoll(
  actor: Actor,
  params: {
    studentId: string;
    newRoll: number;
    expectedVersion?: number | undefined;
    opId?: string | undefined;
  },
): Promise<Student> {
  return runLoggedServiceCall({
    actor,
    operation: "changeStudentRoll",
    opId: params.opId,
    meta: { entity: "student", entityId: params.studentId },
    fn: async (logMeta) => {
      assertCan(actor, "update", {
        type: "student",
        schoolId: actor.scope.schoolId,
        resourceId: params.studentId,
      });

      const repo = createScopedRepositories(actor.scope);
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
          db.processedOps,
          db.syncOutbox,
        ],
        async () => {
          const {
            result,
            replayed,
            opId: resolvedOpId,
          } = await runIdempotentInTx({
            opId: params.opId,
            actor,
            operation: "changeStudentRoll",
            payload: {
              studentId: params.studentId,
              newRoll: params.newRoll,
              expectedVersion: params.expectedVersion ?? null,
            },
            fn: async ({ opId }) => {
              const existing = await repo.students.get(params.studentId);
              if (!existing) {
                throw new NotFoundError({
                  code: "STUDENT_NOT_FOUND",
                  userMessage: {
                    bn: "শিক্ষার্থী পাওয়া যায়নি",
                    en: `Student "${params.studentId}" not found`,
                  },
                  context: { studentId: params.studentId },
                });
              }
              const classRes = unwrapResult(
                parseClassId(existing.classId),
                "studentService.changeRoll",
              );
              const nextId = isUuid(existing.id)
                ? existing.id
                : makeCanonicalStudentId(classRes, params.newRoll);
              const candidate: Student = {
                ...existing,
                id: nextId,
                roll: params.newRoll,
              };
              unwrapResult(
                validateStudentRecord(candidate),
                "studentService.changeRoll",
              );
              return persistStudentInTx({
                actor,
                repo,
                candidate,
                lookupId: existing.id,
                expectedVersion: params.expectedVersion ?? existing.version,
                existing,
                opId,
              });
            },
          });
          logMeta.replayed = replayed;
          logMeta.opId = resolvedOpId;
          savedStudent = result;
        },
      );
      return savedStudent;
    },
  });
}

export async function changeStudentClass(
  actor: Actor,
  params: {
    studentId: string;
    targetClassId: number;
    targetRoll?: number | undefined;
    expectedVersion?: number | undefined;
    opId?: string | undefined;
  },
): Promise<Student> {
  return runLoggedServiceCall({
    actor,
    operation: "changeStudentClass",
    opId: params.opId,
    meta: {
      entity: "student",
      entityId: params.studentId,
      classId: params.targetClassId,
    },
    fn: async (logMeta) => {
      assertCan(actor, "update", {
        type: "student",
        schoolId: actor.scope.schoolId,
        classId: params.targetClassId,
        resourceId: params.studentId,
      });

      const repo = createScopedRepositories(actor.scope);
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
          db.processedOps,
          db.syncOutbox,
        ],
        async () => {
          const {
            result,
            replayed,
            opId: resolvedOpId,
          } = await runIdempotentInTx({
            opId: params.opId,
            actor,
            operation: "changeStudentClass",
            payload: {
              studentId: params.studentId,
              targetClassId: params.targetClassId,
              targetRoll: params.targetRoll ?? null,
              expectedVersion: params.expectedVersion ?? null,
            },
            fn: async ({ opId }) => {
              const existing = await repo.students.get(params.studentId);
              if (!existing) {
                throw new NotFoundError({
                  code: "STUDENT_NOT_FOUND",
                  userMessage: {
                    bn: "শিক্ষার্থী পাওয়া যায়নি",
                    en: `Student "${params.studentId}" not found`,
                  },
                  context: { studentId: params.studentId },
                });
              }
              const roll = params.targetRoll ?? existing.roll;
              const classRes = unwrapResult(
                parseClassId(params.targetClassId),
                "studentService.changeClass",
              );
              const nextId = isUuid(existing.id)
                ? existing.id
                : makeCanonicalStudentId(classRes, roll);
              const candidate: Student = {
                ...existing,
                id: nextId,
                classId: params.targetClassId,
                roll,
              };
              unwrapResult(
                validateStudentRecord(candidate),
                "studentService.changeClass",
              );
              return persistStudentInTx({
                actor,
                repo,
                candidate,
                lookupId: existing.id,
                expectedVersion: params.expectedVersion ?? existing.version,
                existing,
                opId,
              });
            },
          });
          logMeta.replayed = replayed;
          logMeta.opId = resolvedOpId;
          savedStudent = result;
        },
      );
      return savedStudent;
    },
  });
}

export async function deleteStudent(
  actor: Actor,
  studentId: string,
  opts?: {
    expectedVersion?: number | undefined;
    captureUndoSnapshot?: boolean | undefined;
    opId?: string | undefined;
  },
): Promise<DeleteStudentResult> {
  return runLoggedServiceCall({
    actor,
    operation: "deleteStudent",
    opId: opts?.opId,
    meta: { entity: "student", entityId: studentId },
    fn: async (logMeta) => {
      assertCan(actor, "delete", {
        type: "student",
        schoolId: actor.scope.schoolId,
        resourceId: studentId,
      });

      const repo = createScopedRepositories(actor.scope);
      let outcome: DeleteStudentResult = {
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
          db.processedOps,
          db.syncOutbox,
        ],
        async () => {
          const {
            result,
            replayed,
            opId: resolvedOpId,
          } = await runIdempotentInTx({
            opId: opts?.opId,
            actor,
            operation: "deleteStudent",
            payload: {
              studentId,
              expectedVersion: opts?.expectedVersion ?? null,
              captureUndoSnapshot: Boolean(opts?.captureUndoSnapshot),
            },
            fn: async ({ opId }) => {
              const existing = await repo.students.get(studentId);
              if (!existing) {
                if (
                  opts?.expectedVersion !== undefined &&
                  opts.expectedVersion >= 1
                ) {
                  await repo.students.cascadeDeleteWithRelations(
                    studentId,
                    opts.expectedVersion,
                  );
                }
                return {
                  deleted: null,
                  cascades: { mtrCount: 0, flnCount: 0, attendanceCount: 0 },
                };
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

              const deletedOutcome =
                await repo.students.cascadeDeleteWithRelations(
                  studentId,
                  opts?.expectedVersion,
                );
              if (!deletedOutcome) {
                return {
                  deleted: null,
                  cascades: { mtrCount: 0, flnCount: 0, attendanceCount: 0 },
                };
              }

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

              await enqueueOutboxInTx({
                opId,
                actor,
                entity: "student",
                entityId: deletedOutcome.deleted.id,
                classId: deletedOutcome.deleted.classId,
                operation: "delete",
                baseVersion: deletedOutcome.deleted.version,
                baseSnapshot: { ...deletedOutcome.deleted },
                payload: {
                  deletedStudentId: deletedOutcome.deleted.id,
                  cascades: deletedOutcome.cascades,
                },
              });

              return {
                deleted: deletedOutcome.deleted,
                snapshotId,
                cascades: deletedOutcome.cascades,
              };
            },
          });
          logMeta.replayed = replayed;
          logMeta.opId = resolvedOpId;
          outcome = result;
        },
      );

      return outcome;
    },
  });
}

export const deleteStudentAuthorized = deleteStudent;

export async function updateStudentAttendancePct(
  actor: Actor,
  studentId: string,
  pct: number,
  opts?: {
    expectedVersion?: number | undefined;
    opId?: string | undefined;
  },
): Promise<Student> {
  return runLoggedServiceCall({
    actor,
    operation: "updateStudentAttendancePct",
    opId: opts?.opId,
    meta: { entity: "student", entityId: studentId },
    fn: async (logMeta) => {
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
        throw check.ok
          ? new ValidationError({
              code: "INVALID_ATTENDANCE_PCT",
              userMessage: {
                bn: "সঠিক উপস্থিতি % দিন",
                en: "Valid attendance percentage is required",
              },
              context: { studentId, pct },
            })
          : ValidationError.fromDomainError(check.error, { studentId });
      }
      const attendanceValue = check.value;

      const repo = createScopedRepositories(actor.scope);
      let savedStudent!: Student;

      await db.transaction(
        "rw",
        [db.students, db.auditLogs, db.processedOps, db.syncOutbox],
        async () => {
          const {
            result,
            replayed,
            opId: resolvedOpId,
          } = await runIdempotentInTx({
            opId: opts?.opId,
            actor,
            operation: "updateStudentAttendancePct",
            payload: {
              studentId,
              pct: attendanceValue,
              expectedVersion: opts?.expectedVersion ?? null,
            },
            fn: async ({ opId }) => {
              const existing = await repo.students.get(studentId);
              if (!existing) {
                throw new NotFoundError({
                  code: "STUDENT_NOT_FOUND",
                  userMessage: {
                    bn: "শিক্ষার্থী পাওয়া যায়নি",
                    en: `Student "${studentId}" not found`,
                  },
                  context: { studentId },
                });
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

              await appendAuditEntry({
                actor,
                action: "update",
                resourceType: "attendance",
                resourceId: existing.id,
                classId: existing.classId,
                before: before ? { attendance: before.attendance } : null,
                after: { attendance: saved.attendance },
              });

              await enqueueOutboxInTx({
                opId,
                actor,
                entity: "student",
                entityId: saved.id,
                classId: saved.classId,
                operation: "upsert",
                baseVersion: before?.version,
                baseSnapshot: before ? { ...before } : undefined,
                payload: { ...saved },
              });

              return saved;
            },
          });
          logMeta.replayed = replayed;
          logMeta.opId = resolvedOpId;
          savedStudent = result;
        },
      );

      return savedStudent;
    },
  });
}

export const updateStudentAttendancePctAuthorized = updateStudentAttendancePct;

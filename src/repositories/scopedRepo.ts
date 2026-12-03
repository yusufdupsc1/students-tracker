/**
 * Typed Scoped Repository Factory (`src/repositories/scopedRepo.ts`).
 *
 * Every query and mutation requires a verified `Scope` (`{ schoolId, classIds }`).
 * No unscoped queries are exposed — attempting to query without a `Scope` does not compile.
 */

import Dexie from "dexie";
import {
  db,
  type AuditLogRow,
  type LocalUser,
  type Snapshot,
} from "../db/schema";
import { AuthzError, type Scope } from "../auth/policy";
import { NotFoundError, ValidationError } from "../lib/errors";
import {
  ConflictError,
  generateUuidV7,
  InvariantError,
  isUuid,
  makeAttendanceRecordId,
  makeFlnPhaseRecordId,
  parseSchoolId,
  validateClassConfig,
} from "../domain";
import type {
  AttendanceRecord,
  ClassConfig,
  FLNPhaseRecord,
  GradingScaleRow,
  ImportJobRecord,
  MTRRecord,
  School,
  Student,
} from "../types";
import { listScopedAuditLogs } from "./auditRepo";

/**
 * Guards every read-modify-write and cascade repository operation so it cannot
 * run outside an active Dexie read-write transaction.
 */
export function assertInsideRwTransaction(opName: string): void {
  const tx = Dexie.currentTransaction;
  if (!tx || tx.mode !== "readwrite") {
    throw new InvariantError(
      `[${opName}] Read-modify-write is banned outside a readwrite Dexie transaction`,
      "INVARIANT_VIOLATION",
      { opName, activeTxMode: tx?.mode ?? null },
    );
  }
}

export function checkExpectedVersion<
  T extends { version?: number | undefined },
>(params: {
  resourceType: string;
  resourceId: string;
  expectedVersion?: number | undefined;
  existing?: T | undefined;
}): number {
  const { resourceType, resourceId, expectedVersion, existing } = params;
  const currentVersion = existing ? (existing.version ?? 1) : 0;

  if (expectedVersion !== undefined) {
    if (expectedVersion === 0) {
      if (existing) {
        throw new ConflictError({
          resourceType,
          resourceId,
          expectedVersion: 0,
          actualVersion: currentVersion,
          currentRecord: existing,
        });
      }
      return 1;
    }
    if (!existing || currentVersion !== expectedVersion) {
      throw new ConflictError({
        resourceType,
        resourceId,
        expectedVersion,
        actualVersion: currentVersion,
        currentRecord: existing,
      });
    }
    return expectedVersion + 1;
  }

  return existing ? currentVersion + 1 : 1;
}

function assertValidScope(scope: Scope): void {
  const sRes = parseSchoolId(scope?.schoolId);
  if (!sRes.ok) {
    throw new AuthzError(
      { allow: false, reason: "অবৈধ schoolId পরিসর", code: "CROSS_SCHOOL" },
      "CROSS_SCHOOL",
    );
  }
}

export function isClassAllowedInScope(scope: Scope, classId: number): boolean {
  if (scope.classIds === "all") return true;
  return (scope.classIds as readonly number[]).includes(classId);
}

function assertClassInScope(scope: Scope, classId: number): void {
  if (!isClassAllowedInScope(scope, classId)) {
    throw new AuthzError(
      {
        allow: false,
        reason: `শ্রেণি ${classId}-এ প্রবেশাধিকার নেই`,
        code: "UNASSIGNED_CLASS",
      },
      "UNASSIGNED_CLASS",
    );
  }
}

function assertSchoolMatch(
  scope: Scope,
  rowSchoolId: string | undefined,
): void {
  if (rowSchoolId !== scope.schoolId) {
    throw new AuthzError(
      {
        allow: false,
        reason: "অন্য বিদ্যালয়ের ডেটা অ্যাক্সেস করা যাবে না",
        code: "CROSS_SCHOOL",
      },
      "CROSS_SCHOOL",
    );
  }
}

export function createScopedRepositories(scope: Scope) {
  assertValidScope(scope);
  const schoolId = scope.schoolId;

  return {
    scope,

    school: {
      async get(): Promise<School | undefined> {
        const row = await db.school.get(schoolId);
        return row && row.id === schoolId ? row : undefined;
      },
      async put(school: School): Promise<string> {
        assertSchoolMatch(scope, school.id);
        return db.school.put({ ...school, id: schoolId });
      },
      async putWithOcc(
        school: School,
        expectedVersion?: number | undefined,
      ): Promise<{ saved: School; before?: School | undefined }> {
        assertSchoolMatch(scope, school.id);
        assertInsideRwTransaction("school.putWithOcc");
        const before = await db.school.get(schoolId);
        const nextVersion = checkExpectedVersion({
          resourceType: "settings:school",
          resourceId: schoolId,
          expectedVersion: expectedVersion ?? school.version,
          existing: before,
        });
        const saved: School = {
          ...school,
          id: schoolId,
          version: nextVersion,
          updatedAt: new Date().toISOString(),
        };
        await db.school.put(saved);
        return { saved, before: before?.id === schoolId ? before : undefined };
      },
    },

    gradingScale: {
      async list(): Promise<GradingScaleRow[]> {
        return db.gradingScale.where("schoolId").equals(schoolId).toArray();
      },
      async replaceAll(rows: GradingScaleRow[]): Promise<void> {
        const stamped = rows.map((r) => ({ ...r, schoolId }));
        await db.gradingScale.where("schoolId").equals(schoolId).delete();
        if (stamped.length > 0) {
          await db.gradingScale.bulkPut(stamped);
        }
      },
      async replaceAllInTx(
        rows: GradingScaleRow[],
      ): Promise<{ saved: GradingScaleRow[]; before: GradingScaleRow[] }> {
        assertInsideRwTransaction("gradingScale.replaceAllInTx");
        const before = await db.gradingScale
          .where("schoolId")
          .equals(schoolId)
          .toArray();
        const beforeByKey = new Map(before.map((b) => [b.minPercent, b]));
        const nowIso = new Date().toISOString();
        const stamped = rows.map((r) => {
          const prev = beforeByKey.get(r.minPercent);
          return {
            ...r,
            schoolId,
            version: prev ? (prev.version ?? 1) + 1 : 1,
            updatedAt: nowIso,
          };
        });
        await db.gradingScale.where("schoolId").equals(schoolId).delete();
        if (stamped.length > 0) {
          await db.gradingScale.bulkPut(stamped);
        }
        return { saved: stamped, before };
      },
    },

    classes: {
      async list(): Promise<ClassConfig[]> {
        const all = await db.classes
          .where("schoolId")
          .equals(schoolId)
          .toArray();
        return all.filter((c) => isClassAllowedInScope(scope, c.id));
      },
      async get(classId: number): Promise<ClassConfig | undefined> {
        assertClassInScope(scope, classId);
        const row = await db.classes.get(classId);
        return row && row.schoolId === schoolId ? row : undefined;
      },
      async putAll(rows: ClassConfig[]): Promise<void> {
        for (const row of rows) {
          assertSchoolMatch(scope, row.schoolId ?? schoolId);
          assertClassInScope(scope, row.id);
          const check = validateClassConfig({ ...row, schoolId });
          if (!check.ok) {
            throw ValidationError.fromDomainError(check.error);
          }
        }
        await db.classes.where("schoolId").equals(schoolId).delete();
        if (rows.length > 0) {
          await db.classes.bulkPut(rows.map((r) => ({ ...r, schoolId })));
        }
      },
      async putAllInTx(
        rows: ClassConfig[],
      ): Promise<{ saved: ClassConfig[]; before: ClassConfig[] }> {
        assertInsideRwTransaction("classes.putAllInTx");
        const before = (
          await db.classes.where("schoolId").equals(schoolId).toArray()
        ).filter((c) => isClassAllowedInScope(scope, c.id));
        const beforeById = new Map(before.map((b) => [b.id, b]));
        const nowIso = new Date().toISOString();
        const stamped: ClassConfig[] = [];
        for (const row of rows) {
          assertSchoolMatch(scope, row.schoolId ?? schoolId);
          assertClassInScope(scope, row.id);
          const prev = beforeById.get(row.id);
          const candidate: ClassConfig = {
            ...row,
            schoolId,
            version: prev ? (prev.version ?? 1) + 1 : 1,
            updatedAt: nowIso,
          };
          const check = validateClassConfig(candidate);
          if (!check.ok) {
            throw ValidationError.fromDomainError(check.error);
          }
          stamped.push(candidate);
        }
        await db.classes.where("schoolId").equals(schoolId).delete();
        if (stamped.length > 0) {
          await db.classes.bulkPut(stamped);
        }
        return { saved: stamped, before };
      },
    },

    students: {
      async list(): Promise<Student[]> {
        const all = await db.students
          .where("schoolId")
          .equals(schoolId)
          .toArray();
        return all.filter((s) => isClassAllowedInScope(scope, s.classId));
      },
      async listByClass(classId: number): Promise<Student[]> {
        assertClassInScope(scope, classId);
        const rows = await db.students
          .where("schoolId")
          .equals(schoolId)
          .toArray();
        return rows.filter((s) => s.classId === classId);
      },
      async get(studentId: string): Promise<Student | undefined> {
        const row = await db.students.get(studentId);
        if (!row) return undefined;
        assertSchoolMatch(scope, row.schoolId);
        assertClassInScope(scope, row.classId);
        return row;
      },
      async put(student: Student): Promise<string> {
        assertSchoolMatch(scope, student.schoolId ?? schoolId);
        assertClassInScope(scope, student.classId);
        return db.students.put({ ...student, schoolId });
      },
      async bulkPut(students: Student[]): Promise<void> {
        const prepared = students.map((s) => {
          assertSchoolMatch(scope, s.schoolId ?? schoolId);
          assertClassInScope(scope, s.classId);
          return { ...s, schoolId };
        });
        await db.students.bulkPut(prepared);
      },
      async deleteWithRelations(
        studentId: string,
      ): Promise<Student | undefined> {
        const existing = await db.students.get(studentId);
        if (!existing) return undefined;
        assertSchoolMatch(scope, existing.schoolId);
        assertClassInScope(scope, existing.classId);
        await db.students.delete(studentId);
        await db.mtrRecords.where("studentId").equals(studentId).delete();
        await db.flnPhases.where("studentId").equals(studentId).delete();
        await db.attendance.where("studentId").equals(studentId).delete();
        return existing;
      },
      async putWithOcc(
        student: Student,
        expectedVersion?: number | undefined,
      ): Promise<{ saved: Student; before?: Student | undefined }> {
        assertSchoolMatch(scope, student.schoolId ?? schoolId);
        assertClassInScope(scope, student.classId);
        assertInsideRwTransaction("students.putWithOcc");
        const before = await db.students.get(student.id);
        if (before) {
          assertSchoolMatch(scope, before.schoolId);
          assertClassInScope(scope, before.classId);
        }
        const nextVersion = checkExpectedVersion({
          resourceType: "student",
          resourceId: student.id,
          expectedVersion:
            expectedVersion ?? (before ? student.version : undefined),
          existing: before,
        });
        const saved: Student = {
          ...student,
          schoolId,
          version: nextVersion,
          updatedAt: new Date().toISOString(),
        };
        await db.students.put(saved);
        return { saved, before };
      },
      async cascadeDeleteWithRelations(
        studentId: string,
        expectedVersion?: number | undefined,
      ): Promise<
        | {
            deleted: Student;
            cascades: {
              mtrCount: number;
              flnCount: number;
              attendanceCount: number;
            };
          }
        | undefined
      > {
        assertInsideRwTransaction("students.cascadeDeleteWithRelations");
        const existing = await db.students.get(studentId);
        if (!existing) {
          if (expectedVersion !== undefined && expectedVersion >= 1) {
            throw new ConflictError({
              resourceType: "student",
              resourceId: studentId,
              expectedVersion,
              actualVersion: 0,
            });
          }
          return undefined;
        }
        assertSchoolMatch(scope, existing.schoolId);
        assertClassInScope(scope, existing.classId);
        checkExpectedVersion({
          resourceType: "student",
          resourceId: studentId,
          expectedVersion,
          existing,
        });
        const [mtrCount, flnCount, attendanceCount] = await Promise.all([
          db.mtrRecords.where("studentId").equals(studentId).delete(),
          db.flnPhases.where("studentId").equals(studentId).delete(),
          db.attendance.where("studentId").equals(studentId).delete(),
        ]);
        await db.students.delete(studentId);
        return {
          deleted: existing,
          cascades: { mtrCount, flnCount, attendanceCount },
        };
      },
      async cascadeMigrateStudentId(params: {
        previousId: string;
        candidate: Student;
        expectedVersion?: number | undefined;
      }): Promise<{
        saved: Student;
        before: Student;
        cascades: {
          mtrCount: number;
          flnCount: number;
          attendanceCount: number;
        };
      }> {
        const { previousId, candidate, expectedVersion } = params;
        assertInsideRwTransaction("students.cascadeMigrateStudentId");
        const before = await db.students.get(previousId);
        if (!before) {
          if (expectedVersion !== undefined && expectedVersion >= 1) {
            throw new ConflictError({
              resourceType: "student",
              resourceId: previousId,
              expectedVersion,
              actualVersion: 0,
            });
          }
          throw new NotFoundError({
            code: "STUDENT_NOT_FOUND",
            userMessage: {
              bn: "মূল শিক্ষার্থী পাওয়া যায়নি",
              en: `Source student "${previousId}" not found`,
            },
            context: { previousId },
          });
        }
        assertSchoolMatch(scope, before.schoolId);
        assertClassInScope(scope, before.classId);
        assertSchoolMatch(scope, candidate.schoolId ?? schoolId);
        assertClassInScope(scope, candidate.classId);

        const nextVersion = checkExpectedVersion({
          resourceType: "student",
          resourceId: previousId,
          expectedVersion: expectedVersion ?? candidate.version,
          existing: before,
        });

        const collision =
          candidate.id !== previousId
            ? await db.students.get(candidate.id)
            : undefined;
        if (collision) {
          throw new ConflictError({
            resourceType: "student",
            resourceId: candidate.id,
            expectedVersion: nextVersion - 1,
            actualVersion: collision.version ?? 1,
            currentRecord: collision,
            message: `রোল ${candidate.roll} (আইডি ${candidate.id}) ইতিমধ্যে ব্যবহৃত হচ্ছে`,
          });
        }

        const nowIso = new Date().toISOString();
        const [oldMtrs, oldFlns, oldAtts] = await Promise.all([
          db.mtrRecords.where("studentId").equals(previousId).toArray(),
          db.flnPhases.where("studentId").equals(previousId).toArray(),
          db.attendance.where("studentId").equals(previousId).toArray(),
        ]);

        // Re-key legacy composite child PKs when student PK changed; keep UUID PKs stable.
        if (oldMtrs.length > 0) {
          await db.mtrRecords.bulkDelete(oldMtrs.map((r) => r.id));
          await db.mtrRecords.bulkPut(
            oldMtrs.map((r) => ({
              ...r,
              schoolId,
              id: isUuid(r.id)
                ? r.id
                : r.phase
                  ? `${candidate.classId}_${candidate.roll}_${r.phase}`
                  : `${candidate.classId}_${candidate.roll}`,
              studentId: candidate.id,
              classId: candidate.classId,
              roll: candidate.roll,
              version: (r.version ?? 1) + 1,
              updatedAt: nowIso,
            })),
          );
        }

        if (oldFlns.length > 0) {
          await db.flnPhases.bulkDelete(oldFlns.map((r) => r.id));
          await db.flnPhases.bulkPut(
            oldFlns.map((r) => ({
              ...r,
              schoolId,
              id: isUuid(r.id)
                ? r.id
                : makeFlnPhaseRecordId(
                    candidate.classId,
                    candidate.roll,
                    r.phase,
                    r.subject,
                  ),
              studentId: candidate.id,
              classId: candidate.classId,
              roll: candidate.roll,
              version: (r.version ?? 1) + 1,
              updatedAt: nowIso,
            })),
          );
        }

        if (oldAtts.length > 0) {
          await db.attendance.bulkDelete(oldAtts.map((r) => r.id));
          await db.attendance.bulkPut(
            oldAtts.map((r) => ({
              ...r,
              schoolId,
              id: isUuid(r.id)
                ? r.id
                : makeAttendanceRecordId(candidate.id, r.date),
              studentId: candidate.id,
              classId: candidate.classId,
              version: (r.version ?? 1) + 1,
              updatedAt: nowIso,
            })),
          );
        }

        if (previousId !== candidate.id) {
          await db.students.delete(previousId);
        }
        const saved: Student = {
          ...candidate,
          schoolId,
          version: nextVersion,
          updatedAt: nowIso,
        };
        await db.students.put(saved);

        return {
          saved,
          before,
          cascades: {
            mtrCount: oldMtrs.length,
            flnCount: oldFlns.length,
            attendanceCount: oldAtts.length,
          },
        };
      },
    },

    attendance: {
      async list(): Promise<AttendanceRecord[]> {
        const all = await db.attendance
          .where("schoolId")
          .equals(schoolId)
          .toArray();
        return all.filter((a) => isClassAllowedInScope(scope, a.classId));
      },
      async listByClass(classId: number): Promise<AttendanceRecord[]> {
        assertClassInScope(scope, classId);
        const rows = await db.attendance
          .where("schoolId")
          .equals(schoolId)
          .toArray();
        return rows.filter((r) => r.classId === classId);
      },
      async putBatch(records: AttendanceRecord[]): Promise<void> {
        const prepared = records.map((r) => {
          assertSchoolMatch(scope, r.schoolId ?? schoolId);
          assertClassInScope(scope, r.classId);
          return { ...r, schoolId };
        });
        await db.attendance.bulkPut(prepared);
      },
      async putBatchWithVersion(
        records: AttendanceRecord[],
      ): Promise<AttendanceRecord[]> {
        assertInsideRwTransaction("attendance.putBatchWithVersion");
        const prepared: AttendanceRecord[] = [];
        const nowIso = new Date().toISOString();
        for (const r of records) {
          assertSchoolMatch(scope, r.schoolId ?? schoolId);
          assertClassInScope(scope, r.classId);
          const existing =
            (await db.attendance
              .where("[schoolId+studentId+date]")
              .equals([schoolId, r.studentId, r.date])
              .first()) ?? (await db.attendance.get(r.id));
          if (existing) assertSchoolMatch(scope, existing.schoolId);
          const resolvedId =
            existing?.id ?? (isUuid(r.id) ? r.id : generateUuidV7());
          const nextVersion = checkExpectedVersion({
            resourceType: "attendance",
            resourceId: resolvedId,
            expectedVersion: r.version,
            existing,
          });
          prepared.push({
            ...r,
            id: resolvedId,
            schoolId,
            version: nextVersion,
            updatedAt: nowIso,
          });
        }
        await db.attendance.bulkPut(prepared);
        return prepared;
      },
    },

    flnPhases: {
      async list(): Promise<FLNPhaseRecord[]> {
        const all = await db.flnPhases
          .where("schoolId")
          .equals(schoolId)
          .toArray();
        return all.filter((f) => isClassAllowedInScope(scope, f.classId));
      },
      async get(id: string): Promise<FLNPhaseRecord | undefined> {
        const row = await db.flnPhases.get(id);
        if (!row) return undefined;
        assertSchoolMatch(scope, row.schoolId);
        assertClassInScope(scope, row.classId);
        return row;
      },
      async put(record: FLNPhaseRecord): Promise<string> {
        assertSchoolMatch(scope, record.schoolId ?? schoolId);
        assertClassInScope(scope, record.classId);
        return db.flnPhases.put({ ...record, schoolId });
      },
      async putWithOcc(
        record: FLNPhaseRecord,
        expectedVersion?: number | undefined,
      ): Promise<{
        saved: FLNPhaseRecord;
        before?: FLNPhaseRecord | undefined;
      }> {
        assertSchoolMatch(scope, record.schoolId ?? schoolId);
        assertClassInScope(scope, record.classId);
        assertInsideRwTransaction("flnPhases.putWithOcc");
        const before =
          (await db.flnPhases
            .where("[schoolId+studentId+phase+subject]")
            .equals([schoolId, record.studentId, record.phase, record.subject])
            .first()) ?? (await db.flnPhases.get(record.id));
        if (before) {
          assertSchoolMatch(scope, before.schoolId);
          assertClassInScope(scope, before.classId);
        }
        const resolvedId =
          before?.id ?? (isUuid(record.id) ? record.id : generateUuidV7());
        const nextVersion = checkExpectedVersion({
          resourceType: "fln",
          resourceId: resolvedId,
          expectedVersion:
            expectedVersion ?? (before ? record.version : undefined),
          existing: before,
        });
        const saved: FLNPhaseRecord = {
          ...record,
          id: resolvedId,
          schoolId,
          version: nextVersion,
          updatedAt: new Date().toISOString(),
        };
        await db.flnPhases.put(saved);
        return { saved, before };
      },
    },

    mtrRecords: {
      async list(): Promise<MTRRecord[]> {
        const all = await db.mtrRecords
          .where("schoolId")
          .equals(schoolId)
          .toArray();
        return all.filter((m) => isClassAllowedInScope(scope, m.classId));
      },
      async get(id: string): Promise<MTRRecord | undefined> {
        const row = await db.mtrRecords.get(id);
        if (!row) return undefined;
        assertSchoolMatch(scope, row.schoolId);
        assertClassInScope(scope, row.classId);
        return row;
      },
      async put(record: MTRRecord): Promise<string> {
        assertSchoolMatch(scope, record.schoolId ?? schoolId);
        assertClassInScope(scope, record.classId);
        return db.mtrRecords.put({ ...record, schoolId });
      },
      async putWithOcc(
        record: MTRRecord,
        expectedVersion?: number | undefined,
      ): Promise<{ saved: MTRRecord; before?: MTRRecord | undefined }> {
        assertSchoolMatch(scope, record.schoolId ?? schoolId);
        assertClassInScope(scope, record.classId);
        assertInsideRwTransaction("mtrRecords.putWithOcc");
        const resolvedPhase = record.phase ?? "baseline";
        const before =
          (await db.mtrRecords
            .where("[schoolId+studentId+phase]")
            .equals([schoolId, record.studentId, resolvedPhase])
            .first()) ?? (await db.mtrRecords.get(record.id));
        if (before) {
          assertSchoolMatch(scope, before.schoolId);
          assertClassInScope(scope, before.classId);
        }
        const resolvedId =
          before?.id ?? (isUuid(record.id) ? record.id : generateUuidV7());
        const nextVersion = checkExpectedVersion({
          resourceType: "mtr",
          resourceId: resolvedId,
          expectedVersion:
            expectedVersion ?? (before ? record.version : undefined),
          existing: before,
        });
        const saved: MTRRecord = {
          ...record,
          id: resolvedId,
          phase: resolvedPhase,
          schoolId,
          version: nextVersion,
          updatedAt: new Date().toISOString(),
        };
        await db.mtrRecords.put(saved);
        return { saved, before };
      },
      async delete(id: string): Promise<void> {
        const row = await db.mtrRecords.get(id);
        if (!row) return;
        assertSchoolMatch(scope, row.schoolId);
        assertClassInScope(scope, row.classId);
        await db.mtrRecords.delete(id);
      },
    },

    users: {
      async list(): Promise<LocalUser[]> {
        return db.users.where("schoolId").equals(schoolId).toArray();
      },
      async get(userId: string): Promise<LocalUser | undefined> {
        const row = await db.users.get(userId);
        if (!row) return undefined;
        assertSchoolMatch(scope, row.schoolId);
        return row;
      },
      async put(user: LocalUser): Promise<string> {
        assertSchoolMatch(scope, user.schoolId);
        return db.users.put({ ...user, schoolId });
      },
      async putWithOcc(
        user: LocalUser,
        expectedVersion?: number | undefined,
      ): Promise<{ saved: LocalUser; before?: LocalUser | undefined }> {
        assertSchoolMatch(scope, user.schoolId);
        assertInsideRwTransaction("users.putWithOcc");
        const before = await db.users.get(user.id);
        if (before) assertSchoolMatch(scope, before.schoolId);
        const nextVersion = checkExpectedVersion({
          resourceType: "users",
          resourceId: user.id,
          expectedVersion:
            expectedVersion ?? (before ? user.version : undefined),
          existing: before,
        });
        const saved: LocalUser = {
          ...user,
          schoolId,
          version: nextVersion,
          updatedAt: new Date().toISOString(),
        };
        await db.users.put(saved);
        return { saved, before };
      },
      async delete(userId: string): Promise<void> {
        const existing = await db.users.get(userId);
        if (!existing) return;
        assertSchoolMatch(scope, existing.schoolId);
        await db.users.delete(userId);
      },
      async deleteWithOcc(
        userId: string,
        expectedVersion?: number | undefined,
      ): Promise<LocalUser> {
        assertInsideRwTransaction("users.deleteWithOcc");
        const existing = await db.users.get(userId);
        if (!existing) {
          if (expectedVersion !== undefined && expectedVersion >= 1) {
            throw new ConflictError({
              resourceType: "users",
              resourceId: userId,
              expectedVersion,
              actualVersion: 0,
            });
          }
          throw new NotFoundError({
            code: "USER_NOT_FOUND",
            userMessage: {
              bn: "ব্যবহারকারী পাওয়া যায়নি",
              en: `User "${userId}" not found`,
            },
            context: { userId },
          });
        }
        assertSchoolMatch(scope, existing.schoolId);
        checkExpectedVersion({
          resourceType: "users",
          resourceId: userId,
          expectedVersion,
          existing,
        });
        await db.users.delete(userId);
        return existing;
      },
    },

    snapshots: {
      async list(): Promise<Snapshot[]> {
        return db.snapshots.where("schoolId").equals(schoolId).toArray();
      },
      async get(snapshotId: number): Promise<Snapshot | undefined> {
        const row = await db.snapshots.get(snapshotId);
        if (!row) return undefined;
        assertSchoolMatch(scope, row.schoolId ?? schoolId);
        return row;
      },
    },

    importJobs: {
      async list(): Promise<ImportJobRecord[]> {
        return db.importJobs.where("schoolId").equals(schoolId).toArray();
      },
      async get(jobId: string): Promise<ImportJobRecord | undefined> {
        const row = await db.importJobs.get(jobId);
        if (!row) return undefined;
        assertSchoolMatch(scope, row.schoolId);
        return row;
      },
      async putInTx(job: ImportJobRecord): Promise<string> {
        assertSchoolMatch(scope, job.schoolId);
        assertInsideRwTransaction("importJobs.putInTx");
        return db.importJobs.put({ ...job, schoolId });
      },
    },

    auditLogs: {
      async list(): Promise<AuditLogRow[]> {
        return listScopedAuditLogs(scope);
      },
    },

    async clearAllSchoolDomainData(): Promise<void> {
      await Promise.all([
        db.gradingScale.where("schoolId").equals(schoolId).delete(),
        db.classes.where("schoolId").equals(schoolId).delete(),
        db.students.where("schoolId").equals(schoolId).delete(),
        db.mtrRecords.where("schoolId").equals(schoolId).delete(),
        db.flnPhases.where("schoolId").equals(schoolId).delete(),
        db.attendance.where("schoolId").equals(schoolId).delete(),
      ]);
    },
  };
}

export type ScopedRepositories = ReturnType<typeof createScopedRepositories>;

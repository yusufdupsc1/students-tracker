/**
 * Typed Scoped Repository Factory (`src/repositories/scopedRepo.ts`).
 *
 * Every query and mutation requires a verified `Scope` (`{ schoolId, classIds }`).
 * No unscoped queries are exposed — attempting to query without a `Scope` does not compile.
 */

import {
  db,
  type AuditLogRow,
  type LocalUser,
  type Snapshot,
} from "../db/schema";
import { AuthzError, type Scope } from "../auth/policy";
import { parseSchoolId, validateClassConfig } from "../domain";
import type {
  AttendanceRecord,
  ClassConfig,
  FLNPhaseRecord,
  GradingScaleRow,
  MTRRecord,
  School,
  Student,
} from "../types";
import { listScopedAuditLogs } from "./auditRepo";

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
            throw new Error(check.error.messageBn);
          }
        }
        await db.classes.where("schoolId").equals(schoolId).delete();
        if (rows.length > 0) {
          await db.classes.bulkPut(rows.map((r) => ({ ...r, schoolId })));
        }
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
      async delete(userId: string): Promise<void> {
        const existing = await db.users.get(userId);
        if (!existing) return;
        assertSchoolMatch(scope, existing.schoolId);
        await db.users.delete(userId);
      },
    },

    snapshots: {
      async list(): Promise<Snapshot[]> {
        return db.snapshots.where("schoolId").equals(schoolId).toArray();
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

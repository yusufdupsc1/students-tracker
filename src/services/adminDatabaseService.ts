import { AuthzError, type Actor } from "../auth/policy";
import { db } from "../db/schema";
import { generateUuidV7 } from "../domain/ids";
import { appendAuditEntry } from "../repositories/auditRepo";
import { enqueueOutboxInTx } from "../repositories/outboxRepo";
import type { Student } from "../types";

export type AdminStudioTable =
  "students" | "attendance" | "flnPhases" | "mtrRecords";

export type TermResetScope = "term1" | "term2" | "term3" | "all";

export interface StudentQuickPatch {
  readonly name?: string | undefined;
  readonly roll?: number | undefined;
  readonly guardianPhone?: string | undefined;
}

function assertAdminActor(
  actor: Actor | null | undefined,
): asserts actor is Actor {
  if (!actor || actor.role !== "admin") {
    throw new AuthzError(
      {
        allow: false,
        reason: "শুধুমাত্র অ্যাডমিন ডেটাবেস স্টুডিও থেকে ম্যানুয়াল পরিবর্তন করতে পারবেন",
        code: "FORBIDDEN",
      },
      "FORBIDDEN",
    );
  }
}

function makeOpId(): string {
  return generateUuidV7();
}

/**
 * Admin-only manual update of core student identity fields with audit log + sync outbox.
 */
export async function adminUpdateStudentFields(
  actor: Actor | null | undefined,
  studentId: string,
  patch: StudentQuickPatch,
): Promise<Student> {
  assertAdminActor(actor);
  const schoolId = actor.scope.schoolId;

  let updatedStudent!: Student;

  await db.transaction(
    "rw",
    [db.students, db.auditLogs, db.syncOutbox],
    async () => {
      const existing = await db.students.get(studentId);
      if (!existing || (existing.schoolId && existing.schoolId !== schoolId)) {
        throw new Error("শিক্ষার্থী রেকর্ডটি পাওয়া যায়নি।");
      }

      const nextName =
        patch.name !== undefined ? patch.name.trim() : existing.name;
      if (!nextName) {
        throw new Error("শিক্ষার্থীর নাম খালি রাখা যাবে না।");
      }

      const nextRoll =
        patch.roll !== undefined &&
        Number.isFinite(patch.roll) &&
        patch.roll > 0
          ? Math.floor(patch.roll)
          : existing.roll;

      const nextPhone =
        patch.guardianPhone !== undefined
          ? patch.guardianPhone.trim()
          : existing.guardianPhone;

      const now = new Date().toISOString();
      const next: Student = {
        ...existing,
        name: nextName,
        roll: nextRoll,
        guardianPhone: nextPhone || undefined,
        schoolId,
        version: (existing.version ?? 0) + 1,
        updatedAt: now,
      };

      await db.students.put(next);
      updatedStudent = next;

      await appendAuditEntry({
        actor,
        action: "update",
        resourceType: "student",
        resourceId: next.id,
        classId: next.classId,
        before: existing,
        after: next,
      });

      await enqueueOutboxInTx({
        opId: makeOpId(),
        actor,
        entity: "student",
        entityId: next.id,
        classId: next.classId,
        operation: "upsert",
        baseVersion: existing.version,
        baseSnapshot: { ...existing },
        payload: { ...next },
      });
    },
  );

  return updatedStudent;
}

/**
 * Admin-only selective term marks reset (for result mismatch fixes or new academic year prep).
 */
export async function adminClearStudentTermMarks(
  actor: Actor | null | undefined,
  studentIds: readonly string[],
  termScope: TermResetScope,
): Promise<{ updatedCount: number }> {
  assertAdminActor(actor);
  const schoolId = actor.scope.schoolId;
  const uniqueIds = Array.from(new Set(studentIds)).filter(Boolean);
  if (uniqueIds.length === 0) return { updatedCount: 0 };

  let updatedCount = 0;

  await db.transaction(
    "rw",
    [db.students, db.auditLogs, db.syncOutbox],
    async () => {
      const now = new Date().toISOString();

      for (const id of uniqueIds) {
        const existing = await db.students.get(id);
        if (
          !existing ||
          (existing.schoolId && existing.schoolId !== schoolId)
        ) {
          continue;
        }

        const nextTermMarks = {
          ...(existing.termMarks ?? {}),
          ...(existing.termMarks?.split
            ? { split: { ...existing.termMarks.split } }
            : {}),
        };
        if (termScope === "all") {
          nextTermMarks.term1 = {};
          nextTermMarks.term2 = {};
          nextTermMarks.term3 = {};
          if (nextTermMarks.split) {
            nextTermMarks.split.term1 = {};
            nextTermMarks.split.term2 = {};
            nextTermMarks.split.term3 = {};
          }
        } else {
          nextTermMarks[termScope] = {};
          if (nextTermMarks.split) {
            nextTermMarks.split[termScope] = {};
          }
        }

        const next: Student = {
          ...existing,
          marks:
            termScope === "all" || termScope === "term1" ? {} : existing.marks,
          termMarks: nextTermMarks,
          schoolId,
          version: (existing.version ?? 0) + 1,
          updatedAt: now,
        };

        await db.students.put(next);
        updatedCount += 1;

        await appendAuditEntry({
          actor,
          action: "update",
          resourceType: "marks",
          resourceId: next.id,
          classId: next.classId,
          before: existing,
          after: next,
        });

        await enqueueOutboxInTx({
          opId: makeOpId(),
          actor,
          entity: "student",
          entityId: next.id,
          classId: next.classId,
          operation: "upsert",
          baseVersion: existing.version,
          baseSnapshot: { ...existing },
          payload: { ...next },
        });
      }
    },
  );

  return { updatedCount };
}

/**
 * Admin-only selective bulk delete across students, attendance, flnPhases, or mtrRecords.
 */
export async function adminBulkDeleteRecords(
  actor: Actor | null | undefined,
  table: AdminStudioTable,
  ids: readonly string[],
): Promise<{ deletedCount: number }> {
  assertAdminActor(actor);
  const schoolId = actor.scope.schoolId;
  const uniqueIds = Array.from(new Set(ids)).filter(Boolean);
  if (uniqueIds.length === 0) return { deletedCount: 0 };

  let deletedCount = 0;

  if (table === "students") {
    await db.transaction(
      "rw",
      [
        db.students,
        db.attendance,
        db.flnPhases,
        db.mtrRecords,
        db.auditLogs,
        db.syncOutbox,
      ],
      async () => {
        for (const id of uniqueIds) {
          const existing = await db.students.get(id);
          if (
            !existing ||
            (existing.schoolId && existing.schoolId !== schoolId)
          ) {
            continue;
          }
          await db.students.delete(id);
          deletedCount += 1;

          // Cascade-delete orphaned child records (attendance, FLN, MTR)
          const [childAtt, childFln, childMtr] = await Promise.all([
            db.attendance.where("studentId").equals(id).toArray(),
            db.flnPhases.where("studentId").equals(id).toArray(),
            db.mtrRecords.where("studentId").equals(id).toArray(),
          ]);
          for (const row of childAtt) {
            if (row.schoolId && row.schoolId !== schoolId) continue;
            await db.attendance.delete(row.id);
            await enqueueOutboxInTx({
              opId: makeOpId(),
              actor,
              entity: "attendance",
              entityId: row.id,
              classId: row.classId,
              operation: "delete",
              baseSnapshot: { ...row },
              payload: { id: row.id, schoolId },
            });
          }
          for (const row of childFln) {
            if (row.schoolId && row.schoolId !== schoolId) continue;
            await db.flnPhases.delete(row.id);
            await enqueueOutboxInTx({
              opId: makeOpId(),
              actor,
              entity: "fln",
              entityId: row.id,
              classId: row.classId,
              operation: "delete",
              baseSnapshot: { ...row },
              payload: { id: row.id, schoolId },
            });
          }
          for (const row of childMtr) {
            if (row.schoolId && row.schoolId !== schoolId) continue;
            await db.mtrRecords.delete(row.id);
            await enqueueOutboxInTx({
              opId: makeOpId(),
              actor,
              entity: "mtr",
              entityId: row.id,
              classId: row.classId,
              operation: "delete",
              baseSnapshot: { ...row },
              payload: { id: row.id, schoolId },
            });
          }

          await appendAuditEntry({
            actor,
            action: "delete",
            resourceType: "student",
            resourceId: id,
            classId: existing.classId,
            before: existing,
            after: null,
          });

          await enqueueOutboxInTx({
            opId: makeOpId(),
            actor,
            entity: "student",
            entityId: id,
            classId: existing.classId,
            operation: "delete",
            baseVersion: existing.version,
            baseSnapshot: { ...existing },
            payload: { id, schoolId },
          });
        }
      },
    );
  } else if (table === "attendance") {
    await db.transaction(
      "rw",
      [db.attendance, db.students, db.auditLogs, db.syncOutbox],
      async () => {
        const affectedStudentIds = new Set<string>();
        for (const id of uniqueIds) {
          const existing = await db.attendance.get(id);
          if (
            !existing ||
            (existing.schoolId && existing.schoolId !== schoolId)
          ) {
            continue;
          }
          await db.attendance.delete(id);
          deletedCount += 1;
          if (existing.studentId) affectedStudentIds.add(existing.studentId);

          await appendAuditEntry({
            actor,
            action: "delete",
            resourceType: "attendance",
            resourceId: id,
            classId: existing.classId,
            before: existing,
            after: null,
          });

          await enqueueOutboxInTx({
            opId: makeOpId(),
            actor,
            entity: "attendance",
            entityId: id,
            classId: existing.classId,
            operation: "delete",
            baseSnapshot: { ...existing },
            payload: { id, schoolId },
          });
        }

        const nowIso = new Date().toISOString();
        for (const studentId of affectedStudentIds) {
          const st = await db.students.get(studentId);
          if (!st || (st.schoolId && st.schoolId !== schoolId)) continue;
          const remaining = await db.attendance
            .where("studentId")
            .equals(studentId)
            .toArray();
          const present = remaining.filter(
            (r) => r.status === "present",
          ).length;
          const nextAttendance =
            remaining.length > 0
              ? Math.round((present / remaining.length) * 1000) / 10
              : undefined;
          const updatedStudent = {
            ...st,
            attendance: nextAttendance,
            version: (st.version ?? 1) + 1,
            updatedAt: nowIso,
          };
          await db.students.put(updatedStudent);
          await enqueueOutboxInTx({
            opId: makeOpId(),
            actor,
            entity: "student",
            entityId: st.id,
            classId: st.classId,
            operation: "upsert",
            baseVersion: st.version ?? 1,
            baseSnapshot: { ...st },
            payload: {
              ...updatedStudent,
              attendance: nextAttendance ?? null,
            },
          });
        }
      },
    );
  } else if (table === "flnPhases") {
    await db.transaction(
      "rw",
      [db.flnPhases, db.auditLogs, db.syncOutbox],
      async () => {
        for (const id of uniqueIds) {
          const existing = await db.flnPhases.get(id);
          if (
            !existing ||
            (existing.schoolId && existing.schoolId !== schoolId)
          ) {
            continue;
          }
          await db.flnPhases.delete(id);
          deletedCount += 1;

          await appendAuditEntry({
            actor,
            action: "delete",
            resourceType: "fln",
            resourceId: id,
            classId: existing.classId,
            before: existing,
            after: null,
          });

          await enqueueOutboxInTx({
            opId: makeOpId(),
            actor,
            entity: "fln",
            entityId: id,
            classId: existing.classId,
            operation: "delete",
            baseSnapshot: { ...existing },
            payload: { id, schoolId },
          });
        }
      },
    );
  } else {
    await db.transaction(
      "rw",
      [db.mtrRecords, db.auditLogs, db.syncOutbox],
      async () => {
        for (const id of uniqueIds) {
          const existing = await db.mtrRecords.get(id);
          if (
            !existing ||
            (existing.schoolId && existing.schoolId !== schoolId)
          ) {
            continue;
          }
          await db.mtrRecords.delete(id);
          deletedCount += 1;

          await appendAuditEntry({
            actor,
            action: "delete",
            resourceType: "mtr",
            resourceId: id,
            classId: existing.classId,
            before: existing,
            after: null,
          });

          await enqueueOutboxInTx({
            opId: makeOpId(),
            actor,
            entity: "mtr",
            entityId: id,
            classId: existing.classId,
            operation: "delete",
            baseSnapshot: { ...existing },
            payload: { id, schoolId },
          });
        }
      },
    );
  }

  return { deletedCount };
}

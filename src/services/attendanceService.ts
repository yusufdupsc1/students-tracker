import { db } from "../db/schema";
import { assertCan, type Actor } from "../auth/policy";
import {
  saveClassAttendance,
  type SaveClassAttendanceParams,
} from "../lib/attendance";
import { generateUuidV7 } from "../domain";
import { appendAuditEntry } from "../repositories/auditRepo";
import { runIdempotentInTx } from "../repositories/idempotencyRepo";
import { enqueueOutboxInTx } from "../repositories/outboxRepo";
import { createScopedRepositories } from "../repositories/scopedRepo";
import type { AttendanceRecord } from "../types";
import { runLoggedServiceCall } from "./serviceLogger";

export async function listAttendance(
  actor: Actor,
  classId?: number,
): Promise<AttendanceRecord[]> {
  return runLoggedServiceCall({
    actor,
    operation: "listAttendance",
    meta: { entity: "attendance", classId },
    fn: async () => {
      assertCan(actor, "read", {
        type: "attendance",
        schoolId: actor.scope.schoolId,
        classId,
      });
      const repo = createScopedRepositories(actor.scope);
      return classId !== undefined
        ? repo.attendance.listByClass(classId)
        : repo.attendance.list();
    },
  });
}

export const listAttendanceAuthorized = listAttendance;

export async function takeAttendance(
  actor: Actor,
  params: Omit<SaveClassAttendanceParams, "schoolId"> & {
    opId?: string | undefined;
  },
): Promise<AttendanceRecord[]> {
  return runLoggedServiceCall({
    actor,
    operation: "takeAttendance",
    opId: params.opId,
    meta: { entity: "attendance", classId: params.classId },
    fn: async (logMeta) => {
      assertCan(actor, "create", {
        type: "attendance",
        schoolId: actor.scope.schoolId,
        classId: params.classId,
        resourceId: `${params.classId}_${params.date}`,
      });

      let saved!: AttendanceRecord[];
      await db.transaction(
        "rw",
        [
          db.attendance,
          db.students,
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
            operation: "takeAttendance",
            payload: {
              classId: params.classId,
              date: params.date,
              statuses: params.statuses,
            },
            fn: async ({ opId }) => {
              const out = await saveClassAttendance({
                classId: params.classId,
                date: params.date,
                statuses: params.statuses,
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
                  count: out.length,
                  statuses: out.map((r) => ({ id: r.id, status: r.status })),
                },
              });

              for (let i = 0; i < out.length; i += 1) {
                const rec = out[i];
                if (!rec) continue;
                await enqueueOutboxInTx({
                  opId: i === 0 ? opId : generateUuidV7(),
                  actor,
                  entity: "attendance",
                  entityId: rec.id,
                  classId: params.classId,
                  operation: "upsert",
                  baseVersion: Math.max(0, (rec.version ?? 1) - 1),
                  payload: { ...rec },
                });
              }
              return out;
            },
          });
          logMeta.replayed = replayed;
          logMeta.opId = resolvedOpId;
          logMeta.count = result.length;
          saved = result;
        },
      );

      return saved;
    },
  });
}

export const saveClassAttendanceAuthorized = takeAttendance;

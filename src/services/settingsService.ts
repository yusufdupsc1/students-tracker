import { db } from "../db/schema";
import { assertCan, type Actor } from "../auth/policy";
import {
  unwrapResult,
  validateClassConfig,
  validateGradingScale,
  validateSchoolRecord,
} from "../domain";
import { manualFactoryReset } from "../lib/factoryReset";
import { appendAuditEntry } from "../repositories/auditRepo";
import { runIdempotentInTx } from "../repositories/idempotencyRepo";
import { enqueueOutboxInTx } from "../repositories/outboxRepo";
import { createScopedRepositories } from "../repositories/scopedRepo";
import type { ClassConfig, GradingScaleRow, School } from "../types";
import { runLoggedServiceCall } from "./serviceLogger";

export async function saveSchoolProfile(
  actor: Actor,
  school: School,
  opts?: {
    expectedVersion?: number | undefined;
    opId?: string | undefined;
  },
): Promise<School> {
  return runLoggedServiceCall({
    actor,
    operation: "saveSchoolProfile",
    opId: opts?.opId,
    meta: { entity: "school" },
    fn: async (logMeta) => {
      assertCan(actor, "update", {
        type: "settings",
        schoolId: school.id || actor.scope.schoolId,
        resourceId: school.id || actor.scope.schoolId,
      });
      const effective: School = { ...school, id: actor.scope.schoolId };
      unwrapResult(
        validateSchoolRecord(effective),
        "settingsService.saveSchool",
      );

      const repo = createScopedRepositories(actor.scope);
      let savedSchool!: School;

      await db.transaction(
        "rw",
        [db.school, db.auditLogs, db.processedOps, db.syncOutbox],
        async () => {
          const {
            result,
            replayed,
            opId: resolvedOpId,
          } = await runIdempotentInTx({
            opId: opts?.opId,
            actor,
            operation: "saveSchoolProfile",
            payload: {
              effective,
              expectedVersion: opts?.expectedVersion ?? null,
            },
            fn: async ({ opId }) => {
              const { saved, before } = await repo.school.putWithOcc(
                effective,
                opts?.expectedVersion,
              );
              await appendAuditEntry({
                actor,
                action: "update",
                resourceType: "settings",
                resourceId: `school:${saved.id}`,
                before: before ?? null,
                after: saved,
              });
              await enqueueOutboxInTx({
                opId,
                actor,
                entity: "school",
                entityId: saved.id,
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
          savedSchool = result;
        },
      );

      return savedSchool;
    },
  });
}

export const saveSchoolProfileAuthorized = saveSchoolProfile;

export async function saveGradingScale(
  actor: Actor,
  rows: GradingScaleRow[],
  opts?: { opId?: string | undefined },
): Promise<GradingScaleRow[]> {
  return runLoggedServiceCall({
    actor,
    operation: "saveGradingScale",
    opId: opts?.opId,
    meta: { entity: "grading_scale", count: rows.length },
    fn: async (logMeta) => {
      assertCan(actor, "update", {
        type: "settings",
        schoolId: actor.scope.schoolId,
        resourceId: "gradingScale",
      });
      for (const row of rows) {
        if (row.schoolId !== undefined) {
          assertCan(actor, "update", {
            type: "settings",
            schoolId: row.schoolId,
            resourceId: "gradingScale",
          });
        }
      }
      const stamped = rows.map((r) => ({
        ...r,
        schoolId: actor.scope.schoolId,
      }));
      unwrapResult(validateGradingScale(stamped), "settingsService.saveScale");

      const repo = createScopedRepositories(actor.scope);
      let savedRows!: GradingScaleRow[];

      await db.transaction(
        "rw",
        [db.gradingScale, db.auditLogs, db.processedOps, db.syncOutbox],
        async () => {
          const {
            result,
            replayed,
            opId: resolvedOpId,
          } = await runIdempotentInTx({
            opId: opts?.opId,
            actor,
            operation: "saveGradingScale",
            payload: stamped,
            fn: async ({ opId }) => {
              const { saved, before } =
                await repo.gradingScale.replaceAllInTx(stamped);
              await appendAuditEntry({
                actor,
                action: "update",
                resourceType: "settings",
                resourceId: "gradingScale",
                before,
                after: saved,
              });
              await enqueueOutboxInTx({
                opId,
                actor,
                entity: "grading_scale",
                entityId: actor.scope.schoolId,
                operation: "upsert",
                baseSnapshot: { rows: before },
                payload: { rows: saved },
              });
              return saved;
            },
          });
          logMeta.replayed = replayed;
          logMeta.opId = resolvedOpId;
          savedRows = result;
        },
      );

      return savedRows;
    },
  });
}

export const saveGradingScaleAuthorized = saveGradingScale;

export async function saveClasses(
  actor: Actor,
  classes: ClassConfig[],
  opts?: { opId?: string | undefined },
): Promise<ClassConfig[]> {
  return runLoggedServiceCall({
    actor,
    operation: "saveClasses",
    opId: opts?.opId,
    meta: { entity: "classes", count: classes.length },
    fn: async (logMeta) => {
      assertCan(actor, "update", {
        type: "settings",
        schoolId: actor.scope.schoolId,
        resourceId: "classes",
      });
      for (const cls of classes) {
        if (cls.schoolId !== undefined) {
          assertCan(actor, "update", {
            type: "settings",
            schoolId: cls.schoolId,
            resourceId: "classes",
          });
        }
      }
      const stamped = classes.map((c) => ({
        ...c,
        schoolId: actor.scope.schoolId,
      }));
      for (const cls of stamped) {
        unwrapResult(validateClassConfig(cls), "settingsService.saveClasses");
      }

      const repo = createScopedRepositories(actor.scope);
      let savedClasses!: ClassConfig[];

      await db.transaction(
        "rw",
        [db.classes, db.auditLogs, db.processedOps, db.syncOutbox],
        async () => {
          const {
            result,
            replayed,
            opId: resolvedOpId,
          } = await runIdempotentInTx({
            opId: opts?.opId,
            actor,
            operation: "saveClasses",
            payload: stamped,
            fn: async ({ opId }) => {
              const { saved, before } = await repo.classes.putAllInTx(stamped);
              await appendAuditEntry({
                actor,
                action: "update",
                resourceType: "settings",
                resourceId: "classes",
                before,
                after: saved,
              });
              await enqueueOutboxInTx({
                opId,
                actor,
                entity: "classes",
                entityId: actor.scope.schoolId,
                operation: "upsert",
                baseSnapshot: { classes: before },
                payload: { classes: saved },
              });
              return saved;
            },
          });
          logMeta.replayed = replayed;
          logMeta.opId = resolvedOpId;
          savedClasses = result;
        },
      );

      return savedClasses;
    },
  });
}

export const saveClassesAuthorized = saveClasses;

export async function factoryReset(actor: Actor): Promise<void> {
  return runLoggedServiceCall({
    actor,
    operation: "factoryReset",
    meta: { entity: "settings" },
    fn: async () => {
      assertCan(actor, "reset", {
        type: "settings",
        schoolId: actor.scope.schoolId,
        resourceId: "factoryReset",
      });

      await db.transaction("rw", [db.auditLogs], async () => {
        await appendAuditEntry({
          actor,
          action: "reset",
          resourceType: "settings",
          resourceId: "factoryReset",
          before: { schoolId: actor.scope.schoolId },
          after: { reset: true },
        });
      });

      await manualFactoryReset();
    },
  });
}

export const runFactoryResetAuthorized = factoryReset;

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
import { createScopedRepositories } from "../repositories/scopedRepo";
import type { ClassConfig, GradingScaleRow, School } from "../types";

export async function saveSchoolProfile(
  actor: Actor,
  school: School,
  opts?: { expectedVersion?: number },
): Promise<School> {
  assertCan(actor, "update", {
    type: "settings",
    schoolId: school.id || actor.scope.schoolId,
    resourceId: school.id || actor.scope.schoolId,
  });
  const effective: School = { ...school, id: actor.scope.schoolId };
  unwrapResult(validateSchoolRecord(effective), "settingsService.saveSchool");

  const repo = createScopedRepositories(actor.scope);
  let savedSchool!: School;

  await db.transaction("rw", [db.school, db.auditLogs], async () => {
    const { saved, before } = await repo.school.putWithOcc(
      effective,
      opts?.expectedVersion,
    );
    savedSchool = saved;
    await appendAuditEntry({
      actor,
      action: "update",
      resourceType: "settings",
      resourceId: `school:${saved.id}`,
      before: before ?? null,
      after: saved,
    });
  });

  return savedSchool;
}

export const saveSchoolProfileAuthorized = saveSchoolProfile;

export async function saveGradingScale(
  actor: Actor,
  rows: GradingScaleRow[],
): Promise<GradingScaleRow[]> {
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
  const stamped = rows.map((r) => ({ ...r, schoolId: actor.scope.schoolId }));
  unwrapResult(validateGradingScale(stamped), "settingsService.saveScale");

  const repo = createScopedRepositories(actor.scope);
  let savedRows!: GradingScaleRow[];

  await db.transaction("rw", [db.gradingScale, db.auditLogs], async () => {
    const { saved, before } = await repo.gradingScale.replaceAllInTx(stamped);
    savedRows = saved;
    await appendAuditEntry({
      actor,
      action: "update",
      resourceType: "settings",
      resourceId: "gradingScale",
      before,
      after: saved,
    });
  });

  return savedRows;
}

export const saveGradingScaleAuthorized = saveGradingScale;

export async function saveClasses(
  actor: Actor,
  classes: ClassConfig[],
): Promise<ClassConfig[]> {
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

  await db.transaction("rw", [db.classes, db.auditLogs], async () => {
    const { saved, before } = await repo.classes.putAllInTx(stamped);
    savedClasses = saved;
    await appendAuditEntry({
      actor,
      action: "update",
      resourceType: "settings",
      resourceId: "classes",
      before,
      after: saved,
    });
  });

  return savedClasses;
}

export const saveClassesAuthorized = saveClasses;

export async function factoryReset(actor: Actor): Promise<void> {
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
}

export const runFactoryResetAuthorized = factoryReset;

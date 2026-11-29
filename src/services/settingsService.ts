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

export async function saveSchoolProfileAuthorized(
  actor: Actor,
  school: School,
): Promise<School> {
  assertCan(actor, "update", {
    type: "settings",
    schoolId: school.id || actor.scope.schoolId,
    resourceId: school.id || actor.scope.schoolId,
  });
  const effective: School = { ...school, id: actor.scope.schoolId };
  unwrapResult(validateSchoolRecord(effective), "settingsService.saveSchool");

  const repo = createScopedRepositories(actor.scope);
  const before = await repo.school.get();

  await db.transaction("rw", [db.school, db.auditLogs], async () => {
    await repo.school.put(effective);
    await appendAuditEntry({
      actor,
      action: "update",
      resourceType: "settings",
      resourceId: `school:${effective.id}`,
      before: before ?? null,
      after: effective,
    });
  });

  return effective;
}

export async function saveGradingScaleAuthorized(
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
  const before = await repo.gradingScale.list();

  await db.transaction("rw", [db.gradingScale, db.auditLogs], async () => {
    await repo.gradingScale.replaceAll(stamped);
    await appendAuditEntry({
      actor,
      action: "update",
      resourceType: "settings",
      resourceId: "gradingScale",
      before,
      after: stamped,
    });
  });

  return stamped;
}

export async function saveClassesAuthorized(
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
  const before = await repo.classes.list();

  await db.transaction("rw", [db.classes, db.auditLogs], async () => {
    await repo.classes.putAll(stamped);
    await appendAuditEntry({
      actor,
      action: "update",
      resourceType: "settings",
      resourceId: "classes",
      before,
      after: stamped,
    });
  });

  return stamped;
}

export async function runFactoryResetAuthorized(actor: Actor): Promise<void> {
  assertCan(actor, "reset", {
    type: "settings",
    schoolId: actor.scope.schoolId,
    resourceId: "factoryReset",
  });

  await appendAuditEntry({
    actor,
    action: "reset",
    resourceType: "settings",
    resourceId: "factoryReset",
    before: { schoolId: actor.scope.schoolId },
    after: { reset: true },
  });

  await manualFactoryReset();
}

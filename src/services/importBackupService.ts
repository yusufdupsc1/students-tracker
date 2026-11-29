import { assertCan, type Actor } from "../auth/policy";
import { applyBackup, buildBackup, type Backup } from "../lib/backup";
import {
  applyImport,
  type ApplyImportResult,
  type ValidatedImport,
} from "../lib/importXlsx";
import { appendAuditEntry } from "../repositories/auditRepo";

export async function exportBackupAuthorized(actor: Actor): Promise<Backup> {
  assertCan(actor, "export", {
    type: "backup",
    schoolId: actor.scope.schoolId,
    resourceId: "backup",
  });
  const backup = await buildBackup();
  await appendAuditEntry({
    actor,
    action: "export",
    resourceType: "backup",
    resourceId: `backup:${backup.exportedAt}`,
    before: null,
    after: {
      studentCount: backup.students.length,
      classCount: backup.classes.length,
      exportedAt: backup.exportedAt,
    },
  });
  return backup;
}

export async function applyBackupAuthorized(
  actor: Actor,
  json: string,
): Promise<void> {
  assertCan(actor, "restore", {
    type: "backup",
    schoolId: actor.scope.schoolId,
    resourceId: "backup",
  });

  await applyBackup(json);
  await appendAuditEntry({
    actor,
    action: "restore",
    resourceType: "backup",
    resourceId: "restore",
    before: null,
    after: { restoredBytes: json.length },
  });
}

export async function applyImportAuthorized(
  actor: Actor,
  result: ValidatedImport,
  options?: { dryRun?: boolean },
): Promise<ApplyImportResult> {
  assertCan(actor, "import", {
    type: "import",
    schoolId: actor.scope.schoolId,
    resourceId: "import",
  });

  const outcome = await applyImport(result, options);
  if (!options?.dryRun) {
    await appendAuditEntry({
      actor,
      action: "import",
      resourceType: "import",
      resourceId: "spreadsheet-import",
      before: null,
      after: outcome.counts,
    });
  }
  return outcome;
}

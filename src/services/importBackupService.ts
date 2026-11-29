import { db } from "../db/schema";
import { applyValidatedDemoSeed, loadValidatedDemoSeed } from "../db/seedReal";
import { captureSnapshotInTx } from "../db/snapshots";
import { assertCan, type Actor } from "../auth/policy";
import { applyBackup, buildBackup, type Backup } from "../lib/backup";
import { validateImportResult } from "../lib/importSchema";
import {
  applyImport,
  type ApplyImportResult,
  type ValidatedImport,
} from "../lib/importXlsx";
import { appendAuditEntry, hashAuditState } from "../repositories/auditRepo";
import { createScopedRepositories } from "../repositories/scopedRepo";
import type { ImportJobRecord } from "../types";

export async function exportBackup(actor: Actor): Promise<Backup> {
  assertCan(actor, "export", {
    type: "backup",
    schoolId: actor.scope.schoolId,
    resourceId: "backup",
  });
  const backup = await buildBackup(actor.scope.schoolId);
  await db.transaction("rw", [db.auditLogs], async () => {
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
  });
  return backup;
}

export const exportBackupAuthorized = exportBackup;

export async function restoreBackup(
  actor: Actor,
  json: string,
  opts?: { captureUndoSnapshot?: boolean },
): Promise<number | undefined> {
  assertCan(actor, "restore", {
    type: "backup",
    schoolId: actor.scope.schoolId,
    resourceId: "backup",
  });

  let snapshotId: number | undefined;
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
    ],
    async () => {
      if (opts?.captureUndoSnapshot) {
        snapshotId = await captureSnapshotInTx(
          "ব্যাকআপ পুনরুদ্ধারের পূর্বে",
          actor.scope.schoolId,
        );
      }
      await applyBackup(json);
      await appendAuditEntry({
        actor,
        action: "restore",
        resourceType: "backup",
        resourceId: "restore",
        before: null,
        after: { restoredBytes: json.length },
      });
    },
  );
  return snapshotId;
}

export const applyBackupAuthorized = restoreBackup;

export async function importRoster(
  actor: Actor,
  result: ValidatedImport,
  options?: { dryRun?: boolean },
): Promise<ApplyImportResult> {
  assertCan(actor, "import", {
    type: "import",
    schoolId: actor.scope.schoolId,
    resourceId: "import",
  });

  if (options?.dryRun) {
    return applyImport(result, { dryRun: true });
  }

  let outcome!: ApplyImportResult;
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
    ],
    async () => {
      outcome = await applyImport(result, options);
      await appendAuditEntry({
        actor,
        action: "import",
        resourceType: "import",
        resourceId: "spreadsheet-import",
        before: null,
        after: outcome.counts,
      });
    },
  );

  return outcome;
}

export const applyImportAuthorized = importRoster;

export interface ChunkedImportOptions {
  jobId?: string;
  chunkSize?: number;
  onProgress?: (job: ImportJobRecord) => void;
}

export interface ChunkedImportResult {
  job: ImportJobRecord;
  resumed: boolean;
  committed: boolean;
}

export async function listImportJobs(actor: Actor): Promise<ImportJobRecord[]> {
  assertCan(actor, "import", {
    type: "import",
    schoolId: actor.scope.schoolId,
    resourceId: "import-jobs",
  });
  const repo = createScopedRepositories(actor.scope);
  return repo.importJobs.list();
}

/**
 * Chunked roster import with a durable ImportJobRecord checkpoint per chunk.
 * Each chunk runs in its own atomic Dexie transaction; failures roll back the
 * failing chunk and preserve the exact resume offset (`nextChunkIndex`).
 */
export async function importRosterChunked(
  actor: Actor,
  result: ValidatedImport,
  opts?: ChunkedImportOptions,
): Promise<ChunkedImportResult> {
  assertCan(actor, "import", {
    type: "import",
    schoolId: actor.scope.schoolId,
    resourceId: "import",
  });

  const validated = validateImportResult(result);
  const { school, gradingScale, classes, students } = validated;
  if (classes.length === 0 || students.length === 0) {
    throw new Error(
      "ইমপোর্ট প্রত্যাখ্যান করা হয়েছে: কমপক্ষে ১টি শ্রেণি ও ১ জন শিক্ষার্থী থাকতে হবে",
    );
  }

  const schoolId = actor.scope.schoolId;
  const repo = createScopedRepositories(actor.scope);
  const chunkSize = Math.max(1, Math.floor(opts?.chunkSize ?? 25));
  const payloadHash = hashAuditState({
    school,
    gradingScale,
    classes,
    students,
  });
  const jobId =
    opts?.jobId?.trim() ||
    `import_${schoolId}_${payloadHash.slice(7, 19)}_${students.length}`;

  let job = await repo.importJobs.get(jobId);
  let resumed = false;

  if (job) {
    if (job.payloadHash !== payloadHash) {
      throw new Error(
        "পুনরুদ্ধারযোগ্য ইমপোর্ট ডেটা পূর্বের কাজের সাথে মেলে না (payloadHash mismatch)",
      );
    }
    if (job.status === "completed") {
      return { job, resumed: true, committed: true };
    }
    resumed = job.nextChunkIndex > 0;
  }

  // Stage 0: When starting fresh (chunk 0 not committed yet), atomically snapshot,
  // replace config + clear school students, and persist the initial durable job.
  if (!job || job.nextChunkIndex === 0) {
    const nowIso = new Date().toISOString();
    const initialJob: ImportJobRecord = {
      id: jobId,
      schoolId,
      actorId: actor.userId,
      status: "in_progress",
      totalItems: students.length,
      processedCount: 0,
      chunkSize,
      nextChunkIndex: 0,
      payloadHash,
      createdAt: job?.createdAt ?? nowIso,
      updatedAt: nowIso,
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
        db.importJobs,
      ],
      async () => {
        await captureSnapshotInTx(
          "চাংকড ইমপোর্টের পূর্বে স্বয়ংক্রিয় ব্যাকআপ",
          schoolId,
        );
        await repo.school.put({
          ...school,
          id: schoolId,
          version: 1,
          updatedAt: nowIso,
        });
        await repo.gradingScale.replaceAllInTx(gradingScale);
        await repo.classes.putAllInTx(classes);
        await db.students.where("schoolId").equals(schoolId).delete();
        await repo.importJobs.putInTx(initialJob);
      },
    );
    job = initialJob;
    opts?.onProgress?.(job);
  }

  const effectiveChunkSize = job.chunkSize;
  const totalChunks = Math.ceil(students.length / effectiveChunkSize);

  for (let chunkIdx = job.nextChunkIndex; chunkIdx < totalChunks; chunkIdx++) {
    const slice = students.slice(
      chunkIdx * effectiveChunkSize,
      (chunkIdx + 1) * effectiveChunkSize,
    );
    const nowIso = new Date().toISOString();
    const isFinal = chunkIdx === totalChunks - 1;
    const processedCount = Math.min(
      students.length,
      (chunkIdx + 1) * effectiveChunkSize,
    );

    const nextJobState: ImportJobRecord = {
      ...job,
      status: isFinal ? "completed" : "in_progress",
      processedCount,
      nextChunkIndex: chunkIdx + 1,
      errorMessage: undefined,
      updatedAt: nowIso,
    };

    try {
      await db.transaction(
        "rw",
        [db.students, db.importJobs, db.auditLogs],
        async () => {
          const stampedSlice = slice.map((s) => ({
            ...s,
            schoolId,
            version: 1,
            updatedAt: nowIso,
          }));
          await db.students.bulkPut(stampedSlice);
          await repo.importJobs.putInTx(nextJobState);

          if (isFinal) {
            await appendAuditEntry({
              actor,
              action: "import",
              resourceType: "import",
              resourceId: jobId,
              before: null,
              after: {
                jobId,
                chunked: true,
                students: students.length,
                classes: classes.length,
                gradingScale: gradingScale.length,
              },
            });
          }
        },
      );
      job = nextJobState;
      opts?.onProgress?.(job);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const failedJob: ImportJobRecord = {
        ...job,
        status: "failed",
        errorMessage: msg,
        updatedAt: new Date().toISOString(),
      };
      await db.transaction("rw", [db.importJobs], async () => {
        await repo.importJobs.putInTx(failedJob);
      });
      throw err;
    }
  }

  return {
    job,
    resumed,
    committed: job.status === "completed",
  };
}

export async function loadDemoData(
  actor: Actor,
  opts?: { replace?: boolean },
): Promise<boolean> {
  assertCan(actor, "import", {
    type: "import",
    schoolId: actor.scope.schoolId,
    resourceId: "demo-seed",
  });

  const seed = await loadValidatedDemoSeed();
  if (!seed) return false;

  let loaded = false;
  await db.transaction(
    "rw",
    [
      db.school,
      db.gradingScale,
      db.classes,
      db.students,
      db.flnPhases,
      db.mtrRecords,
      db.attendance,
      db.snapshots,
      db.auditLogs,
    ],
    async () => {
      if (opts?.replace) {
        await captureSnapshotInTx("নমুনা ডেটা লোডের পূর্বে", actor.scope.schoolId);
      }
      loaded = await applyValidatedDemoSeed(seed, { replace: opts?.replace });
      if (loaded) {
        await appendAuditEntry({
          actor,
          action: "import",
          resourceType: "import",
          resourceId: "demo-seed",
          before: null,
          after: { demoSeed: true, replace: Boolean(opts?.replace) },
        });
      }
    },
  );
  return loaded;
}

export async function restoreSnapshotById(
  actor: Actor,
  snapshotId: number,
): Promise<void> {
  assertCan(actor, "restore", {
    type: "backup",
    schoolId: actor.scope.schoolId,
    resourceId: `snapshot:${snapshotId}`,
  });

  const repo = createScopedRepositories(actor.scope);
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
    ],
    async () => {
      const snap = await repo.snapshots.get(snapshotId);
      if (!snap) throw new Error("স্ন্যাপশট খুঁজে পাওয়া যায়নি");
      await captureSnapshotInTx("স্ন্যাপশট পুনরুদ্ধারের পূর্বে", actor.scope.schoolId);
      await applyBackup(snap.json);
      await appendAuditEntry({
        actor,
        action: "restore",
        resourceType: "backup",
        resourceId: `snapshot:${snapshotId}`,
        before: null,
        after: { snapshotId, reason: snap.reason },
      });
    },
  );
}

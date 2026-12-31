import { db } from "../db/schema";
import { applyValidatedDemoSeed, loadValidatedDemoSeed } from "../db/seedReal";
import { captureSnapshotInTx } from "../db/snapshots";
import { assertCan, type Actor } from "../auth/policy";
import { generateUuidV7 } from "../domain";
import {
  applyParsedBackup,
  buildBackup,
  parseBackup,
  type Backup,
} from "../lib/backup";
import { validateImportResult, type ImportResult } from "../lib/importSchema";
import { optimizeStudentsPhotos } from "../lib/studentPhoto";
import {
  applyImport,
  type ApplyImportResult,
  type ValidatedImport,
} from "../lib/importXlsx";
import { appendAuditEntry, hashAuditState } from "../repositories/auditRepo";
import {
  getIdempotentReplayIfExists,
  runIdempotentInTx,
} from "../repositories/idempotencyRepo";
import { enqueueOutboxInTx } from "../repositories/outboxRepo";
import { createScopedRepositories } from "../repositories/scopedRepo";
import { NotFoundError, ValidationError } from "../lib/errors";
import type { ImportJobRecord } from "../types";
import { runLoggedServiceCall } from "./serviceLogger";

export interface IdempotentImportResult extends ApplyImportResult {
  alreadyImported?: boolean;
  message?: string;
  contentHash?: string;
}

/**
 * Canonical content hash over an import payload, ignoring volatile client-generated
 * UUIDs so re-importing the exact same Excel/CSV/JSON file is deterministically detected.
 */
export function computeImportContentHash(
  result: ImportResult | ValidatedImport,
): string {
  return hashAuditState({
    school: {
      id: result.school.id,
      name: result.school.name,
      village: result.school.village,
      postOffice: result.school.postOffice,
      upazila: result.school.upazila,
      district: result.school.district,
    },
    gradingScale: [...result.gradingScale].sort(
      (a, b) => a.minPercent - b.minPercent,
    ),
    classes: [...result.classes].sort((a, b) => a.id - b.id),
    students: [...result.students]
      .map((s) => ({
        classId: s.classId,
        roll: s.roll,
        name: s.name,
        guardian: s.guardian ?? null,
        village: s.village ?? null,
        attendance: s.attendance ?? null,
        marks: s.marks,
        termMarks: s.termMarks ?? null,
      }))
      .sort((a, b) => a.classId - b.classId || a.roll - b.roll),
    ...(result.mtrRecords && result.mtrRecords.length > 0
      ? {
          mtrRecords: [...result.mtrRecords]
            .map((m) => ({
              id: m.id,
              classId: m.classId,
              roll: m.roll,
              phase: m.phase ?? "baseline",
              banglaReading: m.banglaReading,
              mathFourRules: m.mathFourRules,
              englishReading: m.englishReading,
            }))
            .sort((a, b) => a.id.localeCompare(b.id)),
        }
      : {}),
    ...(result.flnPhases && result.flnPhases.length > 0
      ? {
          flnPhases: [...result.flnPhases]
            .map((f) => ({
              id: f.id,
              classId: f.classId,
              roll: f.roll,
              phase: f.phase,
              subject: f.subject,
              scores: f.scores,
            }))
            .sort((a, b) => a.id.localeCompare(b.id)),
        }
      : {}),
  });
}

export function hashRawFileBytes(bytes: Uint8Array): string {
  let acc = "";
  for (let i = 0; i < bytes.length; i++) {
    acc += (bytes[i] ?? 0).toString(16).padStart(2, "0");
  }
  return hashAuditState({ hexBytes: acc, length: bytes.length });
}

export async function exportBackup(actor: Actor): Promise<Backup> {
  return runLoggedServiceCall({
    actor,
    operation: "exportBackup",
    meta: { entity: "backup" },
    fn: async () => {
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
    },
  });
}

export const exportBackupAuthorized = exportBackup;

export async function restoreBackup(
  actor: Actor,
  json: string,
  opts?: { captureUndoSnapshot?: boolean; opId?: string },
): Promise<number | undefined> {
  return runLoggedServiceCall({
    actor,
    operation: "restoreBackup",
    opId: opts?.opId,
    meta: { entity: "backup" },
    fn: async () => {
      assertCan(actor, "restore", {
        type: "backup",
        schoolId: actor.scope.schoolId,
        resourceId: "backup",
      });

      let snapshotId: number | undefined;
      // Parse before opening the tx: parseBackup awaits a lazy import,
      // which would kill the Dexie transaction if done inside it.
      const rawBackup = await parseBackup(json);
      const parsedBackup = {
        ...rawBackup,
        students: await optimizeStudentsPhotos(rawBackup.students),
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
          db.meta,
          db.auditLogs,
          db.processedOps,
          db.syncOutbox,
        ],
        async () => {
          const { result } = await runIdempotentInTx({
            opId: opts?.opId,
            actor,
            operation: "restoreBackup",
            payload: {
              backupHash: hashAuditState(json),
              captureUndoSnapshot: Boolean(opts?.captureUndoSnapshot),
            },
            fn: async ({ opId }) => {
              let snap: number | undefined;
              if (opts?.captureUndoSnapshot) {
                snap = await captureSnapshotInTx(
                  "ব্যাকআপ পুনরুদ্ধারের পূর্বে",
                  actor.scope.schoolId,
                );
              }
              await applyParsedBackup(parsedBackup);
              await db.meta.delete(`lastImportHash:${actor.scope.schoolId}`);
              await appendAuditEntry({
                actor,
                action: "restore",
                resourceType: "backup",
                resourceId: "restore",
                before: null,
                after: { restoredBytes: json.length },
              });
              await enqueueOutboxInTx({
                opId,
                actor,
                entity: "batch_import",
                entityId: actor.scope.schoolId,
                operation: "batch_import",
                payload: {
                  kind: "restoreBackup",
                  backupHash: hashAuditState(json),
                  restoredBytes: json.length,
                },
              });
              return snap ?? null;
            },
          });
          snapshotId = result ?? undefined;
        },
      );
      return snapshotId;
    },
  });
}

export const applyBackupAuthorized = restoreBackup;

export async function importRoster(
  actor: Actor,
  result: ValidatedImport,
  options?: {
    dryRun?: boolean;
    opId?: string;
    contentHash?: string;
    force?: boolean;
  },
): Promise<IdempotentImportResult> {
  return runLoggedServiceCall({
    actor,
    operation: "importRoster",
    opId: options?.opId,
    meta: { entity: "import", dryRun: Boolean(options?.dryRun) },
    fn: async () => {
      assertCan(actor, "import", {
        type: "import",
        schoolId: actor.scope.schoolId,
        resourceId: "import",
      });

      const schoolId = actor.scope.schoolId;
      const contentHash =
        options?.contentHash ?? computeImportContentHash(result);
      const metaKey = `lastImportHash:${schoolId}`;

      if (options?.dryRun) {
        const dryOutcome = await applyImport(result, { dryRun: true });
        const [lastHashRow, existingCount] = await Promise.all([
          db.meta.get(metaKey),
          db.students.where("schoolId").equals(schoolId).count(),
        ]);
        const alreadyImported =
          lastHashRow?.value === contentHash && existingCount > 0;
        return {
          ...dryOutcome,
          contentHash,
          alreadyImported,
          ...(alreadyImported
            ? {
                message:
                  "এই ফাইলটি ইতিমধ্যেই ইমপোর্ট করা হয়েছে — কোনো নতুন পরিবর্তন নেই।",
              }
            : {}),
        };
      }

      const optimizedResult: ValidatedImport = validateImportResult({
        ...result,
        students: await optimizeStudentsPhotos(result.students),
      });

      let outcome!: IdempotentImportResult;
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
          db.meta,
          db.auditLogs,
          db.processedOps,
          db.syncOutbox,
        ],
        async () => {
          const { result: txOutcome } = await runIdempotentInTx({
            opId: options?.opId,
            actor,
            operation: "importRoster",
            payload: { contentHash },
            fn: async ({ opId }) => {
              const [lastHashRow, existingCount] = await Promise.all([
                db.meta.get(metaKey),
                db.students.where("schoolId").equals(schoolId).count(),
              ]);
              if (
                !options?.force &&
                lastHashRow?.value === contentHash &&
                existingCount > 0
              ) {
                const dryOutcome = await applyImport(result, { dryRun: true });
                return {
                  ...dryOutcome,
                  dryRun: false,
                  committed: false,
                  alreadyImported: true,
                  contentHash,
                  message:
                    "এই ফাইলটি ইতিমধ্যেই ইমপোর্ট করা হয়েছে — কোনো নতুন পরিবর্তন নেই।",
                };
              }

              const applied = await applyImport(optimizedResult, {
                ...options,
                schoolId,
              });
              await db.meta.put({
                key: metaKey,
                value: contentHash,
                updatedAt: new Date().toISOString(),
              });
              await appendAuditEntry({
                actor,
                action: "import",
                resourceType: "import",
                resourceId: "spreadsheet-import",
                before: null,
                after: { ...applied.counts, contentHash },
              });
              await enqueueOutboxInTx({
                opId,
                actor,
                entity: "batch_import",
                entityId: schoolId,
                operation: "batch_import",
                payload: {
                  kind: "importRoster",
                  contentHash,
                  counts: applied.counts,
                },
              });
              return {
                ...applied,
                contentHash,
                alreadyImported: false,
              };
            },
          });
          outcome = txOutcome;
        },
      );

      return outcome;
    },
  });
}

export const applyImportAuthorized = importRoster;

export interface ChunkedImportOptions {
  jobId?: string;
  chunkSize?: number;
  contentHash?: string;
  opId?: string;
  onProgress?: (job: ImportJobRecord) => void;
}

export interface ChunkedImportResult {
  job: ImportJobRecord;
  resumed: boolean;
  committed: boolean;
  alreadyImported?: boolean;
  message?: string;
}

export async function listImportJobs(actor: Actor): Promise<ImportJobRecord[]> {
  return runLoggedServiceCall({
    actor,
    operation: "listImportJobs",
    meta: { entity: "import" },
    fn: async () => {
      assertCan(actor, "import", {
        type: "import",
        schoolId: actor.scope.schoolId,
        resourceId: "import-jobs",
      });
      const repo = createScopedRepositories(actor.scope);
      return repo.importJobs.list();
    },
  });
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
  return runLoggedServiceCall({
    actor,
    operation: "importRosterChunked",
    opId: opts?.opId,
    meta: { entity: "import", chunkSize: opts?.chunkSize ?? 25 },
    fn: async () => {
      assertCan(actor, "import", {
        type: "import",
        schoolId: actor.scope.schoolId,
        resourceId: "import",
      });

      const rawValidated = validateImportResult(result);
      const validated: ValidatedImport = validateImportResult({
        ...rawValidated,
        students: await optimizeStudentsPhotos(rawValidated.students),
      });
      const { school, gradingScale, classes, students } = validated;
      if (classes.length === 0 || students.length === 0) {
        throw new ValidationError({
          code: "EMPTY_IMPORT_ROSTER",
          userMessage: {
            bn: "ইমপোর্ট প্রত্যাখ্যান করা হয়েছে: কমপক্ষে ১টি শ্রেণি ও ১ জন শিক্ষার্থী থাকতে হবে",
            en: "Import rejected: at least 1 class and 1 student are required",
          },
        });
      }

      const schoolId = actor.scope.schoolId;
      const repo = createScopedRepositories(actor.scope);
      const chunkSize = Math.max(1, Math.floor(opts?.chunkSize ?? 25));
      const payloadHash =
        opts?.contentHash ?? computeImportContentHash(validated);
      const jobId =
        opts?.jobId?.trim() ||
        `import_${schoolId}_${payloadHash.slice(7, 19)}_${students.length}`;

      if (opts?.opId) {
        const replayed = await getIdempotentReplayIfExists<ChunkedImportResult>(
          {
            opId: opts.opId,
            actor,
            operation: "importRosterChunked",
            payload: { jobId, payloadHash, chunkSize },
          },
        );
        if (replayed) {
          return replayed;
        }
      }

      let job = await repo.importJobs.get(jobId);
      let resumed = false;

      if (job) {
        if (job.payloadHash !== payloadHash) {
          throw new ValidationError({
            code: "IMPORT_JOB_HASH_MISMATCH",
            userMessage: {
              bn: "পুনরুদ্ধারযোগ্য ইমপোর্ট ডেটা পূর্বের কাজের সাথে মেলে না (payloadHash mismatch)",
              en: "Chunked import payloadHash mismatch against resumable job",
            },
            context: { jobId },
          });
        }
        if (job.status === "completed") {
          return {
            job,
            resumed: true,
            committed: true,
            alreadyImported: true,
            message:
              "এই ফাইলটি ইতিমধ্যেই ইমপোর্ট করা হয়েছে — কোনো নতুন পরিবর্তন নেই।",
          };
        }
        resumed = job.nextChunkIndex > 0;
      }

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

      for (
        let chunkIdx = job.nextChunkIndex;
        chunkIdx < totalChunks;
        chunkIdx++
      ) {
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
            [
              db.students,
              db.importJobs,
              db.meta,
              db.auditLogs,
              db.processedOps,
              db.syncOutbox,
            ],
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
                await db.meta.put({
                  key: `lastImportHash:${schoolId}`,
                  value: payloadHash,
                  updatedAt: nowIso,
                });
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
                    contentHash: payloadHash,
                  },
                });
                if (opts?.opId) {
                  await runIdempotentInTx({
                    opId: opts.opId,
                    actor,
                    operation: "importRosterChunked",
                    payload: { jobId, payloadHash, chunkSize },
                    fn: async ({ opId }) => {
                      await enqueueOutboxInTx({
                        opId,
                        actor,
                        entity: "batch_import",
                        entityId: schoolId,
                        operation: "batch_import",
                        payload: {
                          kind: "importRosterChunked",
                          jobId,
                          contentHash: payloadHash,
                          students: students.length,
                          classes: classes.length,
                          gradingScale: gradingScale.length,
                        },
                      });
                      return {
                        job: nextJobState,
                        resumed,
                        committed: true,
                      };
                    },
                  });
                } else {
                  await enqueueOutboxInTx({
                    opId: generateUuidV7(),
                    actor,
                    entity: "batch_import",
                    entityId: schoolId,
                    operation: "batch_import",
                    payload: {
                      kind: "importRosterChunked",
                      jobId,
                      contentHash: payloadHash,
                      students: students.length,
                      classes: classes.length,
                      gradingScale: gradingScale.length,
                    },
                  });
                }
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
    },
  });
}

export async function loadDemoData(
  actor: Actor,
  opts?: { replace?: boolean; opId?: string },
): Promise<boolean> {
  return runLoggedServiceCall({
    actor,
    operation: "loadDemoData",
    opId: opts?.opId,
    meta: { entity: "import", replace: Boolean(opts?.replace) },
    fn: async () => {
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
          db.processedOps,
          db.syncOutbox,
        ],
        async () => {
          const { result } = await runIdempotentInTx({
            opId: opts?.opId,
            actor,
            operation: "loadDemoData",
            payload: { replace: Boolean(opts?.replace) },
            fn: async ({ opId }) => {
              if (opts?.replace) {
                await captureSnapshotInTx(
                  "নমুনা ডেটা লোডের পূর্বে",
                  actor.scope.schoolId,
                );
              }
              const didLoad = await applyValidatedDemoSeed(seed, {
                replace: Boolean(opts?.replace),
              });
              if (didLoad) {
                await appendAuditEntry({
                  actor,
                  action: "import",
                  resourceType: "import",
                  resourceId: "demo-seed",
                  before: null,
                  after: { demoSeed: true, replace: Boolean(opts?.replace) },
                });
                await enqueueOutboxInTx({
                  opId,
                  actor,
                  entity: "batch_import",
                  entityId: actor.scope.schoolId,
                  operation: "batch_import",
                  payload: {
                    kind: "loadDemoData",
                    replace: Boolean(opts?.replace),
                  },
                });
              }
              return didLoad;
            },
          });
          loaded = result;
        },
      );
      return loaded;
    },
  });
}

export async function restoreSnapshotById(
  actor: Actor,
  snapshotId: number,
  opts?: { opId?: string },
): Promise<void> {
  return runLoggedServiceCall({
    actor,
    operation: "restoreSnapshotById",
    opId: opts?.opId,
    meta: { entity: "backup", snapshotId },
    fn: async () => {
      assertCan(actor, "restore", {
        type: "backup",
        schoolId: actor.scope.schoolId,
        resourceId: `snapshot:${snapshotId}`,
      });

      const repo = createScopedRepositories(actor.scope);
      const snap = await repo.snapshots.get(snapshotId);
      if (!snap) {
        throw new NotFoundError({
          code: "SNAPSHOT_NOT_FOUND",
          userMessage: {
            bn: "স্ন্যাপশট খুঁজে পাওয়া যায়নি",
            en: `Snapshot ${snapshotId} not found`,
          },
          context: { snapshotId },
        });
      }
      // Parse before opening the tx (lazy-import await would kill it).
      const rawSnapBackup = await parseBackup(snap.json);
      const parsedBackup = {
        ...rawSnapBackup,
        students: await optimizeStudentsPhotos(rawSnapBackup.students),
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
          db.meta,
          db.auditLogs,
          db.processedOps,
          db.syncOutbox,
        ],
        async () => {
          await runIdempotentInTx({
            opId: opts?.opId,
            actor,
            operation: "restoreSnapshotById",
            payload: { snapshotId },
            fn: async ({ opId }) => {
              await captureSnapshotInTx(
                "স্ন্যাপশট পুনরুদ্ধারের পূর্বে",
                actor.scope.schoolId,
              );
              await applyParsedBackup(parsedBackup);
              await db.meta.delete(`lastImportHash:${actor.scope.schoolId}`);
              await appendAuditEntry({
                actor,
                action: "restore",
                resourceType: "backup",
                resourceId: `snapshot:${snapshotId}`,
                before: null,
                after: { snapshotId, reason: snap.reason },
              });
              await enqueueOutboxInTx({
                opId,
                actor,
                entity: "batch_import",
                entityId: actor.scope.schoolId,
                operation: "batch_import",
                payload: {
                  kind: "restoreSnapshotById",
                  snapshotId,
                  reason: snap.reason,
                },
              });
              return { snapshotId };
            },
          });
        },
      );
    },
  });
}

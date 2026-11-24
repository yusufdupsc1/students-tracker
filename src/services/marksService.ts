import { db } from "../db/schema";
import { captureSnapshotInTx } from "../db/snapshots";
import { assertCan, type Actor } from "../auth/policy";
import {
  generateUuidV7,
  sanitizeLegacyFlnScores,
  validateMtrRecord,
  unwrapResult,
} from "../domain";
import {
  saveFlnPhaseBatch as saveFlnPhaseBatchLib,
  saveFlnRubricScores,
  saveStudentTermMarks,
  type FlnStudentPatch,
  type RawAssessmentSplit,
  type SaveFlnRubricScoresParams,
  type SaveStudentTermMarksParams,
} from "../lib/marksEntry";
import type { FLNPhase, FLNSubject } from "../lib/flnSkills";
import { computeSplitTotal, getSubjectMarkSplit } from "../lib/assessmentSplit";
import { getActiveSubjects } from "../lib/calculations";
import { parseLocalizedNumber } from "../lib/numerals";
import { validateMarkInput } from "../lib/marksEntry";
import { appendAuditEntry } from "../repositories/auditRepo";
import { runIdempotentInTx } from "../repositories/idempotencyRepo";
import { enqueueOutboxInTx } from "../repositories/outboxRepo";
import { createScopedRepositories } from "../repositories/scopedRepo";
import { NotFoundError, ValidationError } from "../lib/errors";
import type {
  ClassConfig,
  FLNPhaseRecord,
  MTRRecord,
  Student,
  SubjectAssessmentSplit,
  TermKey,
} from "../types";

async function enqueueStudentMarksOutboxInTx(params: {
  opId: string;
  actor: Actor;
  before: Student | undefined;
  saved: Student;
}): Promise<void> {
  await enqueueOutboxInTx({
    opId: params.opId,
    actor: params.actor,
    entity: "marks",
    entityId: params.saved.id,
    classId: params.saved.classId,
    operation: "upsert",
    baseVersion: params.before?.version,
    baseSnapshot: params.before
      ? { marks: params.before.marks, termMarks: params.before.termMarks }
      : undefined,
    payload: {
      id: params.saved.id,
      classId: params.saved.classId,
      roll: params.saved.roll,
      name: params.saved.name,
      marks: params.saved.marks,
      termMarks: params.saved.termMarks,
      version: params.saved.version,
      updatedAt: params.saved.updatedAt,
    },
  });
}

async function enqueueFlnOutboxInTx(params: {
  opId: string;
  actor: Actor;
  before: FLNPhaseRecord | undefined;
  saved: FLNPhaseRecord;
}): Promise<void> {
  await enqueueOutboxInTx({
    opId: params.opId,
    actor: params.actor,
    entity: "fln",
    entityId: params.saved.id,
    classId: params.saved.classId,
    operation: "upsert",
    baseVersion: params.before?.version,
    baseSnapshot: params.before ? { scores: params.before.scores } : undefined,
    payload: { ...params.saved },
  });
}

export async function saveMarks(
  actor: Actor,
  params: SaveStudentTermMarksParams & { opId?: string | undefined },
): Promise<Student> {
  assertCan(actor, "update", {
    type: "marks",
    schoolId: actor.scope.schoolId,
    classId: params.classConfig.id,
    resourceId: params.studentId,
  });

  const repo = createScopedRepositories(actor.scope);
  let saved!: Student;

  await db.transaction(
    "rw",
    [db.students, db.auditLogs, db.processedOps, db.syncOutbox],
    async () => {
      const { result } = await runIdempotentInTx({
        opId: params.opId,
        actor,
        operation: "saveMarks",
        payload: {
          studentId: params.studentId,
          classId: params.classConfig.id,
          term: params.term,
          rawMarks: params.rawMarks,
          rawSplits: params.rawSplits ?? null,
          expectedVersion: params.expectedVersion ?? null,
        },
        fn: async ({ opId }) => {
          const before = await repo.students.get(params.studentId);
          const nextStudent = await saveStudentTermMarks(params);

          await appendAuditEntry({
            actor,
            action: "update",
            resourceType: "marks",
            resourceId: nextStudent.id,
            classId: nextStudent.classId,
            before: before
              ? { marks: before.marks, termMarks: before.termMarks }
              : null,
            after: {
              marks: nextStudent.marks,
              termMarks: nextStudent.termMarks,
            },
          });
          await enqueueStudentMarksOutboxInTx({
            opId,
            actor,
            before,
            saved: nextStudent,
          });
          return nextStudent;
        },
      });
      saved = result;
    },
  );

  return saved;
}

export const saveStudentTermMarksAuthorized = saveMarks;

export interface ClassMarksBatchRow {
  studentId: string;
  rawMarks: Record<string, string>;
  rawSplits?: Record<string, RawAssessmentSplit> | undefined;
  expectedVersion?: number | undefined;
}

/**
 * All-or-nothing batch marks save across multiple students in one class.
 * Any validation error, OCC ConflictError, or write failure rolls back every row.
 */
export async function saveClassMarksBatch(
  actor: Actor,
  params: {
    classConfig: ClassConfig;
    term: TermKey;
    rows: ClassMarksBatchRow[];
    opId?: string | undefined;
  },
): Promise<Student[]> {
  assertCan(actor, "update", {
    type: "marks",
    schoolId: actor.scope.schoolId,
    classId: params.classConfig.id,
  });

  if (params.rows.length === 0) return [];

  const active = getActiveSubjects(params.classConfig);
  const subjectByName = new Map(active.map((s) => [s.name, s]));
  const repo = createScopedRepositories(actor.scope);

  const parsedRows = params.rows.map((row) => {
    const parsedEntries: Record<string, number | null> = {};
    for (const [subName, raw] of Object.entries(row.rawMarks)) {
      const sub = subjectByName.get(subName);
      if (!sub) continue;
      const trimmed = (raw ?? "").trim();
      if (trimmed === "") {
        parsedEntries[subName] = null;
        continue;
      }
      const v = validateMarkInput(trimmed, sub.fullMarks, false);
      if (v.isError) {
        throw new ValidationError({
          code: "INVALID_MARK_INPUT",
          userMessage: {
            bn: `${sub.name}: ${v.message ?? "সঠিক নম্বর দিন"}`,
            en: `${sub.name}: invalid mark input`,
          },
          context: { subject: sub.name, studentId: row.studentId },
        });
      }
      const parsed = parseLocalizedNumber(trimmed);
      if (parsed == null || !Number.isFinite(parsed)) {
        throw new ValidationError({
          code: "INVALID_MARK_INPUT",
          userMessage: {
            bn: `${sub.name}: সঠিক সংখ্যা দিন`,
            en: `${sub.name}: numeric mark required`,
          },
          context: { subject: sub.name, studentId: row.studentId },
        });
      }
      parsedEntries[subName] = parsed;
    }
    const parsedSplits: Record<string, SubjectAssessmentSplit> = {};
    if (row.rawSplits) {
      for (const [subName, rawPair] of Object.entries(row.rawSplits)) {
        const sub = subjectByName.get(subName);
        if (!sub) continue;
        const limits = getSubjectMarkSplit(
          sub.fullMarks,
          params.classConfig.id,
        );
        const parsePart = (
          rawVal: string,
          maxVal: number,
          partLabel: string,
        ): number | null => {
          const t = (rawVal ?? "").trim();
          if (t === "") return null;
          const v = validateMarkInput(t, maxVal, false);
          if (v.isError) {
            throw new ValidationError({
              code: "INVALID_MARK_INPUT",
              userMessage: {
                bn: `${sub.name} (${partLabel}): ${v.message ?? "সঠিক নম্বর দিন"}`,
                en: `${sub.name} (${partLabel}): invalid mark input`,
              },
              context: { subject: sub.name, studentId: row.studentId },
            });
          }
          const num = parseLocalizedNumber(t);
          if (num == null || !Number.isFinite(num)) {
            throw new ValidationError({
              code: "INVALID_MARK_INPUT",
              userMessage: {
                bn: `${sub.name} (${partLabel}): সঠিক সংখ্যা দিন`,
                en: `${sub.name} (${partLabel}): numeric mark required`,
              },
              context: { subject: sub.name, studentId: row.studentId },
            });
          }
          return num;
        };
        const fVal = parsePart(
          rawPair.formative,
          limits.formativeFull,
          "ধারাবাহিক",
        );
        const sVal = parsePart(
          rawPair.summative,
          limits.summativeFull,
          "সামষ্টিক",
        );
        parsedSplits[subName] = { formative: fVal, summative: sVal };
        parsedEntries[subName] = computeSplitTotal(fVal, sVal);
      }
    }
    return {
      studentId: row.studentId,
      expectedVersion: row.expectedVersion,
      parsedEntries,
      parsedSplits,
    };
  });

  let savedStudents: Student[] = [];
  await db.transaction(
    "rw",
    [db.students, db.auditLogs, db.processedOps, db.syncOutbox],
    async () => {
      const { result } = await runIdempotentInTx({
        opId: params.opId,
        actor,
        operation: "saveClassMarksBatch",
        payload: {
          classId: params.classConfig.id,
          term: params.term,
          rows: params.rows,
        },
        fn: async ({ opId }) => {
          const out: Student[] = [];
          let isFirst = true;
          for (const row of parsedRows) {
            const existing = await repo.students.get(row.studentId);
            if (!existing) {
              throw new NotFoundError({
                code: "STUDENT_NOT_FOUND",
                userMessage: {
                  bn: "শিক্ষার্থী পাওয়া যায়নি",
                  en: `Student "${row.studentId}" not found`,
                },
                context: { studentId: row.studentId },
              });
            }
            const existingTermMarks = existing.termMarks ?? {
              term1: existing.marks ?? {},
              term2: {},
              term3: {},
            };
            const currentMarks = { ...(existingTermMarks[params.term] ?? {}) };
            for (const [subName, val] of Object.entries(row.parsedEntries)) {
              currentMarks[subName] = val;
            }
            const existingSplitAll = existingTermMarks.split ?? {};
            const currentSplit = { ...(existingSplitAll[params.term] ?? {}) };
            for (const [subName, splitVal] of Object.entries(
              row.parsedSplits,
            )) {
              currentSplit[subName] = splitVal;
            }
            const hasSplitEntries = Object.keys(currentSplit).length > 0;
            const updatedTermMarks = {
              ...existingTermMarks,
              [params.term]: currentMarks,
              ...(hasSplitEntries
                ? {
                    split: {
                      ...existingSplitAll,
                      [params.term]: currentSplit,
                    },
                  }
                : {}),
            };
            const candidate: Student = {
              ...existing,
              marks:
                params.term === "term1" ? currentMarks : (existing.marks ?? {}),
              termMarks: updatedTermMarks,
            };
            const { saved, before } = await repo.students.putWithOcc(
              candidate,
              row.expectedVersion,
            );
            out.push(saved);

            await appendAuditEntry({
              actor,
              action: "update",
              resourceType: "marks",
              resourceId: saved.id,
              classId: saved.classId,
              before: before
                ? { marks: before.marks, termMarks: before.termMarks }
                : null,
              after: { marks: saved.marks, termMarks: saved.termMarks },
            });
            await enqueueStudentMarksOutboxInTx({
              opId: isFirst ? opId : generateUuidV7(),
              actor,
              before,
              saved,
            });
            isFirst = false;
          }
          return out;
        },
      });
      savedStudents = result;
    },
  );

  return savedStudents;
}

/**
 * Atomic all-or-nothing copy of term marks across students in one class.
 */
export async function copyTermMarks(
  actor: Actor,
  params: {
    classConfig: ClassConfig;
    fromTerm: TermKey;
    toTerm: TermKey;
    studentIds: string[];
    captureUndoSnapshot?: boolean;
    opId?: string;
  },
): Promise<{ updatedCount: number; snapshotId?: number | undefined }> {
  assertCan(actor, "update", {
    type: "marks",
    schoolId: actor.scope.schoolId,
    classId: params.classConfig.id,
  });

  const active = getActiveSubjects(params.classConfig);
  const repo = createScopedRepositories(actor.scope);
  let outcome: { updatedCount: number; snapshotId?: number | undefined } = {
    updatedCount: 0,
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
      db.auditLogs,
      db.processedOps,
      db.syncOutbox,
    ],
    async () => {
      const { result } = await runIdempotentInTx({
        opId: params.opId,
        actor,
        operation: "copyTermMarks",
        payload: {
          classId: params.classConfig.id,
          fromTerm: params.fromTerm,
          toTerm: params.toTerm,
          studentIds: params.studentIds,
        },
        fn: async ({ opId }) => {
          let snapshotId: number | undefined;
          let updatedCount = 0;
          let isFirst = true;
          if (params.captureUndoSnapshot && params.studentIds.length > 0) {
            snapshotId = await captureSnapshotInTx(
              `${params.fromTerm} থেকে ${params.toTerm}-এ নম্বর কপি`,
              actor.scope.schoolId,
            );
          }

          for (const studentId of params.studentIds) {
            const existing = await repo.students.get(studentId);
            if (!existing) continue;
            const existingTermMarks = existing.termMarks ?? {
              term1: existing.marks ?? {},
              term2: {},
              term3: {},
            };
            const prevMarks =
              existingTermMarks[params.fromTerm] ??
              (params.fromTerm === "term1" ? existing.marks : undefined);
            if (!prevMarks) continue;

            const currentMarks = {
              ...(existingTermMarks[params.toTerm] ?? {}),
            };
            for (const sub of active) {
              const prevVal = prevMarks[sub.name];
              if (prevVal != null) {
                currentMarks[sub.name] = prevVal;
              }
            }
            const updatedTermMarks = {
              ...existingTermMarks,
              [params.toTerm]: currentMarks,
            };
            const { saved, before } = await repo.students.putWithOcc({
              ...existing,
              marks:
                params.toTerm === "term1"
                  ? currentMarks
                  : (existing.marks ?? {}),
              termMarks: updatedTermMarks,
            });
            updatedCount += 1;

            await appendAuditEntry({
              actor,
              action: "update",
              resourceType: "marks",
              resourceId: saved.id,
              classId: saved.classId,
              before: before ? { termMarks: before.termMarks } : null,
              after: {
                termMarks: saved.termMarks,
                copiedFrom: params.fromTerm,
              },
            });
            await enqueueStudentMarksOutboxInTx({
              opId: isFirst ? opId : generateUuidV7(),
              actor,
              before,
              saved,
            });
            isFirst = false;
          }
          return { updatedCount, snapshotId };
        },
      });
      outcome = result;
    },
  );

  return outcome;
}

/**
 * Atomic all-or-nothing fill of unentered subjects with explicit null ("blank")
 * across a list of students in one class.
 */
export async function fillAbsentMarksAsBlank(
  actor: Actor,
  params: {
    classConfig: ClassConfig;
    term: TermKey;
    studentIds: string[];
    captureUndoSnapshot?: boolean;
    opId?: string;
  },
): Promise<{ updatedCount: number; snapshotId?: number | undefined }> {
  assertCan(actor, "update", {
    type: "marks",
    schoolId: actor.scope.schoolId,
    classId: params.classConfig.id,
  });

  const active = getActiveSubjects(params.classConfig);
  const repo = createScopedRepositories(actor.scope);
  let outcome: { updatedCount: number; snapshotId?: number | undefined } = {
    updatedCount: 0,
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
      db.auditLogs,
      db.processedOps,
      db.syncOutbox,
    ],
    async () => {
      const { result } = await runIdempotentInTx({
        opId: params.opId,
        actor,
        operation: "fillAbsentMarksAsBlank",
        payload: {
          classId: params.classConfig.id,
          term: params.term,
          studentIds: params.studentIds,
        },
        fn: async ({ opId }) => {
          let snapshotId: number | undefined;
          let updatedCount = 0;
          let isFirst = true;
          if (params.captureUndoSnapshot && params.studentIds.length > 0) {
            snapshotId = await captureSnapshotInTx(
              `${params.term} অনুপস্থিত শিক্ষার্থীদের খালি চিহ্নিত`,
              actor.scope.schoolId,
            );
          }

          for (const studentId of params.studentIds) {
            const existing = await repo.students.get(studentId);
            if (!existing) continue;
            const existingTermMarks = existing.termMarks ?? {
              term1: existing.marks ?? {},
              term2: {},
              term3: {},
            };
            const currentMarks = { ...(existingTermMarks[params.term] ?? {}) };
            for (const sub of active) {
              if (currentMarks[sub.name] == null) {
                currentMarks[sub.name] = null;
              }
            }
            const updatedTermMarks = {
              ...existingTermMarks,
              [params.term]: currentMarks,
            };
            const { saved, before } = await repo.students.putWithOcc({
              ...existing,
              marks:
                params.term === "term1" ? currentMarks : (existing.marks ?? {}),
              termMarks: updatedTermMarks,
            });
            updatedCount += 1;

            await appendAuditEntry({
              actor,
              action: "update",
              resourceType: "marks",
              resourceId: saved.id,
              classId: saved.classId,
              before: before ? { termMarks: before.termMarks } : null,
              after: { termMarks: saved.termMarks, filledBlank: params.term },
            });
            await enqueueStudentMarksOutboxInTx({
              opId: isFirst ? opId : generateUuidV7(),
              actor,
              before,
              saved,
            });
            isFirst = false;
          }
          return { updatedCount, snapshotId };
        },
      });
      outcome = result;
    },
  );

  return outcome;
}

export async function saveFlnRubric(
  actor: Actor,
  params: SaveFlnRubricScoresParams & { opId?: string | undefined },
): Promise<FLNPhaseRecord> {
  assertCan(actor, "update", {
    type: "fln",
    schoolId:
      params.schoolId ?? params.student.schoolId ?? actor.scope.schoolId,
    classId: params.student.classId,
    resourceId: `${params.student.id}_${params.phase}_${params.subject}`,
  });

  const repo = createScopedRepositories(actor.scope);
  let saved!: FLNPhaseRecord;

  await db.transaction(
    "rw",
    [db.flnPhases, db.auditLogs, db.processedOps, db.syncOutbox],
    async () => {
      const { result } = await runIdempotentInTx({
        opId: params.opId,
        actor,
        operation: "saveFlnRubric",
        payload: {
          studentId: params.student.id,
          phase: params.phase,
          subject: params.subject,
          rawScores: params.rawScores,
          expectedVersion: params.expectedVersion ?? null,
        },
        fn: async ({ opId }) => {
          const before =
            (await db.flnPhases
              .where("[schoolId+studentId+phase+subject]")
              .equals([
                actor.scope.schoolId,
                params.student.id,
                params.phase,
                params.subject,
              ])
              .first()) ??
            (await repo.flnPhases.get(
              `${params.student.classId}_${params.student.roll}_${params.phase}_${params.subject}`,
            ));
          const nextRec = await saveFlnRubricScores({
            ...params,
            schoolId: actor.scope.schoolId,
          });

          await appendAuditEntry({
            actor,
            action: before ? "update" : "create",
            resourceType: "fln",
            resourceId: nextRec.id,
            classId: nextRec.classId,
            before: before ?? null,
            after: nextRec,
          });
          await enqueueFlnOutboxInTx({
            opId,
            actor,
            before,
            saved: nextRec,
          });
          return nextRec;
        },
      });
      saved = result;
    },
  );

  return saved;
}

export const saveFlnRubricAuthorized = saveFlnRubric;

export async function saveFlnPhaseBatch(
  actor: Actor,
  params: {
    classId: number;
    phase: FLNPhase;
    subject: FLNSubject;
    patches: FlnStudentPatch[];
    opId?: string;
  },
): Promise<string[]> {
  assertCan(actor, "update", {
    type: "fln",
    schoolId: actor.scope.schoolId,
    classId: params.classId,
  });

  let savedIds: string[] = [];
  await db.transaction(
    "rw",
    [db.flnPhases, db.auditLogs, db.processedOps, db.syncOutbox],
    async () => {
      const { result } = await runIdempotentInTx({
        opId: params.opId,
        actor,
        operation: "saveFlnPhaseBatch",
        payload: {
          classId: params.classId,
          phase: params.phase,
          subject: params.subject,
          patches: params.patches.map((p) => ({
            studentId: p.student.id,
            scoresPatch: p.scoresPatch,
            expectedVersion: p.expectedVersion ?? null,
          })),
        },
        fn: async ({ opId }) => {
          // Capture pre-update FLN records by natural key so ADR-003 conflict
          // resolution and outbox sync always receive accurate base snapshots.
          const beforeByStudent = new Map<string, FLNPhaseRecord | undefined>();
          for (const patch of params.patches) {
            const existing =
              (await db.flnPhases
                .where("[schoolId+studentId+phase+subject]")
                .equals([
                  actor.scope.schoolId,
                  patch.student.id,
                  params.phase,
                  params.subject,
                ])
                .first()) ??
              (await db.flnPhases.get(
                `${patch.student.classId}_${patch.student.roll}_${params.phase}_${params.subject}`,
              ));
            beforeByStudent.set(patch.student.id, existing);
          }

          const ids = await saveFlnPhaseBatchLib({
            ...params,
            schoolId: actor.scope.schoolId,
          });

          if (ids.length > 0) {
            await appendAuditEntry({
              actor,
              action: "update",
              resourceType: "fln",
              resourceId: `${params.classId}_${params.phase}_${params.subject}`,
              classId: params.classId,
              before: null,
              after: {
                count: ids.length,
                studentIds: ids,
                phase: params.phase,
                subject: params.subject,
              },
            });
            // Look up the persisted FLNPhaseRecord rows by natural key
            // (`ids` are studentIds, NOT flnPhases primary keys).
            let isFirst = true;
            for (const studentId of ids) {
              const patch = params.patches.find(
                (p) => p.student.id === studentId,
              );
              const rec =
                (await db.flnPhases
                  .where("[schoolId+studentId+phase+subject]")
                  .equals([
                    actor.scope.schoolId,
                    studentId,
                    params.phase,
                    params.subject,
                  ])
                  .first()) ??
                (patch
                  ? await db.flnPhases.get(
                      `${patch.student.classId}_${patch.student.roll}_${params.phase}_${params.subject}`,
                    )
                  : undefined);
              if (!rec) continue;
              await enqueueFlnOutboxInTx({
                opId: isFirst ? opId : generateUuidV7(),
                actor,
                before: beforeByStudent.get(studentId),
                saved: rec,
              });
              isFirst = false;
            }
          }
          return ids;
        },
      });
      savedIds = result;
    },
  );

  return savedIds;
}

export const saveFlnPhaseBatchAuthorized = saveFlnPhaseBatch;

export async function saveMtrBatch(
  actor: Actor,
  classId: number,
  updates: Array<MTRRecord & { expectedVersion?: number | undefined }>,
  opts?: { opId?: string | undefined },
): Promise<void> {
  assertCan(actor, "update", {
    type: "mtr",
    schoolId: actor.scope.schoolId,
    classId,
  });

  const repo = createScopedRepositories(actor.scope);
  const prepared = updates.map(({ expectedVersion, ...rec }) => {
    assertCan(actor, "update", {
      type: "mtr",
      schoolId: rec.schoolId ?? actor.scope.schoolId,
      classId: rec.classId,
      resourceId: rec.id,
    });
    const stamped: MTRRecord = { ...rec, schoolId: actor.scope.schoolId };
    unwrapResult(validateMtrRecord(stamped), "marksService.saveMtrBatch");
    return { stamped, expectedVersion };
  });

  await db.transaction(
    "rw",
    [db.mtrRecords, db.auditLogs, db.processedOps, db.syncOutbox],
    async () => {
      await runIdempotentInTx({
        opId: opts?.opId,
        actor,
        operation: "saveMtrBatch",
        payload: { classId, updates },
        fn: async ({ opId }) => {
          for (let i = 0; i < prepared.length; i += 1) {
            const entry = prepared[i];
            if (!entry) continue;
            const { stamped, expectedVersion } = entry;
            const { saved, before } = await repo.mtrRecords.putWithOcc(
              stamped,
              expectedVersion,
            );
            await appendAuditEntry({
              actor,
              action: before ? "update" : "create",
              resourceType: "mtr",
              resourceId: saved.id,
              classId: saved.classId,
              before: before ?? null,
              after: saved,
            });
            await enqueueOutboxInTx({
              opId: i === 0 ? opId : generateUuidV7(),
              actor,
              entity: "mtr",
              entityId: saved.id,
              classId: saved.classId,
              operation: "upsert",
              baseVersion: before?.version,
              baseSnapshot: before ? { ...before } : undefined,
              payload: { ...saved },
            });
          }
          return { count: prepared.length };
        },
      });
    },
  );
}

export const saveMtrBatchAuthorized = saveMtrBatch;

/**
 * Atomic copy of FLN phase scores from `fromPhase` -> `toPhase` across a class.
 */
export async function copyFlnPhaseScores(
  actor: Actor,
  params: {
    classId: number;
    fromPhase: FLNPhase;
    toPhase: FLNPhase;
    subject: FLNSubject;
    students: Student[];
    captureUndoSnapshot?: boolean;
    opId?: string;
  },
): Promise<{ updatedCount: number; snapshotId?: number | undefined }> {
  assertCan(actor, "update", {
    type: "fln",
    schoolId: actor.scope.schoolId,
    classId: params.classId,
  });

  const repo = createScopedRepositories(actor.scope);
  let outcome: { updatedCount: number; snapshotId?: number | undefined } = {
    updatedCount: 0,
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
      db.auditLogs,
      db.processedOps,
      db.syncOutbox,
    ],
    async () => {
      const { result } = await runIdempotentInTx({
        opId: params.opId,
        actor,
        operation: "copyFlnPhaseScores",
        payload: {
          classId: params.classId,
          fromPhase: params.fromPhase,
          toPhase: params.toPhase,
          subject: params.subject,
          studentIds: params.students.map((s) => s.id),
        },
        fn: async ({ opId }) => {
          let snapshotId: number | undefined;
          let updatedCount = 0;
          let isFirst = true;
          if (params.captureUndoSnapshot && params.students.length > 0) {
            snapshotId = await captureSnapshotInTx(
              `FLN ${params.toPhase} এর আগে ${params.fromPhase} থেকে কপি`,
              actor.scope.schoolId,
            );
          }

          for (const s of params.students) {
            const prevRec =
              (await db.flnPhases
                .where("[schoolId+studentId+phase+subject]")
                .equals([
                  actor.scope.schoolId,
                  s.id,
                  params.fromPhase,
                  params.subject,
                ])
                .first()) ??
              (await repo.flnPhases.get(
                `${params.classId}_${s.roll}_${params.fromPhase}_${params.subject}`,
              ));
            if (!prevRec?.scores) continue;

            const existing =
              (await db.flnPhases
                .where("[schoolId+studentId+phase+subject]")
                .equals([
                  actor.scope.schoolId,
                  s.id,
                  params.toPhase,
                  params.subject,
                ])
                .first()) ??
              (await repo.flnPhases.get(
                `${params.classId}_${s.roll}_${params.toPhase}_${params.subject}`,
              ));
            const scores: Record<string, number | null> = {
              ...sanitizeLegacyFlnScores(params.subject, existing?.scores),
              ...sanitizeLegacyFlnScores(params.subject, prevRec.scores),
            };
            const { saved, before } = await repo.flnPhases.putWithOcc({
              id: existing?.id ?? "",
              schoolId: actor.scope.schoolId,
              studentId: s.id,
              classId: params.classId,
              roll: s.roll,
              phase: params.toPhase,
              subject: params.subject,
              scores,
            });
            updatedCount += 1;

            await appendAuditEntry({
              actor,
              action: before ? "update" : "create",
              resourceType: "fln",
              resourceId: saved.id,
              classId: saved.classId,
              before: before ?? null,
              after: saved,
            });
            await enqueueFlnOutboxInTx({
              opId: isFirst ? opId : generateUuidV7(),
              actor,
              before,
              saved,
            });
            isFirst = false;
          }
          return { updatedCount, snapshotId };
        },
      });
      outcome = result;
    },
  );

  return outcome;
}

/**
 * Atomic fill of empty FLN skill slots as explicit `null` across a class.
 */
export async function fillAbsentFlnAsBlank(
  actor: Actor,
  params: {
    classId: number;
    phase: FLNPhase;
    subject: FLNSubject;
    students: Student[];
    subtaskKeys: string[];
    captureUndoSnapshot?: boolean;
    opId?: string;
  },
): Promise<{ updatedCount: number; snapshotId?: number | undefined }> {
  assertCan(actor, "update", {
    type: "fln",
    schoolId: actor.scope.schoolId,
    classId: params.classId,
  });

  const repo = createScopedRepositories(actor.scope);
  let outcome: { updatedCount: number; snapshotId?: number | undefined } = {
    updatedCount: 0,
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
      db.auditLogs,
      db.processedOps,
      db.syncOutbox,
    ],
    async () => {
      const { result } = await runIdempotentInTx({
        opId: params.opId,
        actor,
        operation: "fillAbsentFlnAsBlank",
        payload: {
          classId: params.classId,
          phase: params.phase,
          subject: params.subject,
          studentIds: params.students.map((s) => s.id),
          subtaskKeys: params.subtaskKeys,
        },
        fn: async ({ opId }) => {
          let snapshotId: number | undefined;
          let updatedCount = 0;
          let isFirst = true;
          if (params.captureUndoSnapshot && params.students.length > 0) {
            snapshotId = await captureSnapshotInTx(
              "FLN অনুপস্থিত শিক্ষার্থীদের খালি চিহ্নিত",
              actor.scope.schoolId,
            );
          }

          for (const s of params.students) {
            const existing =
              (await db.flnPhases
                .where("[schoolId+studentId+phase+subject]")
                .equals([
                  actor.scope.schoolId,
                  s.id,
                  params.phase,
                  params.subject,
                ])
                .first()) ??
              (await repo.flnPhases.get(
                `${params.classId}_${s.roll}_${params.phase}_${params.subject}`,
              ));
            const scores: Record<string, number | null> = {
              ...sanitizeLegacyFlnScores(params.subject, existing?.scores),
            };
            for (const key of params.subtaskKeys) {
              if (scores[key] == null) {
                scores[key] = null;
              }
            }
            const { saved, before } = await repo.flnPhases.putWithOcc({
              id: existing?.id ?? "",
              schoolId: actor.scope.schoolId,
              studentId: s.id,
              classId: params.classId,
              roll: s.roll,
              phase: params.phase,
              subject: params.subject,
              scores,
            });
            updatedCount += 1;

            await appendAuditEntry({
              actor,
              action: before ? "update" : "create",
              resourceType: "fln",
              resourceId: saved.id,
              classId: saved.classId,
              before: before ?? null,
              after: saved,
            });
            await enqueueFlnOutboxInTx({
              opId: isFirst ? opId : generateUuidV7(),
              actor,
              before,
              saved,
            });
            isFirst = false;
          }
          return { updatedCount, snapshotId };
        },
      });
      outcome = result;
    },
  );

  return outcome;
}

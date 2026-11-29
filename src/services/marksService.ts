import { db } from "../db/schema";
import { captureSnapshotInTx } from "../db/snapshots";
import { assertCan, type Actor } from "../auth/policy";
import { validateMtrRecord, unwrapResult } from "../domain";
import {
  saveFlnPhaseBatch as saveFlnPhaseBatchLib,
  saveFlnRubricScores,
  saveStudentTermMarks,
  type FlnStudentPatch,
  type SaveFlnRubricScoresParams,
  type SaveStudentTermMarksParams,
} from "../lib/marksEntry";
import type { FLNPhase, FLNSubject } from "../lib/flnSkills";
import { getActiveSubjects } from "../lib/calculations";
import { parseLocalizedNumber } from "../lib/numerals";
import { validateMarkInput } from "../lib/marksEntry";
import { appendAuditEntry } from "../repositories/auditRepo";
import { createScopedRepositories } from "../repositories/scopedRepo";
import type {
  ClassConfig,
  FLNPhaseRecord,
  MTRRecord,
  Student,
  TermKey,
} from "../types";

export async function saveMarks(
  actor: Actor,
  params: SaveStudentTermMarksParams,
): Promise<Student> {
  assertCan(actor, "update", {
    type: "marks",
    schoolId: actor.scope.schoolId,
    classId: params.classConfig.id,
    resourceId: params.studentId,
  });

  const repo = createScopedRepositories(actor.scope);
  let saved!: Student;

  await db.transaction("rw", [db.students, db.auditLogs], async () => {
    const before = await repo.students.get(params.studentId);
    saved = await saveStudentTermMarks(params);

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
  });

  return saved;
}

export const saveStudentTermMarksAuthorized = saveMarks;

export interface ClassMarksBatchRow {
  studentId: string;
  rawMarks: Record<string, string>;
  expectedVersion?: number;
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

  // Pre-parse & validate all inputs before mutating DB.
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
        throw new Error(`${sub.name}: ${v.message ?? "সঠিক নম্বর দিন"}`);
      }
      const parsed = parseLocalizedNumber(trimmed);
      if (parsed == null || !Number.isFinite(parsed)) {
        throw new Error(`${sub.name}: সঠিক সংখ্যা দিন`);
      }
      parsedEntries[subName] = parsed;
    }
    return {
      studentId: row.studentId,
      expectedVersion: row.expectedVersion,
      parsedEntries,
    };
  });

  const savedStudents: Student[] = [];
  await db.transaction("rw", [db.students, db.auditLogs], async () => {
    for (const row of parsedRows) {
      const existing = await repo.students.get(row.studentId);
      if (!existing) {
        throw new Error("শিক্ষার্থী পাওয়া যায়নি");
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
      const updatedTermMarks = {
        ...existingTermMarks,
        [params.term]: currentMarks,
      };
      const candidate: Student = {
        ...existing,
        marks: params.term === "term1" ? currentMarks : (existing.marks ?? {}),
        termMarks: updatedTermMarks,
      };
      const { saved, before } = await repo.students.putWithOcc(
        candidate,
        row.expectedVersion,
      );
      savedStudents.push(saved);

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
    }
  });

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
  },
): Promise<{ updatedCount: number; snapshotId?: number }> {
  assertCan(actor, "update", {
    type: "marks",
    schoolId: actor.scope.schoolId,
    classId: params.classConfig.id,
  });

  const active = getActiveSubjects(params.classConfig);
  const repo = createScopedRepositories(actor.scope);
  let snapshotId: number | undefined;
  let updatedCount = 0;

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

        const currentMarks = { ...(existingTermMarks[params.toTerm] ?? {}) };
        for (const sub of active) {
          if (prevMarks[sub.name] != null) {
            currentMarks[sub.name] = prevMarks[sub.name];
          }
        }
        const updatedTermMarks = {
          ...existingTermMarks,
          [params.toTerm]: currentMarks,
        };
        const { saved, before } = await repo.students.putWithOcc({
          ...existing,
          marks:
            params.toTerm === "term1" ? currentMarks : (existing.marks ?? {}),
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
          after: { termMarks: saved.termMarks, copiedFrom: params.fromTerm },
        });
      }
    },
  );

  return { updatedCount, snapshotId };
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
  },
): Promise<{ updatedCount: number; snapshotId?: number }> {
  assertCan(actor, "update", {
    type: "marks",
    schoolId: actor.scope.schoolId,
    classId: params.classConfig.id,
  });

  const active = getActiveSubjects(params.classConfig);
  const repo = createScopedRepositories(actor.scope);
  let snapshotId: number | undefined;
  let updatedCount = 0;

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
      }
    },
  );

  return { updatedCount, snapshotId };
}

export async function saveFlnRubric(
  actor: Actor,
  params: SaveFlnRubricScoresParams,
): Promise<FLNPhaseRecord> {
  assertCan(actor, "update", {
    type: "fln",
    schoolId:
      params.schoolId ?? params.student.schoolId ?? actor.scope.schoolId,
    classId: params.student.classId,
    resourceId: `${params.student.classId}_${params.student.roll}_${params.phase}_${params.subject}`,
  });

  const repo = createScopedRepositories(actor.scope);
  const id = `${params.student.classId}_${params.student.roll}_${params.phase}_${params.subject}`;
  let saved!: FLNPhaseRecord;

  await db.transaction("rw", [db.flnPhases, db.auditLogs], async () => {
    const before = await repo.flnPhases.get(id);
    saved = await saveFlnRubricScores({
      ...params,
      schoolId: actor.scope.schoolId,
    });

    await appendAuditEntry({
      actor,
      action: before ? "update" : "create",
      resourceType: "fln",
      resourceId: saved.id,
      classId: saved.classId,
      before: before ?? null,
      after: saved,
    });
  });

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
  },
): Promise<string[]> {
  assertCan(actor, "update", {
    type: "fln",
    schoolId: actor.scope.schoolId,
    classId: params.classId,
  });

  let savedIds: string[] = [];
  await db.transaction("rw", [db.flnPhases, db.auditLogs], async () => {
    savedIds = await saveFlnPhaseBatchLib({
      ...params,
      schoolId: actor.scope.schoolId,
    });

    if (savedIds.length > 0) {
      await appendAuditEntry({
        actor,
        action: "update",
        resourceType: "fln",
        resourceId: `${params.classId}_${params.phase}_${params.subject}`,
        classId: params.classId,
        before: null,
        after: {
          count: savedIds.length,
          studentIds: savedIds,
          phase: params.phase,
          subject: params.subject,
        },
      });
    }
  });

  return savedIds;
}

export const saveFlnPhaseBatchAuthorized = saveFlnPhaseBatch;

export async function saveMtrBatch(
  actor: Actor,
  classId: number,
  updates: Array<MTRRecord & { expectedVersion?: number }>,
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

  await db.transaction("rw", [db.mtrRecords, db.auditLogs], async () => {
    for (const { stamped, expectedVersion } of prepared) {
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
    }
  });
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
  },
): Promise<{ updatedCount: number; snapshotId?: number }> {
  assertCan(actor, "update", {
    type: "fln",
    schoolId: actor.scope.schoolId,
    classId: params.classId,
  });

  const repo = createScopedRepositories(actor.scope);
  let snapshotId: number | undefined;
  let updatedCount = 0;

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
      if (params.captureUndoSnapshot && params.students.length > 0) {
        snapshotId = await captureSnapshotInTx(
          `FLN ${params.toPhase} এর আগে ${params.fromPhase} থেকে কপি`,
          actor.scope.schoolId,
        );
      }

      for (const s of params.students) {
        const prevId = `${params.classId}_${s.roll}_${params.fromPhase}_${params.subject}`;
        const prevRec = await repo.flnPhases.get(prevId);
        if (!prevRec?.scores) continue;

        const targetId = `${params.classId}_${s.roll}_${params.toPhase}_${params.subject}`;
        const existing = await repo.flnPhases.get(targetId);
        const scores: Record<string, number | null> = {
          ...(existing?.scores ?? {}),
          ...prevRec.scores,
        };
        const { saved, before } = await repo.flnPhases.putWithOcc({
          id: targetId,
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
      }
    },
  );

  return { updatedCount, snapshotId };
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
  },
): Promise<{ updatedCount: number; snapshotId?: number }> {
  assertCan(actor, "update", {
    type: "fln",
    schoolId: actor.scope.schoolId,
    classId: params.classId,
  });

  const repo = createScopedRepositories(actor.scope);
  let snapshotId: number | undefined;
  let updatedCount = 0;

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
      if (params.captureUndoSnapshot && params.students.length > 0) {
        snapshotId = await captureSnapshotInTx(
          "FLN অনুপস্থিত শিক্ষার্থীদের খালি চিহ্নিত",
          actor.scope.schoolId,
        );
      }

      for (const s of params.students) {
        const targetId = `${params.classId}_${s.roll}_${params.phase}_${params.subject}`;
        const existing = await repo.flnPhases.get(targetId);
        const scores: Record<string, number | null> = {
          ...(existing?.scores ?? {}),
        };
        for (const key of params.subtaskKeys) {
          if (scores[key] == null) {
            scores[key] = null;
          }
        }
        const { saved, before } = await repo.flnPhases.putWithOcc({
          id: targetId,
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
      }
    },
  );

  return { updatedCount, snapshotId };
}

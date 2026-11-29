import { db } from "../db/schema";
import { assertCan, type Actor } from "../auth/policy";
import { validateMtrRecord, unwrapResult } from "../domain";
import {
  saveFlnPhaseBatch,
  saveFlnRubricScores,
  saveStudentTermMarks,
  type FlnStudentPatch,
  type SaveFlnRubricScoresParams,
  type SaveStudentTermMarksParams,
} from "../lib/marksEntry";
import type { FLNPhase, FLNSubject } from "../lib/flnSkills";
import { appendAuditEntry } from "../repositories/auditRepo";
import { createScopedRepositories } from "../repositories/scopedRepo";
import type { FLNPhaseRecord, MTRRecord, Student } from "../types";

export async function saveStudentTermMarksAuthorized(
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
  const before = await repo.students.get(params.studentId);
  const saved = await saveStudentTermMarks(params);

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

  return saved;
}

export async function saveFlnRubricAuthorized(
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
  const before = await repo.flnPhases.get(id);
  const saved = await saveFlnRubricScores({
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

  return saved;
}

export async function saveFlnPhaseBatchAuthorized(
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

  const savedIds = await saveFlnPhaseBatch({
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

  return savedIds;
}

export async function saveMtrBatchAuthorized(
  actor: Actor,
  classId: number,
  updates: MTRRecord[],
): Promise<void> {
  assertCan(actor, "update", {
    type: "mtr",
    schoolId: actor.scope.schoolId,
    classId,
  });

  const repo = createScopedRepositories(actor.scope);
  const prepared = updates.map((rec) => {
    assertCan(actor, "update", {
      type: "mtr",
      schoolId: rec.schoolId ?? actor.scope.schoolId,
      classId: rec.classId,
      resourceId: rec.id,
    });
    const stamped: MTRRecord = { ...rec, schoolId: actor.scope.schoolId };
    unwrapResult(validateMtrRecord(stamped), "marksService.saveMtrBatch");
    return stamped;
  });

  await db.transaction("rw", [db.mtrRecords, db.auditLogs], async () => {
    for (const rec of prepared) {
      const before = await repo.mtrRecords.get(rec.id);
      await repo.mtrRecords.put(rec);
      await appendAuditEntry({
        actor,
        action: before ? "update" : "create",
        resourceType: "mtr",
        resourceId: rec.id,
        classId: rec.classId,
        before: before ?? null,
        after: rec,
      });
    }
  });
}

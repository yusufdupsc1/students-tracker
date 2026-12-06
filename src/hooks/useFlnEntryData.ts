import { useLiveQuery } from "dexie-react-hooks";
import type { Actor } from "../auth/policy";
import { db } from "../db/schema";
import type { FLNPhase, FLNSubject } from "../lib/flnSkills";
import {
  saveFlnPhaseBatchAuthorized,
  saveFlnRubricAuthorized,
  saveStudentTermMarksAuthorized,
} from "../services";
import type { Student } from "../types";

/**
 * Reactive lookup & authorized save actions for FLN mark and rubric entry organisms.
 */
export function useFlnEntryData(
  student: Pick<Student, "classId" | "roll"> | undefined,
  phase: FLNPhase,
  subject: FLNSubject,
) {
  const existingFlnRecord = useLiveQuery(
    () =>
      student
        ? db.flnPhases.get(
            `${student.classId}_${student.roll}_${phase}_${subject}`,
          )
        : undefined,
    [student?.classId, student?.roll, phase, subject],
  );

  return {
    existingFlnRecord,
    saveTermMarks: (
      actor: Actor,
      input: Parameters<typeof saveStudentTermMarksAuthorized>[1],
    ) => saveStudentTermMarksAuthorized(actor, input),
    saveFlnRubric: (
      actor: Actor,
      input: Parameters<typeof saveFlnRubricAuthorized>[1],
    ) => saveFlnRubricAuthorized(actor, input),
    saveFlnBatch: (
      actor: Actor,
      input: Parameters<typeof saveFlnPhaseBatchAuthorized>[1],
    ) => saveFlnPhaseBatchAuthorized(actor, input),
  };
}

import type { Actor } from "../auth/policy";
import { db } from "../db/schema";
import { generateId } from "../lib/localAuth";
import {
  buildRolloverPlan,
  detectNewYearRollover,
  loadPromotionPolicy,
  savePromotionPolicy,
  type PromotionAction,
  type PromotionPolicy,
  type RolloverPlan,
} from "../lib/promotionEngine";
import { enqueueOutboxInTx } from "../repositories/outboxRepo";
import type { School, Student } from "../types";

export interface GraduatedStudentRecord {
  readonly id: string;
  readonly name: string;
  readonly guardian: string;
  readonly roll: number;
  readonly graduatedYear: string;
  readonly annualPct: number | null;
  readonly nctbGrade: string;
  readonly archivedAt: string;
}

export interface PromotionHistoryEntry {
  readonly id: string;
  readonly executedAt: string;
  readonly fromAcademicYear: string;
  readonly toAcademicYear: string;
  readonly autonomous: boolean;
  readonly promotedCount: number;
  readonly graduatedCount: number;
  readonly retainedCount: number;
}

interface PromotionUndoSnapshot {
  readonly executedAt: string;
  readonly previousStudents: Student[];
  readonly previousSchool: School | null;
  readonly graduatedIdsAdded: string[];
}

const GRADUATES_KEY = "bejkhonda-graduated-archive-v1";
const HISTORY_KEY = "bejkhonda-promotion-history-v1";
const UNDO_KEY = "bejkhonda-promotion-undo-v1";

export function loadGraduatedArchive(): GraduatedStudentRecord[] {
  try {
    const raw = localStorage.getItem(GRADUATES_KEY);
    return raw ? (JSON.parse(raw) as GraduatedStudentRecord[]) : [];
  } catch {
    return [];
  }
}

export function loadPromotionHistory(): PromotionHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? (JSON.parse(raw) as PromotionHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function hasPromotionUndoSnapshot(): boolean {
  try {
    return Boolean(localStorage.getItem(UNDO_KEY));
  } catch {
    return false;
  }
}

export interface ExecutePromotionOptions {
  readonly plan: RolloverPlan;
  readonly advanceAcademicYear: boolean;
  readonly targetAcademicYear: string;
  readonly targetSession: string;
  readonly resetMarksForNewYear: boolean;
  readonly autonomous?: boolean;
  readonly actor?: Actor | null | undefined;
}

export interface ExecutePromotionResult {
  readonly promoted: number;
  readonly graduated: number;
  readonly retained: number;
  readonly toAcademicYear: string;
}

/**
 * Executes a class promotion & academic year rollover batch atomically inside Dexie,
 * archives Class 5 graduates, stores a full rollback snapshot, and enqueues Supabase sync mutations.
 */
export async function executePromotionBatch(
  opts: ExecutePromotionOptions,
): Promise<ExecutePromotionResult> {
  const {
    plan,
    advanceAcademicYear,
    targetAcademicYear,
    targetSession,
    resetMarksForNewYear,
    autonomous = false,
    actor,
  } = opts;

  const existingStudents = await db.students.toArray();
  const studentById = new Map(existingStudents.map((s) => [s.id, s]));
  const existingSchool = (await db.school.get("school")) ?? null;
  const fromYear =
    existingSchool?.academicYear || String(new Date().getFullYear());
  const now = new Date().toISOString();

  const graduatedRecords: GraduatedStudentRecord[] = [];
  const updatedStudents: Student[] = [];
  const deletedStudents: Student[] = [];

  for (const t of plan.transitions) {
    const prev = studentById.get(t.evaluation.studentId);
    if (!prev) continue;

    if (t.selectedAction === "graduate") {
      graduatedRecords.push({
        id: `${prev.id}_${fromYear}`,
        name: prev.name,
        guardian: prev.guardian || "",
        roll: prev.roll,
        graduatedYear: fromYear,
        annualPct: t.evaluation.annualPct,
        nctbGrade: t.evaluation.nctbGrade,
        archivedAt: now,
      });
      deletedStudents.push(prev);
    } else {
      const nextClassId = t.nextClassId != null ? t.nextClassId : prev.classId;
      const shouldReset = resetMarksForNewYear;
      const updated: Student = {
        ...prev,
        classId: nextClassId,
        roll: t.nextRoll,
        marks: shouldReset ? {} : prev.marks,
        termMarks: shouldReset ? {} : prev.termMarks,
        attendance: shouldReset ? undefined : prev.attendance,
        updatedAt: now,
        version: (prev.version ?? 1) + 1,
      };
      updatedStudents.push(updated);
    }
  }

  const nextSchool: School | null =
    existingSchool && advanceAcademicYear
      ? {
          ...existingSchool,
          academicYear: targetAcademicYear,
          session: targetSession,
          updatedAt: now,
          version: (existingSchool.version ?? 1) + 1,
        }
      : existingSchool;

  // Save rollback snapshot BEFORE mutating DB
  const undoSnapshot: PromotionUndoSnapshot = {
    executedAt: now,
    previousStudents: existingStudents,
    previousSchool: existingSchool,
    graduatedIdsAdded: graduatedRecords.map((g) => g.id),
  };
  try {
    localStorage.setItem(UNDO_KEY, JSON.stringify(undoSnapshot));
  } catch {
    // ignore storage limits
  }

  // Atomic Dexie transaction including syncOutbox
  await db.transaction(
    "rw",
    db.students,
    db.school,
    db.syncOutbox,
    async () => {
      if (deletedStudents.length > 0) {
        await db.students.bulkDelete(deletedStudents.map((s) => s.id));
      }
      if (updatedStudents.length > 0) {
        await db.students.bulkPut(updatedStudents);
      }
      if (nextSchool && advanceAcademicYear) {
        await db.school.put(nextSchool);
      }

      if (actor) {
        for (const stu of updatedStudents) {
          const prev = studentById.get(stu.id);
          await enqueueOutboxInTx({
            opId: generateId(),
            actor,
            entity: "student",
            entityId: stu.id,
            classId: stu.classId,
            operation: "upsert",
            baseVersion: prev?.version,
            baseSnapshot: prev ? { ...prev } : undefined,
            payload: { ...stu },
          });
        }
        for (const del of deletedStudents) {
          await enqueueOutboxInTx({
            opId: generateId(),
            actor,
            entity: "student",
            entityId: del.id,
            classId: del.classId,
            operation: "delete",
            baseVersion: del.version,
            baseSnapshot: { ...del },
            payload: { id: del.id },
          });
        }
        if (nextSchool && advanceAcademicYear) {
          await enqueueOutboxInTx({
            opId: generateId(),
            actor,
            entity: "school",
            entityId: nextSchool.id,
            operation: "upsert",
            baseVersion: existingSchool?.version,
            baseSnapshot: existingSchool ? { ...existingSchool } : undefined,
            payload: { ...nextSchool },
          });
        }
      }
    },
  );

  // Persist graduated archive & promotion audit history
  if (graduatedRecords.length > 0) {
    const prevGrad = loadGraduatedArchive();
    const merged = [...graduatedRecords, ...prevGrad].slice(0, 500);
    try {
      localStorage.setItem(GRADUATES_KEY, JSON.stringify(merged));
    } catch {
      // ignore
    }
  }

  const historyEntry: PromotionHistoryEntry = {
    id: `promo_${Date.now()}`,
    executedAt: now,
    fromAcademicYear: fromYear,
    toAcademicYear: advanceAcademicYear ? targetAcademicYear : fromYear,
    autonomous,
    promotedCount: plan.counts.promote,
    graduatedCount: plan.counts.graduate,
    retainedCount: plan.counts.retain,
  };
  try {
    const prevHist = loadPromotionHistory();
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify([historyEntry, ...prevHist].slice(0, 25)),
    );
  } catch {
    // ignore
  }

  return {
    promoted: plan.counts.promote,
    graduated: plan.counts.graduate,
    retained: plan.counts.retain,
    toAcademicYear: advanceAcademicYear ? targetAcademicYear : fromYear,
  };
}

/**
 * Restores the exact state prior to the last promotion batch atomically.
 */
export async function rollbackLastPromotionBatch(
  actor?: Actor | null,
): Promise<boolean> {
  let snapshot: PromotionUndoSnapshot | null = null;
  try {
    const raw = localStorage.getItem(UNDO_KEY);
    if (!raw) return false;
    snapshot = JSON.parse(raw) as PromotionUndoSnapshot;
  } catch {
    return false;
  }
  if (!snapshot) return false;

  await db.transaction(
    "rw",
    db.students,
    db.school,
    db.syncOutbox,
    async () => {
      await db.students.clear();
      if (snapshot!.previousStudents.length > 0) {
        await db.students.bulkPut(snapshot!.previousStudents);
      }
      if (snapshot!.previousSchool) {
        await db.school.put(snapshot!.previousSchool);
      }

      if (actor) {
        for (const stu of snapshot!.previousStudents) {
          await enqueueOutboxInTx({
            opId: generateId(),
            actor,
            entity: "student",
            entityId: stu.id,
            classId: stu.classId,
            operation: "upsert",
            payload: { ...stu },
          });
        }
        if (snapshot!.previousSchool) {
          await enqueueOutboxInTx({
            opId: generateId(),
            actor,
            entity: "school",
            entityId: snapshot!.previousSchool.id,
            operation: "upsert",
            payload: { ...snapshot!.previousSchool },
          });
        }
      }
    },
  );

  if (snapshot.graduatedIdsAdded.length > 0) {
    const removeSet = new Set(snapshot.graduatedIdsAdded);
    const remaining = loadGraduatedArchive().filter(
      (g) => !removeSet.has(g.id),
    );
    try {
      localStorage.setItem(GRADUATES_KEY, JSON.stringify(remaining));
    } catch {
      // ignore
    }
  }

  try {
    localStorage.removeItem(UNDO_KEY);
  } catch {
    // ignore
  }
  return true;
}

/**
 * Autonomous New-Year Rollover runner:
 * Checks whether a new calendar year has begun AND autoPromoteOnNewYear is enabled.
 * If due, evaluates all students against NCTB 2026 rules and executes promotion automatically.
 */
export async function runAutonomousNewYearPromotionIfDue(
  actor?: Actor | null,
  overrides: Readonly<Record<string, PromotionAction>> = {},
): Promise<ExecutePromotionResult | null> {
  const policy: PromotionPolicy = loadPromotionPolicy();
  const school = await db.school.get("school");
  if (!school) return null;

  const status = detectNewYearRollover(school.academicYear, policy);
  if (!status.shouldAutoRun) return null;

  const [students, classes, scale, attendanceRecords] = await Promise.all([
    db.students.toArray(),
    db.classes.toArray(),
    db.gradingScale.toArray(),
    db.attendance.toArray(),
  ]);
  if (students.length === 0) return null;

  const plan = buildRolloverPlan(
    students,
    classes,
    scale,
    attendanceRecords,
    policy,
    overrides,
  );

  savePromotionPolicy({
    ...policy,
    lastAutoRunYear: String(status.currentCalendarYear),
  });

  return executePromotionBatch({
    plan,
    advanceAcademicYear: true,
    targetAcademicYear: status.nextAcademicYear,
    targetSession: status.nextSession,
    resetMarksForNewYear: true,
    autonomous: true,
    actor,
  });
}

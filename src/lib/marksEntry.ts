import { db } from "../db/schema";
import {
  ConflictError,
  generateUuidV7,
  sanitizeLegacyFlnScores,
  validateFlnScores,
  validateMarkValue,
} from "../domain";
import { computeSplitTotal, getSubjectMarkSplit } from "./assessmentSplit";
import { getActiveSubjects } from "./calculations";
import { getFLSkills, type FLNPhase, type FLNSubject } from "./flnSkills";
import { parseLocalizedNumber } from "./numerals";
import { SCHOOL_ID } from "./schoolScope";
import { validateCellValue } from "./spreadsheet";
import { NotFoundError, ValidationError } from "./errors";
import type {
  ClassConfig,
  FLNPhaseRecord,
  Student,
  SubjectAssessmentSplit,
  TermKey,
} from "../types";

export interface MarkValidation {
  isValid: boolean;
  isError: boolean;
  message?: string | undefined;
}

export function validateMarkInput(
  rawValue: string,
  fullMarks: number,
  allowEmpty = true,
): MarkValidation {
  const v = validateCellValue(rawValue, {
    min: 0,
    max: fullMarks,
    allowEmpty,
  });
  if (v.severity === "error" || v.severity === "warning") {
    return {
      isValid: false,
      isError: true,
      message: v.message,
    };
  }
  const trimmed = rawValue.trim();
  if (trimmed !== "") {
    const parsed = parseLocalizedNumber(trimmed);
    const domainCheck = validateMarkValue(parsed, fullMarks);
    if (!domainCheck.ok) {
      return {
        isValid: false,
        isError: true,
        message: domainCheck.error.messageBn,
      };
    }
  }
  return {
    isValid: true,
    isError: false,
    message: v.message,
  };
}

export interface RawAssessmentSplit {
  formative: string;
  summative: string;
}

export interface SaveStudentTermMarksParams {
  studentId: string;
  classConfig: ClassConfig;
  term: TermKey;
  rawMarks: Record<string, string>;
  rawSplits?: Record<string, RawAssessmentSplit> | undefined;
  requireAtLeastOne?: boolean | undefined;
  expectedVersion?: number | undefined;
}

/**
 * Shared validation + atomic Dexie persistence for student term marks.
 * Reused by DataEntryConsole and the cockpit FLN mark entry modal so
 * marks, termMarks, cockpit KPIs, heatmap, and report cards stay in sync.
 */
export async function saveStudentTermMarks({
  studentId,
  classConfig,
  term,
  rawMarks,
  rawSplits,
  requireAtLeastOne = false,
  expectedVersion,
}: SaveStudentTermMarksParams): Promise<Student> {
  const active = getActiveSubjects(classConfig);
  const subjectByName = new Map(active.map((s) => [s.name, s]));

  if (requireAtLeastOne) {
    const hasAnyInput = active.some(
      (sub) => (rawMarks[sub.name] ?? "").trim() !== "",
    );
    if (!hasAnyInput) {
      throw new ValidationError({
        code: "MARK_INPUT_REQUIRED",
        userMessage: {
          bn: "কমপক্ষে একটি বিষয়ের নম্বর দিন (মান আবশ্যক)",
          en: "At least one subject mark is required",
        },
        context: { studentId },
      });
    }
  }

  const parsedEntries: Record<string, number | null> = {};
  for (const [subName, raw] of Object.entries(rawMarks)) {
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
          en: `${sub.name}: invalid mark`,
        },
        context: { subject: sub.name, studentId },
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
        context: { subject: sub.name, studentId },
      });
    }
    parsedEntries[subName] = parsed;
  }

  const parsedSplits: Record<string, SubjectAssessmentSplit> = {};
  if (rawSplits) {
    for (const [subName, rawPair] of Object.entries(rawSplits)) {
      const sub = subjectByName.get(subName);
      if (!sub) continue;
      const limits = getSubjectMarkSplit(
        sub.fullMarks,
        classConfig.id,
        sub.name,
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
              en: `${sub.name} (${partLabel}): invalid mark`,
            },
            context: { subject: sub.name, studentId },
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
            context: { subject: sub.name, studentId },
          });
        }
        return num;
      };
      const fVal = parsePart(
        rawPair.formative,
        limits.formativeFull,
        "ধারাবাহিক",
      );
      const sVal = limits.formativeOnly
        ? null
        : parsePart(rawPair.summative, limits.summativeFull, "সামষ্টিক");
      parsedSplits[subName] = { formative: fVal, summative: sVal };
      parsedEntries[subName] = computeSplitTotal(fVal, sVal);
    }
  }

  let updatedStudent!: Student;
  await db.transaction("rw", db.students, async () => {
    const existing = await db.students.get(studentId);
    if (!existing) {
      throw new NotFoundError({
        code: "STUDENT_NOT_FOUND",
        userMessage: {
          bn: "শিক্ষার্থী পাওয়া যায়নি",
          en: `Student "${studentId}" not found`,
        },
        context: { studentId },
      });
    }
    const currentVersion = existing.version ?? 1;
    if (expectedVersion !== undefined && currentVersion !== expectedVersion) {
      throw new ConflictError({
        resourceType: "marks",
        resourceId: studentId,
        expectedVersion,
        actualVersion: currentVersion,
        currentRecord: existing,
      });
    }
    const existingTermMarks = existing.termMarks ?? {
      term1: existing.marks ?? {},
      term2: {},
      term3: {},
    };
    const currentMarks = { ...(existingTermMarks[term] ?? {}) };
    for (const [subName, val] of Object.entries(parsedEntries)) {
      currentMarks[subName] = val;
    }
    const existingSplitAll = existingTermMarks.split ?? {};
    const currentSplit = { ...(existingSplitAll[term] ?? {}) };
    for (const [subName, splitVal] of Object.entries(parsedSplits)) {
      currentSplit[subName] = splitVal;
    }
    const hasSplitEntries = Object.keys(currentSplit).length > 0;
    const updatedTermMarks = {
      ...existingTermMarks,
      [term]: currentMarks,
      ...(hasSplitEntries
        ? {
            split: {
              ...existingSplitAll,
              [term]: currentSplit,
            },
          }
        : {}),
    };
    updatedStudent = {
      ...existing,
      schoolId: existing.schoolId ?? SCHOOL_ID,
      marks: term === "term1" ? currentMarks : (existing.marks ?? {}),
      termMarks: updatedTermMarks,
      version: currentVersion + 1,
      updatedAt: new Date().toISOString(),
    };
    await db.students.put(updatedStudent);
  });

  return updatedStudent;
}

export interface SaveFlnRubricScoresParams {
  student: Student;
  phase: FLNPhase;
  subject: FLNSubject;
  schoolId?: string | undefined;
  rawScores: Record<string, string>;
  requireAtLeastOne?: boolean | undefined;
  expectedVersion?: number | undefined;
}

/**
 * Shared validation + persistence for 10-skill FLN rubric evaluations (db.flnPhases).
 */
export async function saveFlnRubricScores({
  student,
  phase,
  subject,
  schoolId,
  rawScores,
  requireAtLeastOne = false,
  expectedVersion,
}: SaveFlnRubricScoresParams): Promise<FLNPhaseRecord> {
  const skills = getFLSkills(subject);
  if (requireAtLeastOne) {
    const hasAnyInput = skills.some(
      (sk) => (rawScores[sk.key] ?? "").trim() !== "",
    );
    if (!hasAnyInput) {
      throw new ValidationError({
        code: "FLN_SCORE_REQUIRED",
        userMessage: {
          bn: "কমপক্ষে একটি দক্ষতার স্কোর দিন (মান আবশ্যক)",
          en: "At least one FLN score is required",
        },
        context: { studentId: student.id, phase, subject },
      });
    }
  }

  const parsedScores: Record<string, number | null> = {};
  for (const sk of skills) {
    const raw = (rawScores[sk.key] ?? "").trim();
    if (raw === "") {
      parsedScores[sk.key] = null;
      continue;
    }
    const v = validateMarkInput(raw, sk.maxScore, false);
    if (v.isError) {
      throw new ValidationError({
        code: "INVALID_FLN_SCORE",
        userMessage: {
          bn: `${sk.label}: ${v.message ?? "সঠিক স্কোর দিন"}`,
          en: `${sk.label}: invalid FLN score`,
        },
        context: { skill: sk.key, studentId: student.id },
      });
    }
    const parsed = parseLocalizedNumber(raw);
    if (parsed == null || !Number.isFinite(parsed)) {
      throw new ValidationError({
        code: "INVALID_FLN_SCORE",
        userMessage: {
          bn: `${sk.label}: সঠিক সংখ্যা দিন`,
          en: `${sk.label}: numeric FLN score required`,
        },
        context: { skill: sk.key, studentId: student.id },
      });
    }
    parsedScores[sk.key] = parsed;
  }

  const effectiveSchoolId = schoolId || student.schoolId || SCHOOL_ID;
  let savedRecord!: FLNPhaseRecord;

  await db.transaction("rw", db.flnPhases, async () => {
    const existing =
      (await db.flnPhases
        .where("[schoolId+studentId+phase+subject]")
        .equals([effectiveSchoolId, student.id, phase, subject])
        .first()) ??
      (await db.flnPhases.get(
        `${student.classId}_${student.roll}_${phase}_${subject}`,
      ));
    const recordId = existing?.id ?? generateUuidV7();
    const currentVersion = existing ? (existing.version ?? 1) : 0;
    if (expectedVersion !== undefined && currentVersion !== expectedVersion) {
      throw new ConflictError({
        resourceType: "fln",
        resourceId: recordId,
        expectedVersion,
        actualVersion: currentVersion,
        currentRecord: existing,
      });
    }
    const mergedScores: Record<string, number | null> = {
      ...sanitizeLegacyFlnScores(subject, existing?.scores),
      ...parsedScores,
    };
    savedRecord = {
      id: recordId,
      schoolId: effectiveSchoolId,
      studentId: student.id,
      classId: student.classId,
      roll: student.roll,
      phase,
      subject,
      scores: mergedScores,
      version: currentVersion + 1,
      updatedAt: new Date().toISOString(),
    };
    await db.flnPhases.put(savedRecord);
  });

  return savedRecord;
}

export interface FlnStudentPatch {
  student: Student;
  scoresPatch: Record<string, number | null>;
  expectedVersion?: number | undefined;
}

/**
 * Atomic Dexie read-modify-write batch persistence for FLN skill cells.
 * Always reads existing DB rows inside the transaction rather than relying on
 * React props so concurrent/rapid edits never overwrite sibling skills.
 */
export async function saveFlnPhaseBatch({
  classId,
  phase,
  subject,
  schoolId,
  patches,
}: {
  classId: number;
  phase: FLNPhase;
  subject: FLNSubject;
  schoolId?: string;
  patches: FlnStudentPatch[];
}): Promise<string[]> {
  if (patches.length === 0) return [];
  for (const { scoresPatch } of patches) {
    const res = validateFlnScores(subject, scoresPatch);
    if (!res.ok) {
      throw ValidationError.fromDomainError(res.error);
    }
  }
  const savedStudentIds: string[] = [];

  await db.transaction("rw", db.flnPhases, async () => {
    const nowIso = new Date().toISOString();
    for (const { student, scoresPatch, expectedVersion } of patches) {
      const effectiveSchoolId = schoolId || student.schoolId || SCHOOL_ID;
      const existing =
        (await db.flnPhases
          .where("[schoolId+studentId+phase+subject]")
          .equals([effectiveSchoolId, student.id, phase, subject])
          .first()) ??
        (await db.flnPhases.get(
          `${student.classId}_${student.roll}_${phase}_${subject}`,
        ));
      const recordId = existing?.id ?? generateUuidV7();
      const currentVersion = existing ? (existing.version ?? 1) : 0;
      if (expectedVersion !== undefined && currentVersion !== expectedVersion) {
        throw new ConflictError({
          resourceType: "fln",
          resourceId: recordId,
          expectedVersion,
          actualVersion: currentVersion,
          currentRecord: existing,
        });
      }
      const mergedScores: Record<string, number | null> = {
        ...sanitizeLegacyFlnScores(subject, existing?.scores),
        ...scoresPatch,
      };
      await db.flnPhases.put({
        id: recordId,
        schoolId: existing?.schoolId || effectiveSchoolId,
        studentId: student.id,
        classId: student.classId ?? classId,
        roll: student.roll,
        phase,
        subject,
        scores: mergedScores,
        version: currentVersion + 1,
        updatedAt: nowIso,
      });
      savedStudentIds.push(student.id);
    }
  });

  return savedStudentIds;
}

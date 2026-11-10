import { db } from "../db/schema";
import type { ImportResult } from "./importSchema";
import { SCHOOL_ID } from "./schoolScope";
import type { Student } from "../types";

export interface ImportDiff {
  classesAffected: number[];
  incomingStudents: number;
  existingStudents: number;
  added: Student[];
  updated: { incoming: Student; existing: Student }[];
  skipped: number;
  unchanged: number;
  duplicateRollWarnings: string[];
}

export async function computeImportDiff(
  result: ImportResult,
): Promise<ImportDiff> {
  const existing = await db.students.toArray();
  const existingById = new Map(existing.map((s) => [s.id, s]));
  const existingByNaturalKey = new Map(
    existing.map((s) => [
      `${s.schoolId ?? SCHOOL_ID}_${s.classId}_${s.roll}`,
      s,
    ]),
  );
  const classesAffected = Array.from(
    new Set(result.students.map((s) => s.classId)),
  ).sort((a, b) => a - b);
  const added: Student[] = [];
  const updated: ImportDiff["updated"] = [];
  let unchanged = 0;
  const duplicateRollWarnings = result.issues.filter((issue) =>
    issue.includes("ডুপ্লিকেট"),
  );
  const skipped = result.issues.filter((issue) => issue.includes("বাদ")).length;

  for (const s of result.students) {
    const naturalKey = `${s.schoolId ?? result.school.id ?? SCHOOL_ID}_${s.classId}_${s.roll}`;
    const prev = existingById.get(s.id) ?? existingByNaturalKey.get(naturalKey);
    if (!prev) {
      added.push(s);
      continue;
    }
    if (studentsDiffer(prev, s)) {
      updated.push({ incoming: s, existing: prev });
    } else {
      unchanged += 1;
    }
  }

  return {
    classesAffected,
    incomingStudents: result.students.length,
    existingStudents: existing.length,
    added,
    updated,
    skipped,
    unchanged,
    duplicateRollWarnings,
  };
}

function studentsDiffer(a: Student, b: Student): boolean {
  return (
    a.name !== b.name ||
    a.roll !== b.roll ||
    a.classId !== b.classId ||
    a.attendance !== b.attendance ||
    JSON.stringify(a.marks) !== JSON.stringify(b.marks) ||
    JSON.stringify(a.termMarks ?? {}) !== JSON.stringify(b.termMarks ?? {})
  );
}

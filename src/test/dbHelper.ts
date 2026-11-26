import { db } from "../db/schema";
import { DEFAULT_GRADING_SCALE } from "../db/seed";
import { SCHOOL_ID } from "../lib/schoolScope";
import type {
  AttendanceRecord,
  ClassConfig,
  FLNPhaseRecord,
  GradingScaleRow,
  MTRRecord,
  School,
  Student,
  SubjectSlot,
} from "../types";

let seq = 0;

function nextSeq(): number {
  seq += 1;
  return seq;
}

/** Reset the factory sequence counter (called automatically by DB reset helpers). */
export function resetFactorySeq(): void {
  seq = 0;
}

/**
 * Clear all Dexie tables and browser storage for fast per-test isolation.
 */
export async function resetTestDb(): Promise<void> {
  resetFactorySeq();
  if (typeof localStorage !== "undefined") {
    localStorage.clear();
  }
  if (!db.isOpen()) {
    await db.open();
  }
  await db.transaction("rw", db.tables, async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });
}

/**
 * Delete and re-open the IndexedDB database for a completely fresh DB instance per test.
 */
export async function freshTestDb(): Promise<void> {
  resetFactorySeq();
  if (typeof localStorage !== "undefined") {
    localStorage.clear();
  }
  db.close();
  await db.delete();
  await db.open();
}

/** Create a School fixture with sensible primary-school defaults. */
export function makeSchool(overrides: Partial<School> = {}): School {
  return {
    id: SCHOOL_ID,
    name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
    village: "বেজখণ্ড",
    postOffice: "মাত্রাই",
    upazila: "কালাই",
    district: "জয়পুরহাট",
    academicYear: "2026",
    session: "2026",
    ...overrides,
  };
}

/** Create a SubjectSlot fixture. */
export function makeSubject(overrides: Partial<SubjectSlot> = {}): SubjectSlot {
  const n = nextSeq();
  return {
    id: overrides.id ?? `subject-${n}`,
    name: overrides.name ?? `বিষয়-${n}`,
    fullMarks: overrides.fullMarks ?? 50,
  };
}

/** Create a ClassConfig fixture (default class 1 with 3 active subjects). */
export function makeClass(overrides: Partial<ClassConfig> = {}): ClassConfig {
  const id = overrides.id ?? 1;
  return {
    schoolId: SCHOOL_ID,
    id,
    name: overrides.name ?? "প্রথম",
    subjects: overrides.subjects ?? [
      makeSubject({ id: "bangla", name: "বাংলা", fullMarks: 50 }),
      makeSubject({ id: "english", name: "English", fullMarks: 50 }),
      makeSubject({ id: "math", name: "গণিত", fullMarks: 50 }),
    ],
    ...overrides,
  };
}

/** Create a Student fixture with stable `${classId}_${roll}` ID. */
export function makeStudent(overrides: Partial<Student> = {}): Student {
  const classId = overrides.classId ?? 1;
  const roll = overrides.roll ?? nextSeq();
  return {
    schoolId: SCHOOL_ID,
    id: overrides.id ?? `${classId}_${roll}`,
    classId,
    roll,
    name: overrides.name ?? `শিক্ষার্থী ${roll}`,
    marks: overrides.marks ?? {},
    ...overrides,
  };
}

/** Create an AttendanceRecord fixture with stable `${studentId}_${date}` ID. */
export function makeAttendance(
  overrides: Partial<AttendanceRecord> = {},
): AttendanceRecord {
  const classId = overrides.classId ?? 1;
  const studentId = overrides.studentId ?? `${classId}_${nextSeq()}`;
  const date = overrides.date ?? "2026-03-15";
  return {
    schoolId: SCHOOL_ID,
    id: overrides.id ?? `${studentId}_${date}`,
    studentId,
    classId,
    date,
    status: overrides.status ?? "present",
    updatedAt: overrides.updatedAt ?? "2026-03-15T08:00:00.000Z",
    ...overrides,
  };
}

/** Create an FLNPhaseRecord fixture with stable `${classId}_${roll}_${phase}_${subject}` ID. */
export function makeFlnPhase(
  overrides: Partial<FLNPhaseRecord> = {},
): FLNPhaseRecord {
  const classId = overrides.classId ?? 1;
  const roll = overrides.roll ?? nextSeq();
  const phase = overrides.phase ?? "baseline";
  const subject = overrides.subject ?? "bangla";
  return {
    schoolId: SCHOOL_ID,
    id: overrides.id ?? `${classId}_${roll}_${phase}_${subject}`,
    studentId: overrides.studentId ?? `${classId}_${roll}`,
    classId,
    roll,
    phase,
    subject,
    scores: overrides.scores ?? {},
    ...overrides,
  };
}

/** Create an MTRRecord fixture. */
export function makeMtrRecord(overrides: Partial<MTRRecord> = {}): MTRRecord {
  const classId = overrides.classId ?? 1;
  const roll = overrides.roll ?? nextSeq();
  const studentId = overrides.studentId ?? `${classId}_${roll}`;
  return {
    schoolId: SCHOOL_ID,
    id: overrides.id ?? studentId,
    studentId,
    classId,
    roll,
    banglaReading: overrides.banglaReading ?? "unassessed",
    mathFourRules: overrides.mathFourRules ?? "unassessed",
    englishReading: overrides.englishReading ?? "unassessed",
    ...overrides,
  };
}

/** Seed minimal school, class, and grading scale rows for integration tests. */
export async function seedMinimalDb(options?: {
  school?: Partial<School>;
  classes?: ClassConfig[];
  gradingScale?: GradingScaleRow[];
}): Promise<void> {
  const school = makeSchool(options?.school);
  const classes = options?.classes ?? [makeClass()];
  const gradingScale = options?.gradingScale ?? DEFAULT_GRADING_SCALE;
  await db.transaction(
    "rw",
    [db.school, db.classes, db.gradingScale],
    async () => {
      await db.school.put(school);
      await db.classes.bulkPut(classes);
      await db.gradingScale.bulkPut(gradingScale);
    },
  );
}

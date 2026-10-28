import { db } from "./schema";
import { makeSubjectId } from "../lib/classes";
import type {
  School,
  GradingScaleRow,
  ClassConfig,
  SubjectSlot,
} from "../types";

export const DEFAULT_GRADING_SCALE: GradingScaleRow[] = [
  {
    schoolId: "school",
    minPercent: 0,
    gpa: 0,
    grade: "F",
    remark: "উন্নতির জন্য বিশেষ যত্ন প্রয়োজন",
  },
  {
    schoolId: "school",
    minPercent: 33,
    gpa: 1,
    grade: "D",
    remark: "আরও অনুশীলন প্রয়োজন",
  },
  {
    schoolId: "school",
    minPercent: 40,
    gpa: 2,
    grade: "C",
    remark: "সন্তোষজনক",
  },
  { schoolId: "school", minPercent: 50, gpa: 3, grade: "B", remark: "ভালো" },
  {
    schoolId: "school",
    minPercent: 60,
    gpa: 3.5,
    grade: "A-",
    remark: "খুব ভালো",
  },
  { schoolId: "school", minPercent: 70, gpa: 4, grade: "A", remark: "চমৎকার" },
  {
    schoolId: "school",
    minPercent: 80,
    gpa: 5,
    grade: "A+",
    remark: "অসাধারণ",
  },
];

function subjects(names: string[], fullMarks: number): SubjectSlot[] {
  const usedIds = new Set<string>();
  return names.map((name, index) => ({
    id: makeSubjectId(name, index, usedIds),
    name,
    fullMarks,
  }));
}

const SUBJECTS_3 = ["বাংলা", "English", "গণিত"];
const SUBJECTS_6 = [
  "বাংলা",
  "English",
  "গণিত",
  "প্রাথমিক বিজ্ঞান",
  "বাংলাদেশ ও বিশ্বপরিচয়",
  "ধর্ম",
];

export const DEFAULT_CLASSES: ClassConfig[] = [
  {
    schoolId: "school",
    id: 1,
    name: "প্রথম",
    subjects: subjects(SUBJECTS_3, 100),
  },
  {
    schoolId: "school",
    id: 2,
    name: "দ্বিতীয়",
    subjects: subjects(SUBJECTS_3, 100),
  },
  {
    schoolId: "school",
    id: 3,
    name: "তৃতীয়",
    subjects: subjects(SUBJECTS_6, 100),
  },
  {
    schoolId: "school",
    id: 4,
    name: "চতুর্থ",
    subjects: subjects(SUBJECTS_6, 100),
  },
  {
    schoolId: "school",
    id: 5,
    name: "পঞ্চম",
    subjects: subjects(SUBJECTS_6, 100),
  },
];

export const DEFAULT_SCHOOL: School = {
  id: "school",
  name: "",
  village: "",
  postOffice: "",
  upazila: "",
  district: "",
  academicYear: "2026",
  session: "2026",
};

/**
 * Guarantee that `classes` (Classes 1–5) and `gradingScale` (7 NCTB rows)
 * exist and are scoped to `schoolId`.
 *
 * This self-heals fresh desktop/mobile browser logins where cloud auth or
 * student sync populates `users`/`students` before `classes` is seeded, as
 * well as multi-school switches on the same device. Never overwrites existing
 * class configs or user/student records.
 */
export async function ensureSchoolCoreDefaults(
  schoolId = "school",
): Promise<boolean> {
  const targetSchoolId = schoolId.trim() || "school";
  let repaired = false;

  await db.transaction("rw", [db.classes, db.gradingScale], async () => {
    const existingClasses = await db.classes.toArray();
    const scopedClasses = existingClasses.filter(
      (c) => c.schoolId === targetSchoolId,
    );
    if (scopedClasses.length === 0) {
      if (existingClasses.length === 0) {
        await db.classes.bulkPut(
          DEFAULT_CLASSES.map((c) => ({ ...c, schoolId: targetSchoolId })),
        );
      } else {
        await db.classes.bulkPut(
          existingClasses.map((c) => ({ ...c, schoolId: targetSchoolId })),
        );
      }
      repaired = true;
    }

    const existingScale = await db.gradingScale.toArray();
    const scopedScale = existingScale.filter(
      (r) => r.schoolId === targetSchoolId,
    );
    if (scopedScale.length === 0) {
      if (existingScale.length === 0) {
        await db.gradingScale.bulkPut(
          DEFAULT_GRADING_SCALE.map((r) => ({
            ...r,
            schoolId: targetSchoolId,
          })),
        );
      } else {
        await db.gradingScale.bulkPut(
          existingScale.map((r) => ({ ...r, schoolId: targetSchoolId })),
        );
      }
      repaired = true;
    }
  });

  return repaired;
}

/**
 * Seed the database only on first load (when it is empty).
 * Seeds class structure and grading scale only — no demo student data.
 * The school name is left blank until the admin signs up and sets it.
 */
export async function seedDatabase(): Promise<boolean> {
  const seedFlag = await db.meta.get("initialSeedDone");
  if (seedFlag?.value === true) {
    // Self-heal missing classes/gradingScale even after initialSeedDone was set
    const [classCount, scaleCount] = await Promise.all([
      db.classes.count(),
      db.gradingScale.count(),
    ]);
    if (classCount === 0 || scaleCount === 0) {
      const existingSchool = await db.school.toCollection().first();
      await ensureSchoolCoreDefaults(existingSchool?.id || "school");
    }
    return false;
  }

  const [classCount, scaleCount, studentCount, userCount, mtrCount] =
    await Promise.all([
      db.classes.count(),
      db.gradingScale.count(),
      db.students.count(),
      db.users.count(),
      db.mtrRecords.count(),
    ]);

  // Never clear or overwrite existing user data on boot. If any core table already
  // holds data, record the persisted seed flag and leave user records untouched,
  // while still ensuring classes & gradingScale exist if they are completely empty.
  if (classCount > 0 || studentCount > 0 || userCount > 0 || mtrCount > 0) {
    if (classCount === 0 || scaleCount === 0) {
      const existingSchool = await db.school.toCollection().first();
      await ensureSchoolCoreDefaults(existingSchool?.id || "school");
    }
    await db.meta.put({
      key: "initialSeedDone",
      value: true,
      updatedAt: new Date().toISOString(),
    });
    return false;
  }

  let seeded = false;
  await db.transaction(
    "rw",
    [db.school, db.gradingScale, db.classes, db.meta],
    async () => {
      const innerFlag = await db.meta.get("initialSeedDone");
      if (innerFlag?.value === true) return;
      const existingSchool = await db.school.get("school");
      if (existingSchool) {
        await db.school.put(existingSchool);
      } else {
        await db.school.put(DEFAULT_SCHOOL);
      }
      await db.gradingScale.bulkPut(DEFAULT_GRADING_SCALE);
      await db.classes.bulkPut(DEFAULT_CLASSES);

      await db.meta.put({
        key: "initialSeedDone",
        value: true,
        updatedAt: new Date().toISOString(),
      });
      seeded = true;
    },
  );
  return seeded;
}

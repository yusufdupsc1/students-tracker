import { db } from "./schema";
import { hashPassword } from "../lib/localAuth";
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
    subjects: subjects(SUBJECTS_3, 50),
  },
  {
    schoolId: "school",
    id: 2,
    name: "দ্বিতীয়",
    subjects: subjects(SUBJECTS_3, 50),
  },
  {
    schoolId: "school",
    id: 3,
    name: "তৃতীয়",
    subjects: subjects(SUBJECTS_6, 70),
  },
  {
    schoolId: "school",
    id: 4,
    name: "চতুর্থ",
    subjects: subjects(SUBJECTS_6, 70),
  },
  {
    schoolId: "school",
    id: 5,
    name: "পঞ্চম",
    subjects: subjects(SUBJECTS_6, 70),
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
 * Seed the database only on first load (when it is empty).
 * Seeds class structure and grading scale only — no demo student data.
 * The school name is left blank until the admin signs up and sets it.
 */
export async function seedDatabase(): Promise<boolean> {
  const seedFlag = await db.meta.get("initialSeedDone");
  if (seedFlag?.value === true) {
    await ensureAdminUser();
    return false;
  }

  const [classCount, studentCount, userCount, mtrCount] = await Promise.all([
    db.classes.count(),
    db.students.count(),
    db.users.count(),
    db.mtrRecords.count(),
  ]);

  // Never clear or overwrite existing user data on boot. If any core table already
  // holds data, record the persisted seed flag and leave user records untouched.
  if (classCount > 0 || studentCount > 0 || userCount > 0 || mtrCount > 0) {
    await db.meta.put({
      key: "initialSeedDone",
      value: true,
      updatedAt: new Date().toISOString(),
    });
    await ensureAdminUser();
    return false;
  }

  const existingSchool = await db.school.get("school");

  // Hash admin password outside the transaction (Web Crypto is async)
  const adminPasswordHash = await hashPassword("19191919");

  await db.transaction(
    "rw",
    [db.school, db.gradingScale, db.classes, db.users, db.meta],
    async () => {
      if (existingSchool) {
        await db.school.put(existingSchool);
      } else {
        await db.school.put(DEFAULT_SCHOOL);
      }
      await db.gradingScale.bulkPut(DEFAULT_GRADING_SCALE);
      await db.classes.bulkPut(DEFAULT_CLASSES);

      // Create default admin user if none exists
      const existingAdmin = await db.users
        .where("email")
        .equals("admin")
        .first();
      if (!existingAdmin) {
        await db.users.put({
          id: "admin-001",
          email: "admin",
          fullName: "সিস্টিম অ্যাডমিন",
          passwordHash: adminPasswordHash,
          role: "admin",
          schoolId: "school",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }

      await db.meta.put({
        key: "initialSeedDone",
        value: true,
        updatedAt: new Date().toISOString(),
      });
    },
  );
  return true;
}

/**
 * Ensure the default admin user exists on every boot (for existing installations).
 */
export async function ensureAdminUser(): Promise<void> {
  try {
    const existingAdmin = await db.users.where("email").equals("admin").first();
    if (!existingAdmin) {
      const adminPasswordHash = await hashPassword("19191919");
      await db.users.put({
        id: "admin-001",
        email: "admin",
        fullName: "সিস্টিম অ্যাডমিন",
        passwordHash: adminPasswordHash,
        role: "admin",
        schoolId: "school",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }
  } catch {
    // non-fatal: admin creation is best-effort
  }
}

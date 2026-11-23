import { db } from "./schema";
import { hashPassword } from "../lib/localAuth";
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

function slug(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function subjects(names: string[], fullMarks: number): SubjectSlot[] {
  return names.map((name) => ({ id: slug(name), name, fullMarks }));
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
  const existing = await db.classes.count();
  const studentCount = await db.students.count();

  // Detect v3/v4 corruption: schoolId was the primary key, collapsing each
  // table to a single row. If classes or students collapsed to 1 row, heal.
  const isCorrupted = existing === 1 || studentCount === 1 || existing === 0;

  if (existing >= 5 && !isCorrupted) {
    await ensureAdminUser();
    return false;
  }

  let preserveSchool: School | undefined;
  if (existing > 0) {
    preserveSchool = await db.school.get("school");
    if (isCorrupted) {
      console.log(
        "[Seed] v3/v4 corruption detected (classes=" +
          existing +
          ", students=" +
          studentCount +
          ") — clearing and reseeding",
      );
    }
    await db.transaction(
      "rw",
      db.gradingScale,
      db.classes,
      db.students,
      db.mtrRecords,
      db.users,
      async () => {
        await db.gradingScale.clear();
        await db.classes.clear();
        await db.students.clear();
        await db.mtrRecords.clear();
        await db.users.clear();
      },
    );
  }

  // Hash admin password outside the transaction (Web Crypto is async)
  const adminPasswordHash = await hashPassword("19191919");

  await db.transaction(
    "rw",
    db.school,
    db.gradingScale,
    db.classes,
    db.users,
    async () => {
      if (preserveSchool) {
        await db.school.put(preserveSchool);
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

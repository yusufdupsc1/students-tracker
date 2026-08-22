import { db } from './schema'
import { seedRealData } from './seedReal'
import { MAX_CLASS_ID } from '../lib/classes'
import type { School, GradingScaleRow, ClassConfig, SubjectSlot } from '../types'

export const DEFAULT_GRADING_SCALE: GradingScaleRow[] = [
  { schoolId: 'school', minPercent: 0, gpa: 0, grade: 'F', remark: 'উন্নতির জন্য বিশেষ যত্ন প্রয়োজন' },
  { schoolId: 'school', minPercent: 33, gpa: 1, grade: 'D', remark: 'আরও অনুশীলন প্রয়োজন' },
  { schoolId: 'school', minPercent: 40, gpa: 2, grade: 'C', remark: 'সন্তোষজনক' },
  { schoolId: 'school', minPercent: 50, gpa: 3, grade: 'B', remark: 'ভালো' },
  { schoolId: 'school', minPercent: 60, gpa: 3.5, grade: 'A-', remark: 'খুব ভালো' },
  { schoolId: 'school', minPercent: 70, gpa: 4, grade: 'A', remark: 'চমৎকার' },
  { schoolId: 'school', minPercent: 80, gpa: 5, grade: 'A+', remark: 'অসাধারণ' }
]

function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function subjects(names: string[], fullMarks: number): SubjectSlot[] {
  return names.map((name) => ({ id: slug(name), name, fullMarks }))
}

const SUBJECTS_1_2 = ['বাংলা', 'English', 'গণিত']
const SUBJECTS_3_5 = [
  'বাংলা',
  'English',
  'গণিত',
  'প্রাথমিক বিজ্ঞান',
  'বাংলাদেশ ও বিশ্বপরিচয়',
  'ধর্ম'
]

/** Default classes for a primary school: 1–5. */
export const DEFAULT_CLASSES: ClassConfig[] = [
  { schoolId: 'school', id: 1, name: 'প্রথম', subjects: subjects(SUBJECTS_1_2, 50) },
  { schoolId: 'school', id: 2, name: 'দ্বিতীয়', subjects: subjects(SUBJECTS_1_2, 50) },
  { schoolId: 'school', id: 3, name: 'তৃতীয়', subjects: subjects(SUBJECTS_3_5, 70) },
  { schoolId: 'school', id: 4, name: 'চতুর্থ', subjects: subjects(SUBJECTS_3_5, 70) },
  { schoolId: 'school', id: 5, name: 'পঞ্চম', subjects: subjects(SUBJECTS_3_5, 70) }
]

export const DEFAULT_SCHOOL: School = {
  id: 'school',
  name: 'বেজখণ্ড সঃ প্রাঃ বিদ্যালয়',
  village: 'বেজখণ্ড',
  postOffice: 'মাত্রাই',
  upazila: 'কালাই',
  district: 'জয়পুরহাট'
}

/**
 * Idempotent class maintenance for primary-only scope:
 *  1. Ensures default classes 1–5 exist.
 *  2. One-time cleanup for older installs that were seeded with 6–12:
 *     deletes class configs above class 5 that have NO students.
 *     Classes that still hold students are left untouched (data safety) and
 *     logged so a teacher can review them.
 */
export async function ensurePrimaryClassesOnly(): Promise<void> {
  const all = await db.classes.toArray()
  const existingIds = new Set(all.map((c) => c.id))

  const missing = DEFAULT_CLASSES.filter((c) => !existingIds.has(c.id))
  if (missing.length > 0) {
    await db.classes.bulkPut(missing)
    console.log(`[Seed] Added missing classes: ${missing.map((c) => c.name).join(', ')}`)
  }

  const stale = all.filter((c) => c.id > MAX_CLASS_ID)
  for (const c of stale) {
    const count = await db.students.where('classId').equals(c.id).count()
    if (count === 0) {
      await db.classes.delete(c.id)
      console.log(`[Seed] Removed empty class ${c.id} (${c.name}) — primary-only scope`)
    } else {
      console.warn(
        `[Seed] Class ${c.id} (${c.name}) has ${count} students and was kept — ` +
          'review and move or delete the students if classes 6+ are no longer needed.'
      )
    }
  }
}

/**
 * Seed the database only on first load (when it is empty).
 * Prefers the baked-in real spreadsheet data (src/data/seed.json, generated
 * from the school's Excel workbook); falls back to defaults if it is missing.
 * Returns true if data was seeded, false if data already existed.
 */
export async function seedDatabase(): Promise<boolean> {
  const existing = await db.classes.count()
  if (existing > 0) {
    await ensurePrimaryClassesOnly()
    return false
  }

  try {
    if (await seedRealData()) {
      await ensurePrimaryClassesOnly()
      return true
    }
  } catch {
    // Fall through to defaults if the baked seed is unavailable.
  }

  await db.transaction('rw', db.school, db.gradingScale, db.classes, async () => {
    await db.school.put(DEFAULT_SCHOOL)
    await db.gradingScale.bulkPut(DEFAULT_GRADING_SCALE)
    await db.classes.bulkPut(DEFAULT_CLASSES)
  })
  return true
}

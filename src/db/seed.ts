import { db } from './schema'
import { hashPassword } from '../lib/localAuth'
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

function slug(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function subjects(names: string[], fullMarks: number): SubjectSlot[] {
  return names.map((name) => ({ id: slug(name), name, fullMarks }))
}

const SUBJECTS_3 = ['বাংলা', 'English', 'গণিত']
const SUBJECTS_6 = [
  'বাংলা',
  'English',
  'গণিত',
  'প্রাথমিক বিজ্ঞান',
  'বাংলাদেশ ও বিশ্বপরিচয়',
  'ধর্ম'
]
// Secondary (6-8) — 7 subjects, 100 marks
const SUBJECTS_6_8 = [
  'বাংলা',
  'English',
  'গণিত',
  'বিজ্ঞান',
  'বাংলাদেশ ও বিশ্বপরিচয়',
  'ধর্ম',
  'ICT'
]
// SSC (9-10) — 8 subjects, 100 marks
const SUBJECTS_9_10 = [
  'বাংলা',
  'English',
  'গণিত',
  'পদার্থবিজ্ঞান',
  'রসায়ন',
  'জীববিজ্ঞান',
  'বাংলাদেশ ও বিশ্বপরিচয়',
  'ধর্ম'
]
// HSC (11-12) — 8 subjects, 100 marks (group-flexible, editable in Settings)
const SUBJECTS_11_12 = [
  'বাংলা',
  'English',
  'ICT',
  'পদার্থবিজ্ঞান',
  'রসায়ন',
  'জীববিজ্ঞান',
  'উচ্চতর গণিত',
  'অর্থনীতি'
]

export const DEFAULT_CLASSES: ClassConfig[] = [
  { schoolId: 'school', id: 1, name: 'প্রথম', subjects: subjects(SUBJECTS_3, 50) },
  { schoolId: 'school', id: 2, name: 'দ্বিতীয়', subjects: subjects(SUBJECTS_3, 50) },
  { schoolId: 'school', id: 3, name: 'তৃতীয়', subjects: subjects(SUBJECTS_6, 70) },
  { schoolId: 'school', id: 4, name: 'চতুর্থ', subjects: subjects(SUBJECTS_6, 70) },
  { schoolId: 'school', id: 5, name: 'পঞ্চম', subjects: subjects(SUBJECTS_6, 70) },
  { schoolId: 'school', id: 6, name: 'ষষ্ঠ', subjects: subjects(SUBJECTS_6_8, 100) },
  { schoolId: 'school', id: 7, name: 'সপ্তম', subjects: subjects(SUBJECTS_6_8, 100) },
  { schoolId: 'school', id: 8, name: 'অষ্টম', subjects: subjects(SUBJECTS_6_8, 100) },
  { schoolId: 'school', id: 9, name: 'নবম', subjects: subjects(SUBJECTS_9_10, 100) },
  { schoolId: 'school', id: 10, name: 'দশম', subjects: subjects(SUBJECTS_9_10, 100) },
  { schoolId: 'school', id: 11, name: 'একাদশ', subjects: subjects(SUBJECTS_11_12, 100) },
  { schoolId: 'school', id: 12, name: 'দ্বাদশ', subjects: subjects(SUBJECTS_11_12, 100) }
]

export const DEFAULT_SCHOOL: School = {
  id: 'school',
  name: '',
  village: '',
  postOffice: '',
  upazila: '',
  district: '',
  academicYear: '2026',
  session: '2026'
}

/**
 * Seed the database only on first load (when it is empty).
 * Seeds class structure and grading scale only — no demo student data.
 * The school name is left blank until the admin signs up and sets it.
 */
export async function seedDatabase(): Promise<boolean> {
  const existing = await db.classes.count()
  if (existing >= 12) {
    await ensureClassesUpTo12()
    await ensureAdminUser()
    return false
  }

  let preserveSchool: School | undefined
  if (existing > 0) {
    preserveSchool = await db.school.get('school')
    await db.transaction('rw', db.gradingScale, db.classes, db.students, db.mtrRecords, db.users, async () => {
      await db.gradingScale.clear()
      await db.classes.clear()
      await db.students.clear()
      await db.mtrRecords.clear()
      await db.users.clear()
    })
  }

  // Hash admin password outside the transaction (Web Crypto is async)
  const adminPasswordHash = await hashPassword('19191919')

  await db.transaction(
    'rw',
    db.school,
    db.gradingScale,
    db.classes,
    db.users,
    async () => {
      if (preserveSchool) {
        await db.school.put(preserveSchool)
      } else {
        await db.school.put(DEFAULT_SCHOOL)
      }
      await db.gradingScale.bulkPut(DEFAULT_GRADING_SCALE)
      await db.classes.bulkPut(DEFAULT_CLASSES)

      // Create default admin user if none exists
      const existingAdmin = await db.users.where('email').equals('admin@bejkhonda.edu.bd').first()
      if (!existingAdmin) {
        await db.users.put({
          id: 'admin-001',
          email: 'admin@bejkhonda.edu.bd',
          fullName: 'সিস্টিম অ্যাডমিন',
          passwordHash: adminPasswordHash,
          role: 'admin',
          schoolId: 'school',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        })
      }
    }
  )
  return true
}

/**
 * Ensure classes 6-12 exist. For existing installations that only have 1-5,
 * add the missing ones without touching existing data.
 */
export async function ensureClassesUpTo12(): Promise<void> {
  const existingIds = new Set((await db.classes.toArray()).map((c) => c.id))
  const missing = DEFAULT_CLASSES.filter((c) => !existingIds.has(c.id))
  if (missing.length > 0) {
    await db.classes.bulkPut(missing)
  }
}

/**
 * Ensure the default admin user exists on every boot (for existing installations).
 */
export async function ensureAdminUser(): Promise<void> {
  try {
    const existingAdmin = await db.users.where('email').equals('admin@bejkhonda.edu.bd').first()
    if (!existingAdmin) {
      const adminPasswordHash = await hashPassword('19191919')
      await db.users.put({
        id: 'admin-001',
        email: 'admin@bejkhonda.edu.bd',
        fullName: 'সিস্টিম অ্যাডমিন',
        passwordHash: adminPasswordHash,
        role: 'admin',
        schoolId: 'school',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
    }
  } catch {
    // non-fatal: admin creation is best-effort
  }
}

/**
 * Domain types — Bejkhonda School Management (primary school, classes 1–5).
 *
 * This module is the single source of truth for the data model. Every field
 * here is used by the app; nothing speculative is kept.
 */

/** Boundaries of the grading scale. The scale is the single source of grading. */
export interface GradingScaleRow {
  /** Row key is minPercent (Dexie); schoolId kept for schema compatibility. */
  schoolId?: string
  /** Lowest percentage that earns `grade` (inclusive). */
  minPercent: number
  gpa: number
  grade: string
  /** Banding remark for the grade (e.g. A+ -> "অসাধারণ"). */
  remark: string
}

/**
 * A subject slot for a class. A slot is ACTIVE only when fullMarks > 0,
 * which is how the app expresses "this class does not take this subject".
 */
export interface SubjectSlot {
  id: string
  name: string
  /** 0 = inactive for this class; >0 = active with this full mark. */
  fullMarks: number
}

/** Configuration for one class (id 1–5). */
export interface ClassConfig {
  schoolId?: string
  /** 1–5 (primary classes). */
  id: number
  /** Bengali class name, e.g. প্রথম / দ্বিতীয়. */
  name: string
  /** Subject slots; active ones are the class's subjects. */
  subjects: SubjectSlot[]
}

/** The school profile (single local school per device). */
export interface School {
  /** Fixed 'school' in local mode. */
  id: string
  name: string
  village: string
  postOffice: string
  upazila: string
  district: string
  /** e.g. "2025" */
  academicYear?: string
  /** e.g. "2025-2026" */
  session?: string
  phone?: string
  email?: string
  principalName?: string
  establishedYear?: string
  /** Exam terms, e.g. ["প্রান্তিক-১", "প্রান্তিক-২", "বার্ষিক"] */
  examTerms?: string[]
  /** Class sections, e.g. ["ক", "খ"] */
  sections?: string[]
}

export interface Student {
  schoolId?: string
  /** `${classId}_${roll}` — stable composite id. */
  id: string
  /** 1–5. */
  classId: number
  /** Unique within the class (Dexie unique index on [classId+roll]). */
  roll: number
  name: string
  guardian?: string
  village?: string
  /** Attendance percentage, 0–100. */
  attendance?: number
  /**
   * Subject name -> obtained mark.
   * `null` means NOT YET ENTERED (blank, not zero); a missing key is treated
   * the same. An explicit 0 IS a real mark.
   */
  marks: Record<string, number | null>
  section?: string // e.g. ক / খ / গ
  gender?: 'male' | 'female' | 'other'
  /** YYYY-MM-DD */
  dob?: string
  phone?: string
  bloodGroup?: string // e.g. A+
  religion?: string
  address?: string
}

export type MTRSkillStatus = 'yes' | 'no' | 'unassessed'

/**
 * Mid Term Review (MTR) competency record — one per student.
 * The government MTR form reports three class/subject pairs (classes 3–5).
 */
export interface MTRRecord {
  schoolId?: string
  /** `${classId}_${roll}` — mirrors the student id. */
  id: string
  studentId: string
  classId: number
  roll: number
  /** বাংলা সাবলীল পঠন */
  banglaReading: MTRSkillStatus
  /** গণিত চার নিয়ম দক্ষতা */
  mathFourRules: MTRSkillStatus
  /** English সাবলীল পঠন */
  englishReading: MTRSkillStatus
}

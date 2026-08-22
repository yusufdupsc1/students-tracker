import Dexie, { type Table } from 'dexie'
import type { School, GradingScaleRow, ClassConfig, Student, MTRRecord } from '../types'

export interface Snapshot {
  id?: number
  schoolId?: string
  createdAt: string // ISO timestamp
  reason: string // Bengali label shown in UI
  json: string // serialized Backup
}

// Local auth user stored entirely in browser (no Supabase)
export interface LocalUser {
  id: string // UUID
  email: string // lowercased, unique
  fullName: string
  passwordHash: string // SHA-256 hex
  role: 'admin' | 'teacher' | 'viewer'
  schoolId: string // FK → School.id
  createdAt: string
  updatedAt: string
}

export interface LocalSession {
  id?: number
  userId: string
  email: string
  createdAt: string
}

/**
 * Database name is versioned so a schema change that cannot be expressed as an
 * in-place IndexedDB upgrade (e.g. changing a store's primary key) can ship
 * safely: the factory-reset on version bump wipes the old DB, and the app opens
 * a fresh one with the correct schema.
 *
 * v1 legacy DB (`bejkhonda-school`) had `schoolId` as the PRIMARY key on the
 * data tables (a broken "multi-tenancy" change), which truncated every table
 * to a single row. This DB (`bejkhonda-school-v2`) uses natural primary keys
 * with `schoolId` demoted to a plain index.
 */
export const DB_NAME = 'bejkhonda-school-v2'

export class AppDB extends Dexie {
  school!: Table<School, string>
  gradingScale!: Table<GradingScaleRow, number>
  classes!: Table<ClassConfig, number>
  students!: Table<Student, string>
  mtrRecords!: Table<MTRRecord, string>
  snapshots!: Table<Snapshot, number>
  users!: Table<LocalUser, string>

  constructor() {
    super(DB_NAME)
    // Primary keys are the natural unique keys. schoolId is a plain index
    // (single local school in practice, but kept for query flexibility).
    this.version(1).stores({
      // Single row keyed by 'school'.
      school: 'id',
      // One row per scale boundary; minPercent is unique per school.
      gradingScale: 'minPercent, schoolId',
      // One row per class (id 1..5).
      classes: 'id, schoolId',
      // Composite id `${classId}_${roll}`; [classId+roll] unique so a roll
      // cannot repeat within a class.
      students: 'id, classId, roll, &[classId+roll], schoolId',
      // One competency record per student.
      mtrRecords: 'id, classId, studentId, schoolId',
      // Auto-increment snapshots, newest kept.
      snapshots: '++id, createdAt, schoolId',
      // Local auth users; email unique.
      users: 'id, &email, schoolId'
    })
  }
}

export const db = new AppDB()

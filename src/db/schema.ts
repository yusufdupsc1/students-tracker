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

export class AppDB extends Dexie {
  school!: Table<School, string>
  gradingScale!: Table<GradingScaleRow, number>
  classes!: Table<ClassConfig, number>
  students!: Table<Student, string>
  mtrRecords!: Table<MTRRecord, string>
  snapshots!: Table<Snapshot, number>
  users!: Table<LocalUser, string>

  constructor() {
    super('bejkhonda-school')
    this.version(1).stores({
      // Single row keyed by 'school'.
      school: 'id',
      // One row per scale boundary; minPercent is the primary key.
      gradingScale: 'minPercent',
      // One row per class (id 1..5).
      classes: 'id',
      // Compound [classId+roll] is unique so a roll cannot repeat within a class.
      students: 'id, classId, roll, &[classId+roll]',
      // One competency record per student.
      mtrRecords: 'id, classId, studentId'
    })
    // Additive migration pattern: never mutate a shipped version(1) block.
    // Bump the version and add the new store alongside the existing ones.
    this.version(2).stores({
      school: 'id',
      gradingScale: 'minPercent',
      classes: 'id',
      students: 'id, classId, roll, &[classId+roll]',
      mtrRecords: 'id, classId, studentId',
      snapshots: '++id, createdAt'
    })
    // Multi-tenancy: add schoolId to all tables for SaaS isolation.
    this.version(3).stores({
      school: 'id',
      gradingScale: 'schoolId, minPercent',
      classes: 'schoolId, id',
      students: 'schoolId, id, classId, roll, &[classId+roll]',
      mtrRecords: 'schoolId, id, classId, studentId',
      snapshots: '++id, schoolId, createdAt'
    })
    // Local auth: in-browser lite DB, no external Supabase needed.
    // All data is created automatically when you open the site – persisted in IndexedDB.
    // NOTE: version(4) contained a schema bug — Dexie treats the FIRST field of
    // each spec as the primary key, so 'schoolId, ...' made schoolId the primary
    // key of gradingScale/classes/students/mtrRecords. That collapsed every row
    // of a school into one record and rejected the seed data (no schoolId) with
    // DataError. Primary keys cannot be migrated in place (Dexie UpgradeError),
    // so deploy v1.3.0 ships a forced local-storage reset (src/lib/factoryReset.ts):
    // every browser wipes its stale DB once and reopens fresh on version(5).
    this.version(4).stores({
      school: 'id',
      gradingScale: 'schoolId, minPercent',
      classes: 'schoolId, id',
      students: 'schoolId, id, classId, roll, &[classId+roll]',
      mtrRecords: 'schoolId, id, classId, studentId',
      snapshots: '++id, schoolId, createdAt',
      users: 'id, &email, schoolId'
    })
    // Schema repair: restore the natural primary keys (id / minPercent) and keep
    // schoolId as a plain index. The app runs single-school ('school') locally,
    // and every query in the codebase uses get(id) / where('classId') / orderBy('id').
    this.version(5).stores({
      school: 'id',
      gradingScale: 'minPercent, schoolId',
      classes: 'id, schoolId',
      students: 'id, schoolId, classId, roll, &[classId+roll]',
      mtrRecords: 'id, schoolId, classId, studentId',
      snapshots: '++id, schoolId, createdAt',
      users: 'id, &email, schoolId'
    })
  }
}

export const db = new AppDB()

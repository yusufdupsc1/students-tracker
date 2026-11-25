import Dexie, { type Table } from "dexie";
import type {
  School,
  GradingScaleRow,
  ClassConfig,
  Student,
  MTRRecord,
  FLNPhaseRecord,
  LocalProfile,
  AttendanceRecord,
} from "../types";

export interface Snapshot {
  id?: number;
  schoolId?: string;
  createdAt: string; // ISO timestamp
  reason: string; // Bengali label shown in UI
  json: string; // serialized Backup
}

// Local auth user stored entirely in browser (no Supabase)
export interface LocalUser {
  id: string; // UUID
  email: string; // lowercased, unique
  fullName: string;
  passwordHash: string; // SHA-256 hex (legacy; migrate to PBKDF2)
  role: "admin" | "teacher" | "viewer";
  schoolId: string; // FK → School.id
  createdAt: string;
  updatedAt: string;
  passwordChangedAt?: string; // set on password change to invalidate sessions
}

export interface LocalSession {
  id?: number;
  userId: string;
  email: string;
  createdAt: string;
}

export class AppDB extends Dexie {
  school!: Table<School, string>;
  gradingScale!: Table<GradingScaleRow, number>;
  classes!: Table<ClassConfig, number>;
  students!: Table<Student, string>;
  mtrRecords!: Table<MTRRecord, string>;
  snapshots!: Table<Snapshot, number>;
  users!: Table<LocalUser, string>;
  flnPhases!: Table<FLNPhaseRecord, string>;
  localProfiles!: Table<LocalProfile, number>;
  attendance!: Table<AttendanceRecord, string>;

  constructor() {
    super("bejkhonda-school");
    this.version(1).stores({
      // Single row keyed by 'school'.
      school: "id",
      // One row per scale boundary; minPercent is the primary key.
      gradingScale: "minPercent",
      // One row per class (id 1..5).
      classes: "id",
      // Compound [classId+roll] is unique so a roll cannot repeat within a class.
      students: "id, classId, roll, &[classId+roll]",
      // One competency record per student.
      mtrRecords: "id, classId, studentId",
    });
    // Additive migration pattern: never mutate a shipped version(1) block.
    // Bump the version and add the new store alongside the existing ones.
    this.version(2).stores({
      school: "id",
      gradingScale: "minPercent",
      classes: "id",
      students: "id, classId, roll, &[classId+roll]",
      mtrRecords: "id, classId, studentId",
      snapshots: "++id, createdAt",
    });
    // Multi-tenancy: add schoolId to all tables for SaaS isolation.
    this.version(3).stores({
      school: "id",
      gradingScale: "schoolId, minPercent",
      classes: "schoolId, id",
      students: "schoolId, id, classId, roll, &[classId+roll]",
      mtrRecords: "schoolId, id, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
    });
    // Local auth: in-browser lite DB, no external Supabase needed.
    // All data is created automatically when you open the site – persisted in IndexedDB.
    this.version(4).stores({
      school: "id",
      gradingScale: "schoolId, minPercent",
      classes: "schoolId, id",
      students: "schoolId, id, classId, roll, &[classId+roll]",
      mtrRecords: "schoolId, id, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
    });
    // v5 FIX (P0 data loss): versions 3-4 listed `schoolId` FIRST, which in
    // Dexie makes it the PRIMARY KEY. Since every row shares schoolId
    // 'school', each table collapsed to a single row — seeding 106 students
    // kept 1, and every add overwrote the previous row. Restore unique
    // primary keys; schoolId stays as a secondary index for scoped queries.
    // (seedDatabase detects + heals databases corrupted by v3/v4.)
    this.version(5).stores({
      school: "id",
      gradingScale: "minPercent, schoolId",
      classes: "id, schoolId",
      students: "id, schoolId, classId, roll, &[classId+roll]",
      mtrRecords: "id, schoolId, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
    });
    // v6: Multi-phase FLN Rubrics store for baseline, midline, endline tracking
    this.version(6).stores({
      school: "id",
      gradingScale: "minPercent, schoolId",
      classes: "id, schoolId",
      students: "id, schoolId, classId, roll, &[classId+roll]",
      mtrRecords: "id, schoolId, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
      flnPhases: "id, schoolId, classId, studentId, phase, subject",
    });
    // v7: Local profiles store for teacher/admin profiles (multi-role auth).
    this.version(7).stores({
      school: "id",
      gradingScale: "minPercent, schoolId",
      classes: "id, schoolId",
      students: "id, schoolId, classId, roll, &[classId+roll]",
      mtrRecords: "id, schoolId, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
      localProfiles: "++id, &email, schoolId",
    });
    // v8: Daily attendance tracking store (additive; retains all prior stores).
    this.version(8).stores({
      school: "id",
      gradingScale: "minPercent, schoolId",
      classes: "id, schoolId",
      students: "id, schoolId, classId, roll, &[classId+roll]",
      mtrRecords: "id, schoolId, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
      flnPhases: "id, schoolId, classId, studentId, phase, subject",
      localProfiles: "++id, &email, schoolId",
      attendance:
        "id, schoolId, classId, studentId, date, [classId+date], &[studentId+date]",
    });

    // Safe multi-tab upgrade coordination: cleanly close this connection when
    // another tab requests a version upgrade (or deletion) so upgrades never deadlock.
    this.on("versionchange", (event) => {
      console.warn(
        `[DB] versionchange detected (old=${event.oldVersion}, new=${event.newVersion}) — closing connection cleanly`,
      );
      this.close({ disableAutoOpen: false });
    });

    this.on("blocked", (event) => {
      console.warn(
        `[DB] IndexedDB open/upgrade blocked by another tab (old=${event.oldVersion}, new=${event.newVersion})`,
      );
    });
  }
}

export const db = new AppDB();

export interface SafeDbOpenResult {
  ok: boolean;
  timedOut: boolean;
  blocked: boolean;
  error?: string;
}

/**
 * Opens IndexedDB safely with a bounded timeout and blocked/error fallback.
 * Never deletes or overwrites user data on failure so the app never hangs on
 * the loading screen ("লোড হচ্ছে…").
 */
export async function openDatabaseSafely(
  timeoutMs = 3000,
): Promise<SafeDbOpenResult> {
  if (db.isOpen()) {
    return { ok: true, timedOut: false, blocked: false };
  }

  let blocked = false;
  const onBlocked = () => {
    blocked = true;
  };
  db.on("blocked", onBlocked);

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const openPromise = db
      .open()
      .then(() => ({ ok: true, timedOut: false, blocked }))
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        console.error("[DB] Failed to open IndexedDB safely:", message);
        return { ok: false, timedOut: false, blocked, error: message };
      });

    const timeoutPromise = new Promise<SafeDbOpenResult>((resolve) => {
      timer = setTimeout(() => {
        console.warn(`[DB] IndexedDB open timed out after ${timeoutMs}ms`);
        resolve({
          ok: false,
          timedOut: true,
          blocked,
          error: `IndexedDB open timed out after ${timeoutMs}ms`,
        });
      }, timeoutMs);
    });

    return await Promise.race([openPromise, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    db.on("blocked").unsubscribe(onBlocked);
  }
}

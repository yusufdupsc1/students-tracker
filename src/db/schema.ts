import Dexie, { type PromiseExtended, type Table } from "dexie";
import { normalizeClassSubjects } from "../lib/classes";
import {
  getMaxAllowedAttendanceDate,
  unwrapResult,
  validateAttendanceRecord,
  validateAuditLogRecord,
  validateClassConfig,
  validateFlnPhaseRecord,
  validateGradingScaleRow,
  validateImportJobRecord,
  validateMtrRecord,
  validateProcessedOpRecord,
  validateSchoolRecord,
  validateSnapshotRecord,
  validateStudentRecord,
  validateSyncConflictRecord,
  validateSyncOutboxRecord,
  validateUserRecord,
  type DomainError,
  type Result,
} from "../domain";
import type {
  School,
  GradingScaleRow,
  ClassConfig,
  Student,
  MTRRecord,
  FLNPhaseRecord,
  LocalProfile,
  AttendanceRecord,
  ImportJobRecord,
  ProcessedOpRecord,
  SyncOutboxRecord,
  SyncConflictRecord,
  Role,
  AccessPrivilege,
} from "../types";

export const DB_INIT_TIMEOUT_MS = 4000;
export const APP_BOOT_TIMEOUT_MS = 10000;

export interface AuditLogRow {
  id?: number | undefined;
  schoolId: string;
  actorId: string;
  actorRole: Role;
  action: string;
  resourceType: string;
  resourceId?: string | undefined;
  classId?: number | undefined;
  beforeHash: string;
  afterHash: string;
  timestamp: string;
}

export interface DbMetaRow {
  key: string;
  value: unknown;
  updatedAt?: string | undefined;
}

export interface Snapshot {
  id?: number | undefined;
  schoolId?: string | undefined;
  createdAt: string; // ISO timestamp
  reason: string; // Bengali label shown in UI
  json: string; // serialized Backup
}

// Local auth user stored entirely in browser (no Supabase)
export interface LocalUser {
  id: string; // UUID
  email: string; // lowercased, unique
  fullName: string;
  passwordHash: string; // Versioned PBKDF2 v2 (`pbkdf2$v2$<iterations>$<saltHex>$<hashHex>`)
  role: Role;
  approved?: boolean | undefined;
  assignedClassIds?: number[] | "all" | undefined;
  customPrivileges?: AccessPrivilege[] | undefined;
  schoolId: string; // FK → School.id
  createdAt: string;
  updatedAt: string;
  passwordChangedAt?: string | undefined; // set on password change to invalidate sessions
  cloudSynced?: boolean | undefined; // true when confirmed in Supabase auth.users + public.profiles
  version?: number | undefined;
}

export interface LocalSession {
  id?: number | undefined;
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
  localProfiles!: Table<LocalProfile, string>;
  attendance!: Table<AttendanceRecord, string>;
  meta!: Table<DbMetaRow, string>;
  auditLogs!: Table<AuditLogRow, number>;
  importJobs!: Table<ImportJobRecord, string>;
  processedOps!: Table<ProcessedOpRecord, string>;
  syncOutbox!: Table<SyncOutboxRecord, string>;
  syncConflicts!: Table<SyncConflictRecord, string>;

  private legacyMigrationChecked = false;

  constructor(dbName = "bejkhonda-school") {
    super(dbName);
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

    // v9: Repair legacy v7 flnPhases omission, backfill empty/duplicate subject IDs,
    // add persisted metadata store (`meta`), and stage `localProfiles` rows for string PK migration.
    this.version(9)
      .stores({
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
        meta: "key",
        _mig_localProfiles: "id, &email, schoolId",
      })
      .upgrade(async (tx) => {
        const classesTable = tx.table<ClassConfig, number>("classes");
        const allClasses = await classesTable.toArray();
        for (const cls of allClasses) {
          if (!Array.isArray(cls.subjects)) continue;
          const { subjects, changed } = normalizeClassSubjects(cls.subjects);
          if (changed) {
            await classesTable.put({ ...cls, subjects });
          }
        }

        if (tx.idbtrans.db.objectStoreNames.contains("localProfiles")) {
          const existingProfiles = await tx
            .table<Record<string, unknown>, number>("localProfiles")
            .toArray();
          if (existingProfiles.length > 0) {
            const staged = existingProfiles.map((row, idx) => ({
              ...row,
              id:
                row.id !== undefined &&
                row.id !== null &&
                String(row.id).trim() !== ""
                  ? String(row.id)
                  : `profile-${idx + 1}`,
            }));
            await tx.table("_mig_localProfiles").bulkPut(staged);
          }
        }

        const [clsCount, stuCount, usrCount, mtrCount] = await Promise.all([
          classesTable.count(),
          tx.table("students").count(),
          tx.table("users").count(),
          tx.table("mtrRecords").count(),
        ]);
        if (clsCount > 0 || stuCount > 0 || usrCount > 0 || mtrCount > 0) {
          await tx.table<DbMetaRow, string>("meta").put({
            key: "initialSeedDone",
            value: true,
            updatedAt: new Date().toISOString(),
          });
        }
      });

    // v10: Drop numeric `++id` localProfiles store so v11 can recreate it with string `"id"` PK.
    this.version(10).stores({
      school: "id",
      gradingScale: "minPercent, schoolId",
      classes: "id, schoolId",
      students: "id, schoolId, classId, roll, &[classId+roll]",
      mtrRecords: "id, schoolId, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
      flnPhases: "id, schoolId, classId, studentId, phase, subject",
      localProfiles: null,
      attendance:
        "id, schoolId, classId, studentId, date, [classId+date], &[studentId+date]",
      meta: "key",
      _mig_localProfiles: "id, &email, schoolId",
    });

    // v11: Recreate `localProfiles` with string `"id"` PK and restore staged rows.
    this.version(11)
      .stores({
        school: "id",
        gradingScale: "minPercent, schoolId",
        classes: "id, schoolId",
        students: "id, schoolId, classId, roll, &[classId+roll]",
        mtrRecords: "id, schoolId, classId, studentId",
        snapshots: "++id, schoolId, createdAt",
        users: "id, &email, schoolId",
        flnPhases: "id, schoolId, classId, studentId, phase, subject",
        localProfiles: "id, &email, schoolId",
        attendance:
          "id, schoolId, classId, studentId, date, [classId+date], &[studentId+date]",
        meta: "key",
        _mig_localProfiles: "id, &email, schoolId",
      })
      .upgrade(async (tx) => {
        if (tx.idbtrans.db.objectStoreNames.contains("_mig_localProfiles")) {
          const staged = await tx
            .table<LocalProfile, string>("_mig_localProfiles")
            .toArray();
          if (staged.length > 0) {
            await tx
              .table<LocalProfile, string>("localProfiles")
              .bulkPut(staged);
          }
        }
      });

    // v12: Remove temporary `_mig_localProfiles` staging store.
    this.version(12).stores({
      school: "id",
      gradingScale: "minPercent, schoolId",
      classes: "id, schoolId",
      students: "id, schoolId, classId, roll, &[classId+roll]",
      mtrRecords: "id, schoolId, classId, studentId",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
      flnPhases: "id, schoolId, classId, studentId, phase, subject",
      localProfiles: "id, &email, schoolId",
      attendance:
        "id, schoolId, classId, studentId, date, [classId+date], &[studentId+date]",
      meta: "key",
      _mig_localProfiles: null,
    });

    // v13: Clean up orphaned mtrRecords, flnPhases, and attendance rows whose student no longer exists.
    this.version(13)
      .stores({
        school: "id",
        gradingScale: "minPercent, schoolId",
        classes: "id, schoolId",
        students: "id, schoolId, classId, roll, &[classId+roll]",
        mtrRecords: "id, schoolId, classId, studentId",
        snapshots: "++id, schoolId, createdAt",
        users: "id, &email, schoolId",
        flnPhases: "id, schoolId, classId, studentId, phase, subject",
        localProfiles: "id, &email, schoolId",
        attendance:
          "id, schoolId, classId, studentId, date, [classId+date], &[studentId+date]",
        meta: "key",
      })
      .upgrade(async (tx) => {
        const studentIds = new Set(
          (await tx
            .table<Student, string>("students")
            .toCollection()
            .primaryKeys()) as string[],
        );

        const cleanOrphans = async (tableName: string) => {
          if (!tx.idbtrans.db.objectStoreNames.contains(tableName)) return;
          const tbl = tx.table<{ id: string; studentId?: string }, string>(
            tableName,
          );
          const rows = await tbl.toArray();
          const orphanIds = rows
            .filter((r) => !r.studentId || !studentIds.has(r.studentId))
            .map((r) => r.id);
          if (orphanIds.length > 0) {
            await tbl.bulkDelete(orphanIds);
          }
        };

        await Promise.all([
          cleanOrphans("mtrRecords"),
          cleanOrphans("flnPhases"),
          cleanOrphans("attendance"),
        ]);
      });

    // v14: Add immutable auditLogs store and normalize user approval + class assignment scope.
    this.version(14)
      .stores({
        school: "id",
        gradingScale: "minPercent, schoolId",
        classes: "id, schoolId",
        students: "id, schoolId, classId, roll, &[classId+roll]",
        mtrRecords: "id, schoolId, classId, studentId",
        snapshots: "++id, schoolId, createdAt",
        users: "id, &email, schoolId",
        flnPhases: "id, schoolId, classId, studentId, phase, subject",
        localProfiles: "id, &email, schoolId",
        attendance:
          "id, schoolId, classId, studentId, date, [classId+date], &[studentId+date]",
        meta: "key",
        auditLogs: "++id, schoolId, actorId, action, resourceType, timestamp",
      })
      .upgrade(async (tx) => {
        if (!tx.idbtrans.db.objectStoreNames.contains("users")) return;
        const usersTable = tx.table<LocalUser, string>("users");
        const existingUsers = await usersTable.toArray();
        for (const u of existingUsers) {
          const normalizedApproved = u.approved !== false;
          const normalizedClasses: number[] | "all" =
            u.assignedClassIds !== undefined
              ? u.assignedClassIds
              : u.role === "admin" ||
                  u.role === "head_teacher" ||
                  u.role === "viewer"
                ? "all"
                : [];
          if (
            u.approved !== normalizedApproved ||
            u.assignedClassIds !== normalizedClasses
          ) {
            await usersTable.put({
              ...u,
              approved: normalizedApproved,
              assignedClassIds: normalizedClasses,
            });
          }
        }
      });

    // v15: Add durable resumable importJobs store and backfill OCC version + updatedAt on mutable stores.
    this.version(15)
      .stores({
        school: "id",
        gradingScale: "minPercent, schoolId",
        classes: "id, schoolId",
        students: "id, schoolId, classId, roll, &[classId+roll]",
        mtrRecords: "id, schoolId, classId, studentId",
        snapshots: "++id, schoolId, createdAt",
        users: "id, &email, schoolId",
        flnPhases: "id, schoolId, classId, studentId, phase, subject",
        localProfiles: "id, &email, schoolId",
        attendance:
          "id, schoolId, classId, studentId, date, [classId+date], &[studentId+date]",
        meta: "key",
        auditLogs: "++id, schoolId, actorId, action, resourceType, timestamp",
        importJobs: "id, schoolId, status, updatedAt",
      })
      .upgrade(async (tx) => {
        const nowIso = new Date().toISOString();
        const mutableStores = [
          "school",
          "gradingScale",
          "classes",
          "students",
          "mtrRecords",
          "flnPhases",
          "attendance",
          "users",
        ] as const;
        for (const storeName of mutableStores) {
          if (!tx.idbtrans.db.objectStoreNames.contains(storeName)) continue;
          const store = tx.idbtrans.objectStore(storeName);
          const rows = await new Promise<Array<Record<string, unknown>>>(
            (resolve, reject) => {
              const req = store.getAll();
              req.onsuccess = () =>
                resolve((req.result as Array<Record<string, unknown>>) ?? []);
              req.onerror = () =>
                reject(req.error ?? new Error(`Failed reading ${storeName}`));
            },
          );
          for (const row of rows) {
            const hasValidVersion =
              typeof row.version === "number" &&
              Number.isInteger(row.version) &&
              row.version >= 1;
            const hasUpdatedAt =
              typeof row.updatedAt === "string" && row.updatedAt.trim() !== "";
            if (!hasValidVersion || !hasUpdatedAt) {
              await new Promise<void>((resolve, reject) => {
                const putReq = store.put({
                  ...row,
                  version: hasValidVersion ? row.version : 1,
                  updatedAt: hasUpdatedAt ? row.updatedAt : nowIso,
                });
                putReq.onsuccess = () => resolve();
                putReq.onerror = () =>
                  reject(
                    putReq.error ?? new Error(`Failed upgrading ${storeName}`),
                  );
              });
            }
          }
        }
      });

    // v16: Add TTL-bounded processedOps store and upgrade composite natural keys to
    // school-scoped unique indexes (&[schoolId+...]) so UUIDv7 PKs are multi-tenant safe.
    this.version(16)
      .stores({
        school: "id",
        gradingScale: "minPercent, schoolId",
        classes: "id, schoolId",
        students:
          "id, schoolId, classId, roll, &[schoolId+classId+roll], [classId+roll]",
        mtrRecords:
          "id, schoolId, classId, studentId, &[schoolId+studentId+phase]",
        snapshots: "++id, schoolId, createdAt",
        users: "id, &email, schoolId",
        flnPhases:
          "id, schoolId, classId, studentId, phase, subject, &[schoolId+studentId+phase+subject]",
        localProfiles: "id, &email, schoolId",
        attendance:
          "id, schoolId, classId, studentId, date, [classId+date], &[schoolId+studentId+date]",
        meta: "key",
        auditLogs: "++id, schoolId, actorId, action, resourceType, timestamp",
        importJobs: "id, schoolId, status, updatedAt",
        processedOps:
          "opId, schoolId, actorId, operation, expiresAt, createdAt",
      })
      .upgrade(async (tx) => {
        const scopedTables = [
          "students",
          "mtrRecords",
          "flnPhases",
          "attendance",
        ] as const;
        for (const storeName of scopedTables) {
          if (!tx.idbtrans.db.objectStoreNames.contains(storeName)) continue;
          const store = tx.idbtrans.objectStore(storeName);
          const rows = await new Promise<Array<Record<string, unknown>>>(
            (resolve, reject) => {
              const req = store.getAll();
              req.onsuccess = () =>
                resolve((req.result as Array<Record<string, unknown>>) ?? []);
              req.onerror = () =>
                reject(req.error ?? new Error(`Failed reading ${storeName}`));
            },
          );
          for (const row of rows) {
            const needsSchool =
              typeof row.schoolId !== "string" || row.schoolId.trim() === "";
            const needsMtrPhase =
              storeName === "mtrRecords" &&
              (typeof row.phase !== "string" || row.phase.trim() === "");
            if (needsSchool || needsMtrPhase) {
              await new Promise<void>((resolve, reject) => {
                const putReq = store.put({
                  ...row,
                  ...(needsSchool ? { schoolId: "school" } : {}),
                  ...(needsMtrPhase ? { phase: "baseline" } : {}),
                });
                putReq.onsuccess = () => resolve();
                putReq.onerror = () =>
                  reject(
                    putReq.error ?? new Error(`Failed upgrading ${storeName}`),
                  );
              });
            }
          }
        }
      });

    // v17: Add durable transactional syncOutbox & syncConflicts stores for
    // per-entity ordered Dexie -> Supabase synchronization and ADR-003 conflict resolution.
    this.version(17).stores({
      school: "id",
      gradingScale: "minPercent, schoolId",
      classes: "id, schoolId",
      students:
        "id, schoolId, classId, roll, &[schoolId+classId+roll], [classId+roll]",
      mtrRecords:
        "id, schoolId, classId, studentId, &[schoolId+studentId+phase]",
      snapshots: "++id, schoolId, createdAt",
      users: "id, &email, schoolId",
      flnPhases:
        "id, schoolId, classId, studentId, phase, subject, &[schoolId+studentId+phase+subject]",
      localProfiles: "id, &email, schoolId",
      attendance:
        "id, schoolId, classId, studentId, date, [classId+date], &[schoolId+studentId+date]",
      meta: "key",
      auditLogs: "++id, schoolId, actorId, action, resourceType, timestamp",
      importJobs: "id, schoolId, status, updatedAt",
      processedOps: "opId, schoolId, actorId, operation, expiresAt, createdAt",
      syncOutbox:
        "opId, schoolId, [schoolId+entity+entityId], [schoolId+status], status, nextAttemptAt, createdAt",
      syncConflicts:
        "id, schoolId, opId, [schoolId+status], entityId, createdAt",
    });

    // v18: Upgrade legacy 50/70-mark active primary subjects to 100 marks per NCTB 2026
    // (Class 1-2: 50% Formative + 50% Summative; Class 3-5: 30% Formative + 70% Summative;
    // Teacher-Guide-only subjects: 100% Formative). Inactive (0-mark) slots remain untouched.
    this.version(18)
      .stores({
        school: "id",
        gradingScale: "minPercent, schoolId",
        classes: "id, schoolId",
        students:
          "id, schoolId, classId, roll, &[schoolId+classId+roll], [classId+roll]",
        mtrRecords:
          "id, schoolId, classId, studentId, &[schoolId+studentId+phase]",
        snapshots: "++id, schoolId, createdAt",
        users: "id, &email, schoolId",
        flnPhases:
          "id, schoolId, classId, studentId, phase, subject, &[schoolId+studentId+phase+subject]",
        localProfiles: "id, &email, schoolId",
        attendance:
          "id, schoolId, classId, studentId, date, [classId+date], &[schoolId+studentId+date]",
        meta: "key",
        auditLogs: "++id, schoolId, actorId, action, resourceType, timestamp",
        importJobs: "id, schoolId, status, updatedAt",
        processedOps:
          "opId, schoolId, actorId, operation, expiresAt, createdAt",
        syncOutbox:
          "opId, schoolId, [schoolId+entity+entityId], [schoolId+status], status, nextAttemptAt, createdAt",
        syncConflicts:
          "id, schoolId, opId, [schoolId+status], entityId, createdAt",
      })
      .upgrade(async (tx) => {
        const classesTable = tx.table<ClassConfig, number>("classes");
        const allClasses = await classesTable.toArray();
        for (const cls of allClasses) {
          if (!Array.isArray(cls.subjects)) continue;
          let changed = false;
          const updatedSubjects = cls.subjects.map((sub) => {
            if (sub.fullMarks === 50 || sub.fullMarks === 70) {
              changed = true;
              return { ...sub, fullMarks: 100 };
            }
            return sub;
          });
          if (changed) {
            await classesTable.put({ ...cls, subjects: updatedSubjects });
          }
        }
      });

    // Runtime persistence boundary: every Dexie creating/updating write validates
    // row-level domain invariants synchronously so no code path can bypass them.
    this.installDomainHooks();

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

  private installDomainHooks(): void {
    attachRowValidation(this.school, "school", validateSchoolRecord, {
      ensureOcc: true,
    });
    attachRowValidation(
      this.gradingScale,
      "gradingScale",
      validateGradingScaleRow,
      { ensureOcc: true },
    );
    attachRowValidation(this.classes, "classes", validateClassConfig, {
      ensureOcc: true,
    });
    attachRowValidation(this.students, "students", validateStudentRecord, {
      ensureOcc: true,
    });
    attachRowValidation(this.mtrRecords, "mtrRecords", validateMtrRecord, {
      ensureOcc: true,
    });
    attachRowValidation(this.flnPhases, "flnPhases", validateFlnPhaseRecord, {
      ensureOcc: true,
    });
    attachRowValidation(
      this.attendance,
      "attendance",
      (row) => validateAttendanceRecord(row, getMaxAllowedAttendanceDate()),
      { ensureOcc: true },
    );
    attachRowValidation(this.users, "users", validateUserRecord, {
      ensureOcc: true,
    });
    attachRowValidation(this.snapshots, "snapshots", validateSnapshotRecord);
    attachRowValidation(this.auditLogs, "auditLogs", validateAuditLogRecord);
    attachRowValidation(this.importJobs, "importJobs", validateImportJobRecord);
    attachRowValidation(
      this.processedOps,
      "processedOps",
      validateProcessedOpRecord,
    );
    attachRowValidation(
      this.syncOutbox,
      "syncOutbox",
      validateSyncOutboxRecord,
    );
    attachRowValidation(
      this.syncConflicts,
      "syncConflicts",
      validateSyncConflictRecord,
    );
  }

  override open(): PromiseExtended<Dexie> {
    if (this.legacyMigrationChecked || this.isOpen()) {
      return super.open();
    }
    return Dexie.Promise.resolve()
      .then(() => migrateLegacyV3V4IfNeeded(this.name))
      .then(() => {
        this.legacyMigrationChecked = true;
        return super.open();
      });
  }
}

function clonePlain(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(clonePlain);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = clonePlain(v);
  }
  return out;
}

function applyModifications<T extends object>(
  base: T,
  mods: Record<string, unknown>,
): Record<string, unknown> {
  const merged = clonePlain(base) as Record<string, unknown>;
  for (const [keyPath, rawVal] of Object.entries(mods)) {
    const parts = keyPath.split(".");
    if (parts.length === 1) {
      if (rawVal === undefined) {
        delete merged[keyPath];
      } else {
        merged[keyPath] = clonePlain(rawVal);
      }
      continue;
    }
    let cursor = merged;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (!part) continue;
      const next = cursor[part];
      if (next === null || typeof next !== "object" || Array.isArray(next)) {
        cursor[part] = {};
      }
      cursor = cursor[part] as Record<string, unknown>;
    }
    const leaf = parts[parts.length - 1];
    if (!leaf) continue;
    if (rawVal === undefined) {
      delete cursor[leaf];
    } else {
      cursor[leaf] = clonePlain(rawVal);
    }
  }
  return merged;
}

function attachRowValidation<T extends object, TKey, TValidated>(
  table: Table<T, TKey>,
  tableName: string,
  validator: (raw: unknown) => Result<TValidated, DomainError>,
  opts?: { ensureOcc?: boolean },
): void {
  table.hook("creating", (_primKey, obj) => {
    if (opts?.ensureOcc) {
      const rec = obj as Record<string, unknown>;
      if (rec.version === undefined) {
        rec.version = 1;
      }
      if (typeof rec.updatedAt !== "string" || rec.updatedAt.trim() === "") {
        rec.updatedAt = new Date().toISOString();
      }
    }
    unwrapResult(validator(obj), `db.${tableName}.creating`);
  });

  table.hook("updating", (modifications, _primKey, obj) => {
    const candidate = applyModifications(
      obj,
      modifications as Record<string, unknown>,
    );
    unwrapResult(validator(candidate), `db.${tableName}.updating`);
  });
}

const LEGACY_V5_PK_STORES = [
  "gradingScale",
  "classes",
  "students",
  "mtrRecords",
] as const;

async function migrateLegacyV3V4IfNeeded(dbName: string): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  if (typeof indexedDB.databases !== "function") return;

  let existingVersion: number | undefined;
  try {
    const list = await indexedDB.databases();
    const entry = list.find((d) => d.name === dbName);
    if (!entry || !entry.version || entry.version > 40) return;
    existingVersion = entry.version;
  } catch (err) {
    console.warn("[DB] indexedDB.databases() probe failed:", err);
    return;
  }

  // Extract all rows from legacy v3/v4 stores before recreating with v5 primary keys
  const saved = await new Promise<Record<string, unknown[]>>(
    (resolve, reject) => {
      const req = indexedDB.open(dbName, existingVersion);
      req.onerror = () =>
        reject(req.error ?? new Error("Legacy IDB open failed"));
      req.onsuccess = () => {
        const idb = req.result;
        const present = LEGACY_V5_PK_STORES.filter((s) =>
          idb.objectStoreNames.contains(s),
        );
        if (present.length === 0) {
          idb.close();
          resolve({});
          return;
        }
        const tx = idb.transaction([...present], "readonly");
        const out: Record<string, unknown[]> = {};
        for (const storeName of present) {
          const getReq = tx.objectStore(storeName).getAll();
          getReq.onsuccess = () => {
            out[storeName] = getReq.result ?? [];
          };
        }
        tx.oncomplete = () => {
          idb.close();
          resolve(out);
        };
        tx.onerror = () => {
          const err = tx.error ?? new Error("Legacy IDB read failed");
          idb.close();
          reject(err);
        };
      };
    },
  );

  // Recreate affected stores with v5 primary keys at IDB version 45 (= Dexie 4.5)
  await new Promise<void>((resolve, reject) => {
    const req = indexedDB.open(dbName, 45);
    req.onerror = () =>
      reject(req.error ?? new Error("Legacy IDB upgrade failed"));
    req.onupgradeneeded = () => {
      const idb = req.result;
      const recreateStore = (
        name: (typeof LEGACY_V5_PK_STORES)[number],
        keyPath: string,
        indexes: Array<{
          name: string;
          keyPath: string | string[];
          unique: boolean;
        }>,
      ) => {
        if (idb.objectStoreNames.contains(name)) {
          idb.deleteObjectStore(name);
        }
        const store = idb.createObjectStore(name, { keyPath });
        for (const idx of indexes) {
          store.createIndex(idx.name, idx.keyPath, { unique: idx.unique });
        }
        for (const row of saved[name] ?? []) {
          if (row && typeof row === "object") {
            const putReq = store.put(row);
            putReq.onerror = (ev) => {
              ev.preventDefault();
            };
          }
        }
      };

      recreateStore("gradingScale", "minPercent", [
        { name: "schoolId", keyPath: "schoolId", unique: false },
      ]);
      recreateStore("classes", "id", [
        { name: "schoolId", keyPath: "schoolId", unique: false },
      ]);
      recreateStore("students", "id", [
        { name: "schoolId", keyPath: "schoolId", unique: false },
        { name: "classId", keyPath: "classId", unique: false },
        { name: "roll", keyPath: "roll", unique: false },
        { name: "[classId+roll]", keyPath: ["classId", "roll"], unique: true },
      ]);
      recreateStore("mtrRecords", "id", [
        { name: "schoolId", keyPath: "schoolId", unique: false },
        { name: "classId", keyPath: "classId", unique: false },
        { name: "studentId", keyPath: "studentId", unique: false },
      ]);
    };
    req.onsuccess = () => {
      req.result.close();
      resolve();
    };
  });
}

export const db = new AppDB();

export interface SafeDbOpenResult {
  ok: boolean;
  timedOut: boolean;
  blocked: boolean;
  error?: string | undefined;
}

/**
 * Opens IndexedDB safely with a bounded timeout and blocked/error fallback.
 * Never deletes or overwrites user data on failure so the app never hangs on
 * the loading screen ("লোড হচ্ছে…").
 */
export async function openDatabaseSafely(
  timeoutMs = DB_INIT_TIMEOUT_MS,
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

import { db } from "../db/schema";
import { sanitizeLegacyFlnScores } from "../domain/flnRubrics";
import { validateClassConfig } from "../domain";
import { ValidationError } from "./errors";
import { reportError } from "./errorReporter";
import { SCHOOL_ID, stampSchoolId } from "./schoolScope";
import { normalizeAndValidateText, validateLogoDataUrl } from "./sanitization";
import { sanitizeRawStudentPhotoUrl } from "./studentPhoto";
import type {
  School,
  GradingScaleRow,
  ClassConfig,
  Student,
  MTRRecord,
  FLNPhaseRecord,
  AttendanceRecord,
} from "../types";

export const CURRENT_BACKUP_VERSION = 2;

export interface Backup {
  version: 1 | 2;
  exportedAt: string;
  school?: School | undefined;
  gradingScale: GradingScaleRow[];
  classes: ClassConfig[];
  students: Student[];
  mtrRecords: MTRRecord[];
  flnPhases: FLNPhaseRecord[];
  attendance?: AttendanceRecord[] | undefined;
}

export async function buildBackup(schoolId?: string): Promise<Backup> {
  const effectiveSchoolId = schoolId;
  const [
    school,
    gradingScale,
    classes,
    students,
    mtrRecords,
    flnPhases,
    attendance,
  ] = effectiveSchoolId
    ? await Promise.all([
        db.school.get(effectiveSchoolId),
        db.gradingScale.where("schoolId").equals(effectiveSchoolId).toArray(),
        db.classes.where("schoolId").equals(effectiveSchoolId).toArray(),
        db.students.where("schoolId").equals(effectiveSchoolId).toArray(),
        db.mtrRecords.where("schoolId").equals(effectiveSchoolId).toArray(),
        db.flnPhases.where("schoolId").equals(effectiveSchoolId).toArray(),
        db.attendance.where("schoolId").equals(effectiveSchoolId).toArray(),
      ])
    : await Promise.all([
        db.school.get("school"),
        db.gradingScale.toArray(),
        db.classes.toArray(),
        db.students.toArray(),
        db.mtrRecords.toArray(),
        db.flnPhases.toArray(),
        db.attendance.toArray(),
      ]);
  return {
    version: CURRENT_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    school,
    gradingScale,
    classes,
    students,
    mtrRecords,
    flnPhases,
    attendance,
  };
}

export const LAST_BACKUP_STORAGE_KEY = "bejkhonda-last-backup";

export function recordLastBackupTime(): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(LAST_BACKUP_STORAGE_KEY, new Date().toISOString());
    }
  } catch (err) {
    reportError(err, "backup.recordLastBackupTime", {
      key: LAST_BACKUP_STORAGE_KEY,
    });
  }
}

export function getLastBackupTime(): string | null {
  if (typeof localStorage === "undefined") return null;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(LAST_BACKUP_STORAGE_KEY);
  } catch (err) {
    reportError(err, "backup.getLastBackupTime.getItem", {
      key: LAST_BACKUP_STORAGE_KEY,
    });
    return null;
  }
  if (raw === null) return null;
  if (Number.isNaN(new Date(raw).getTime())) {
    reportError(
      new ValidationError({
        code: "SCHEMA_VALIDATION_ERROR",
        userMessage: {
          bn: `লোকাল স্টোরেজ ডেটা সঠিক নয় (${LAST_BACKUP_STORAGE_KEY})`,
          en: "Invalid ISO timestamp",
        },
      }),
      "backup.getLastBackupTime.schemaValidate",
      { key: LAST_BACKUP_STORAGE_KEY },
    );
    return null;
  }
  return raw;
}

export function getBackupFreshness(): {
  needsBackup: boolean;
  daysAgo: number | null;
  message: string;
} {
  const last = getLastBackupTime();
  if (!last) {
    return {
      needsBackup: true,
      daysAgo: null,
      message: "এখনও কোনো ব্যাকআপ নেওয়া হয়নি",
    };
  }
  const lastTime = new Date(last).getTime();
  if (isNaN(lastTime)) {
    return {
      needsBackup: true,
      daysAgo: null,
      message: "এখনও কোনো ব্যাকআপ নেওয়া হয়নি",
    };
  }
  const diffDays = Math.floor((Date.now() - lastTime) / (1000 * 60 * 60 * 24));
  if (diffDays >= 7) {
    return {
      needsBackup: true,
      daysAgo: diffDays,
      message: `শেষ ব্যাকআপ ${diffDays} দিন আগের`,
    };
  }
  return {
    needsBackup: false,
    daysAgo: diffDays,
    message:
      diffDays === 0
        ? "আজকে ব্যাকআপ নেওয়া হয়েছে"
        : `${diffDays} দিন আগে ব্যাকআপ নেওয়া হয়েছে`,
  };
}

export async function downloadBackup(): Promise<string> {
  const data = await buildBackup();
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `bejkhonda-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Defer revoking the blob URL so mobile WebViews/Safari finish starting the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  recordLastBackupTime();
  return json;
}

/** Keys that would enable prototype pollution if restored from a backup file. */
const POLLUTED_KEYS = ["__proto__", "constructor", "prototype"];

/** Recursively scan a parsed JSON value for prototype-pollution keys. */
function containsPollutedKeys(value: unknown): boolean {
  if (value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(containsPollutedKeys);
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (POLLUTED_KEYS.includes(key.toLowerCase())) return true;
    if (containsPollutedKeys(obj[key])) return true;
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export interface ParsedBackupData {
  school?: School | undefined;
  gradingScale: GradingScaleRow[];
  classes: ClassConfig[];
  students: Student[];
  mtrRecords: MTRRecord[];
  flnPhases: FLNPhaseRecord[];
  attendance: AttendanceRecord[];
}

/**
 * Parse + validate a backup JSON (async: lazy-loads the zod boundary).
 * Callers that run inside a Dexie transaction must parse BEFORE opening
 * it — awaiting the dynamic import mid-transaction kills the tx.
 */
export async function parseBackup(json: string): Promise<ParsedBackupData> {
  // Lazy: keeps zod/boundarySchemas out of the initial bundle (budget guard).
  const { parseBackupJsonBoundary } = await import("./boundarySchemas");
  const parsed = parseBackupJsonBoundary(json) as unknown as Record<
    string,
    unknown
  >;
  // Reject prototype-pollution keys (__proto__, constructor) at any depth so
  // a malicious backup cannot poison objects restored into the app.
  if (containsPollutedKeys(parsed)) {
    throw new Error("ব্যাকআপে নিরাপদবিরোধী কী পাওয়া গেছে।");
  }
  if (!isPlainObject(parsed)) {
    throw new Error("ব্যাকআপ ফাইলের গঠন সঠিক নয়");
  }

  const rawVersion = parsed.version;
  if (rawVersion !== undefined && rawVersion !== 1 && rawVersion !== 2) {
    throw new Error("অসমর্থিত ব্যাকআপ ভার্সন");
  }

  if (parsed.school !== undefined) {
    if (
      !isPlainObject(parsed.school) ||
      (parsed.school.id !== undefined && typeof parsed.school.id !== "string")
    ) {
      throw new Error("ব্যাকআপ ফাইলের গঠন সঠিক নয়");
    }
  }
  const rawSchool = parsed.school as School | undefined;
  const school = rawSchool
    ? {
        ...rawSchool,
        logoUrl: validateLogoDataUrl(rawSchool.logoUrl),
        headTeacherSignatureUrl: validateLogoDataUrl(
          rawSchool.headTeacherSignatureUrl,
        ),
        schoolSealUrl: validateLogoDataUrl(rawSchool.schoolSealUrl),
      }
    : undefined;

  if (
    !Array.isArray(parsed.gradingScale) ||
    !Array.isArray(parsed.classes) ||
    !Array.isArray(parsed.students)
  ) {
    throw new Error("ব্যাকআপ ফাইলের গঠন সঠিক নয়");
  }

  const rawMtrRecords = parsed.mtrRecords ?? [];
  const rawFlnPhases = parsed.flnPhases ?? [];
  const rawAttendance = parsed.attendance ?? [];
  if (
    !Array.isArray(rawMtrRecords) ||
    !Array.isArray(rawFlnPhases) ||
    !Array.isArray(rawAttendance)
  ) {
    throw new Error("ব্যাকআপ ফাইলের গঠন সঠিক নয়");
  }

  const gradingScale: GradingScaleRow[] = [];
  for (const row of parsed.gradingScale) {
    if (
      !isPlainObject(row) ||
      typeof row.minPercent !== "number" ||
      !Number.isFinite(row.minPercent)
    ) {
      throw new Error("ব্যাকআপ ফাইলের গঠন সঠিক নয়");
    }
    gradingScale.push(row as unknown as GradingScaleRow);
  }

  const mtrRecords: MTRRecord[] = [];
  for (const row of rawMtrRecords) {
    if (
      !isPlainObject(row) ||
      typeof row.id !== "string" ||
      row.id.trim() === ""
    ) {
      throw new Error("ব্যাকআপ ফাইলের গঠন সঠিক নয়");
    }
    mtrRecords.push(row as unknown as MTRRecord);
  }

  const flnPhases: FLNPhaseRecord[] = [];
  for (const row of rawFlnPhases) {
    if (
      !isPlainObject(row) ||
      typeof row.id !== "string" ||
      row.id.trim() === ""
    ) {
      throw new Error("ব্যাকআপ ফাইলের গঠন সঠিক নয়");
    }
    flnPhases.push(row as unknown as FLNPhaseRecord);
  }

  const attendance: AttendanceRecord[] = [];
  for (const row of rawAttendance) {
    if (
      !isPlainObject(row) ||
      typeof row.id !== "string" ||
      row.id.trim() === "" ||
      typeof row.studentId !== "string" ||
      typeof row.date !== "string"
    ) {
      throw new Error("ব্যাকআপ ফাইলের গঠন সঠিক নয়");
    }
    attendance.push(row as unknown as AttendanceRecord);
  }

  // Row-level validation: a single malformed or duplicate row must never corrupt the DB or
  // crash every page. Invalid rows are dropped (and reported via console).
  const seenStudentIds = new Set<string>();
  const seenClassRolls = new Set<string>();
  const students = parsed.students
    .filter((s): s is Student => {
      const row = s as Student;
      const ok =
        isPlainObject(s) &&
        typeof row.name === "string" &&
        row.name.trim() !== "" &&
        Number.isInteger(row.classId) &&
        Number.isInteger(row.roll) &&
        row.roll > 0 &&
        isPlainObject(row.marks);
      if (!ok) {
        console.warn(
          "[Backup] Dropping malformed student row: missing required fields",
        );
        return false;
      }
      const classRoll = `${row.classId}_${row.roll}`;
      const id = row.id ?? classRoll;
      if (seenStudentIds.has(id) || seenClassRolls.has(classRoll)) {
        console.warn(
          "[Backup] Dropping duplicate student record (class and roll combination already processed)",
        );
        return false;
      }
      seenStudentIds.add(id);
      seenClassRolls.add(classRoll);
      return true;
    })
    .map((s) => ({
      ...s,
      id: s.id ?? `${s.classId}_${s.roll}`,
      name: normalizeAndValidateText(s.name),
      guardian: s.guardian ? normalizeAndValidateText(s.guardian) : undefined,
      village: s.village ? normalizeAndValidateText(s.village) : undefined,
      photoUrl: sanitizeRawStudentPhotoUrl(
        typeof s.photoUrl === "string" ? s.photoUrl : undefined,
      ),
      specialNeeds: s.specialNeeds === true ? true : undefined,
    }));

  const classes = parsed.classes.filter((c): c is ClassConfig => {
    const row = c as ClassConfig;
    const valid =
      isPlainObject(c) &&
      validateClassConfig({ ...row, schoolId: row.schoolId || SCHOOL_ID }).ok;
    if (!valid)
      console.warn(
        "[Backup] Dropping malformed class row: failed domain class validation",
      );
    return valid;
  });
  if (classes.length === 0) throw new Error("Backup has no valid classes");

  return {
    school,
    gradingScale,
    classes,
    students,
    mtrRecords,
    flnPhases,
    attendance,
  };
}

/** Write parsed backup data (atomic). Safe to call inside a caller tx. */
export async function applyParsedBackup(data: ParsedBackupData): Promise<void> {
  const {
    school,
    gradingScale,
    classes,
    students,
    mtrRecords,
    flnPhases,
    attendance,
  } = data;

  await db.transaction(
    "rw",
    [
      db.school,
      db.gradingScale,
      db.classes,
      db.students,
      db.mtrRecords,
      db.flnPhases,
      db.attendance,
    ],
    async () => {
      const targetSchoolId = school?.id ?? "school";
      if (school) await db.school.put({ ...school, id: targetSchoolId });
      await db.gradingScale.where("schoolId").equals(targetSchoolId).delete();
      await db.gradingScale.bulkPut(
        stampSchoolId(gradingScale).map((r) => ({
          ...r,
          schoolId: targetSchoolId,
        })),
      );
      await db.classes.where("schoolId").equals(targetSchoolId).delete();
      await db.classes.bulkPut(
        stampSchoolId(classes).map((r) => ({ ...r, schoolId: targetSchoolId })),
      );
      await db.students.where("schoolId").equals(targetSchoolId).delete();
      await db.students.bulkPut(
        stampSchoolId(students).map((r) => ({
          ...r,
          schoolId: targetSchoolId,
        })),
      );
      await db.mtrRecords.where("schoolId").equals(targetSchoolId).delete();
      await db.mtrRecords.bulkPut(
        stampSchoolId(mtrRecords).map((r) => ({
          ...r,
          schoolId: targetSchoolId,
        })),
      );
      await db.flnPhases.where("schoolId").equals(targetSchoolId).delete();
      await db.flnPhases.bulkPut(
        stampSchoolId(flnPhases).map((r) => ({
          ...r,
          schoolId: targetSchoolId,
          scores: sanitizeLegacyFlnScores(r.subject, r.scores),
        })),
      );
      await db.attendance.where("schoolId").equals(targetSchoolId).delete();
      await db.attendance.bulkPut(
        stampSchoolId(attendance).map((r) => ({
          ...r,
          schoolId: targetSchoolId,
        })),
      );
    },
  );
}

/** Replace all app data with the contents of a JSON backup (atomic). */
export async function applyBackup(json: string): Promise<void> {
  await applyParsedBackup(await parseBackup(json));
}

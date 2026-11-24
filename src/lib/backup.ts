import { db } from "../db/schema";
import { stampSchoolId } from "./schoolScope";
import { sanitizeInputText } from "./sanitization";
import type {
  School,
  GradingScaleRow,
  ClassConfig,
  Student,
  MTRRecord,
  FLNPhaseRecord,
} from "../types";

export interface Backup {
  version: 1;
  exportedAt: string;
  school?: School;
  gradingScale: GradingScaleRow[];
  classes: ClassConfig[];
  students: Student[];
  mtrRecords: MTRRecord[];
  flnPhases: FLNPhaseRecord[];
}

export async function buildBackup(): Promise<Backup> {
  const [school, gradingScale, classes, students, mtrRecords, flnPhases] =
    await Promise.all([
      db.school.get("school"),
      db.gradingScale.toArray(),
      db.classes.toArray(),
      db.students.toArray(),
      db.mtrRecords.toArray(),
      db.flnPhases.toArray(),
    ]);
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    school,
    gradingScale,
    classes,
    students,
    mtrRecords,
    flnPhases,
  };
}

export const LAST_BACKUP_STORAGE_KEY = "bejkhonda-last-backup";

export function recordLastBackupTime(): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(LAST_BACKUP_STORAGE_KEY, new Date().toISOString());
    }
  } catch {
    // non-fatal: backup timestamp is best-effort
  }
}

export function getLastBackupTime(): string | null {
  try {
    if (typeof localStorage !== "undefined") {
      return localStorage.getItem(LAST_BACKUP_STORAGE_KEY);
    }
  } catch {
    // non-fatal: backup timestamp is best-effort
  }
  return null;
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
  URL.revokeObjectURL(url);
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

/** Replace all app data with the contents of a JSON backup (atomic). */
export async function applyBackup(json: string): Promise<void> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("ব্যাকআপ ফাইল সঠিক JSON নয়");
  }
  // Reject prototype-pollution keys (__proto__, constructor) at any depth so
  // a malicious backup cannot poison objects restored into the app.
  if (containsPollutedKeys(parsed)) {
    throw new Error("ব্যাকআপে নিরাপদবিরোধী কী পাওয়া গেছে।");
  }
  const data = parsed as Backup;
  const school = data.school;
  if (
    !data ||
    typeof data !== "object" ||
    !Array.isArray(data.gradingScale) ||
    !Array.isArray(data.classes) ||
    !Array.isArray(data.students) ||
    !Array.isArray((data as Backup).mtrRecords ?? []) ||
    !Array.isArray((data as Backup).flnPhases ?? []) ||
    ((data as Backup).school !== undefined &&
      typeof (data as Backup).school !== "object")
  ) {
    throw new Error("ব্যাকআপ ফাইলের গঠন সঠিক নয়");
  }
  // Row-level validation: a single malformed or duplicate row must never corrupt the DB or
  // crash every page. Invalid rows are dropped (and reported via console).
  const seenStudentIds = new Set<string>();
  const seenClassRolls = new Set<string>();
  const students = (data.students as unknown[])
    .filter((s): s is Student => {
      const row = s as Student;
      const ok =
        !!s &&
        typeof s === "object" &&
        typeof row.name === "string" &&
        row.name.trim() !== "" &&
        Number.isInteger(row.classId) &&
        Number.isInteger(row.roll) &&
        row.roll > 0 &&
        row.marks != null &&
        typeof row.marks === "object";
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
      name: sanitizeInputText(s.name),
      guardian: s.guardian ? sanitizeInputText(s.guardian) : undefined,
      village: s.village ? sanitizeInputText(s.village) : undefined,
    }));

  const classes = (data.classes as unknown[]).filter((c): c is ClassConfig => {
    const row = c as ClassConfig;
    const ok =
      !!c &&
      typeof c === "object" &&
      Number.isInteger(row.id) &&
      typeof row.name === "string" &&
      Array.isArray(row.subjects);
    if (!ok)
      console.warn(
        "[Backup] Dropping malformed class row: missing id, name or subjects array",
      );
    return ok;
  });
  if (classes.length === 0) throw new Error("Backup has no valid classes");
  await db.transaction(
    "rw",
    [
      db.school,
      db.gradingScale,
      db.classes,
      db.students,
      db.mtrRecords,
      db.flnPhases,
    ],
    async () => {
      if (school) await db.school.put(school);
      await db.gradingScale.clear();
      await db.gradingScale.bulkPut(stampSchoolId(data.gradingScale));
      await db.classes.clear();
      await db.classes.bulkPut(stampSchoolId(data.classes));
      await db.students.clear();
      await db.students.bulkPut(stampSchoolId(students));
      await db.mtrRecords.clear();
      await db.mtrRecords.bulkPut(stampSchoolId(data.mtrRecords));
      await db.flnPhases.clear();
      await db.flnPhases.bulkPut(stampSchoolId(data.flnPhases ?? []));
    },
  );
}

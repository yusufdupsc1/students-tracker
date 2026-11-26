// SECURITY: xlsx has known Prototype Pollution (GHSA-4r6h) & ReDoS — mitigated by 10MB cap, trusted teacher uploads only, and sanitization below
import type { WorkBook, Sheet } from "xlsx";
import { db } from "../db/schema";
import { stampSchoolId } from "./schoolScope";
import type {
  School,
  GradingScaleRow,
  ClassConfig,
  Student,
  SubjectSlot,
} from "../types";
import { makeSubjectId } from "./classes";
import { sanitizeInputText } from "./sanitization";

// The source spreadsheet uses one sheet per class plus a 'Settings' sheet.
// Column/row coordinates below are 0-indexed (A1 = {r:0, c:0}), matching the
// existing Node seed script (scripts/seed-from-xlsx.mjs) and the dead importXlsx.js.
const SETTINGS_SHEET = "Settings";
const CLASS_SHEETS: [string, number][] = [
  ["প্রথম", 1],
  ["দ্বিতীয়", 2],
  ["তৃতীয়", 3],
  ["চতুর্থ", 4],
  ["পঞ্চম", 5],
];

export interface ImportResult {
  school: School;
  gradingScale: GradingScaleRow[];
  classes: ClassConfig[];
  students: Student[];
  /** Non-fatal warnings (e.g. missing roll) — import still proceeds. */
  issues: string[];
}

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

function str(v: unknown): string {
  if (v == null) return "";
  return String(v).trim();
}

function parseAddress(addr: string) {
  const out = { village: "", postOffice: "", upazila: "", district: "" };
  if (!addr) return out;
  for (const part of addr.split(",")) {
    const p = str(part);
    if (p.startsWith("গ্রাম"))
      out.village = p.replace(/^গ্রাম[:：]?\s*/, "").trim();
    else if (p.startsWith("পোস্ট"))
      out.postOffice = p.replace(/^পোস্ট[:：]?\s*/, "").trim();
    else if (p.startsWith("উপজেলা"))
      out.upazila = p.replace(/^উপজেলা[:：]?\s*/, "").trim();
    else if (p.startsWith("জেলা"))
      out.district = p
        .replace(/^জেলা[:：]?\s*/, "")
        .replace(/[।.]$/, "")
        .trim();
  }
  return out;
}

export async function parseWorkbook(wb: WorkBook): Promise<ImportResult> {
  const XLSX = await import("xlsx");
  const issues: string[] = [];
  // Mitigate Prototype Pollution: scrub dangerous keys from workbook
  try {
    const dangerous = ["__proto__", "constructor", "prototype"];
    for (const sheetName of Object.keys(wb.Sheets)) {
      const ws = wb.Sheets[sheetName];
      if (!ws) continue;
      for (const k of Object.keys(ws)) {
        if (dangerous.some((d) => k.includes(d))) delete ws[k];
      }
    }
  } catch {
    // non-fatal: sanitization is best-effort
  }

  const cellVal = (ws: Sheet | undefined, r: number, c: number): unknown => {
    if (!ws) return "";
    const cell = ws[XLSX.utils.encode_cell({ r, c })];
    return cell ? cell.v : "";
  };

  // --- Settings sheet: school + grading scale ---
  const settingsWs = wb.Sheets[SETTINGS_SHEET];
  if (!settingsWs) issues.push(`'Settings' শিট পাওয়া যায়নি`);

  const rawAddr = str(cellVal(settingsWs, 10, 1));
  const address = parseAddress(rawAddr);
  const school: School = {
    id: "school",
    name: str(cellVal(settingsWs, 4, 1)) || "বেজখন্ড সঃ প্রাঃ বিদ্যালয়",
    village: address.village || rawAddr,
    postOffice: address.postOffice,
    upazila: address.upazila,
    district: address.district,
  };

  const gradingScale: GradingScaleRow[] = [];
  for (let r = 15; r <= 21; r++) {
    const minPct = num(cellVal(settingsWs, r, 0));
    if (minPct == null) continue;
    gradingScale.push({
      minPercent: minPct,
      gpa: num(cellVal(settingsWs, r, 2)) ?? 0,
      grade: str(cellVal(settingsWs, r, 1)),
      remark: sanitizeInputText(str(cellVal(settingsWs, r, 4))),
    });
  }
  gradingScale.sort((a, b) => a.minPercent - b.minPercent);

  // --- Per-class sheets: subjects + students ---
  const classes: ClassConfig[] = [];
  const students: Student[] = [];

  for (const [sheetName, classId] of CLASS_SHEETS) {
    const cws = wb.Sheets[sheetName];
    if (!cws) {
      issues.push(`শিট "${sheetName}" পাওয়া যায়নি`);
      continue;
    }

    const subjects: SubjectSlot[] = [];
    const usedIds = new Set<string>();
    for (let c = 6; c <= 13; c++) {
      const label = cws[XLSX.utils.encode_cell({ r: 4, c })];
      if (!label || str(label.v) === "") break;
      const fullMarks = num(cws[XLSX.utils.encode_cell({ r: 3, c })]?.v) ?? 0;
      const name = str(label.v);
      subjects.push({
        id: makeSubjectId(name, subjects.length, usedIds),
        name,
        fullMarks,
      });
    }
    classes.push({ id: classId, name: sheetName, subjects });

    let maxRoll = 0;
    for (let r = 5; r < 200; r++) {
      const rawName = str(cellVal(cws, r, 3));
      const name = sanitizeInputText(rawName);
      if (!name) continue;
      const rollRaw = num(cws[XLSX.utils.encode_cell({ r, c: 1 })]?.v);
      if (rollRaw == null)
        issues.push(`ক্লাস ${sheetName}: "${name}" — রোল নেই`);
      // Fallback roll is unique per class (max+1), never a global counter,
      // so imported IDs can't collide across classes.
      const roll = rollRaw ?? ++maxRoll;
      if (rollRaw != null) maxRoll = Math.max(maxRoll, rollRaw);

      const marks: Record<string, number | null> = {};
      subjects.forEach((s, i) => {
        // null stays null (blank) — never coerced to 0 (trap #1).
        marks[s.name] = num(cws[XLSX.utils.encode_cell({ r, c: 6 + i })]?.v);
      });

      const attendance = num(cws[XLSX.utils.encode_cell({ r, c: 19 })]?.v);
      const rawGuardian = str(cws[XLSX.utils.encode_cell({ r, c: 4 })]?.v);
      const rawVillage = str(cws[XLSX.utils.encode_cell({ r, c: 5 })]?.v);
      students.push({
        id: `${classId}_${roll}`,
        classId,
        roll,
        name,
        guardian: rawGuardian
          ? sanitizeInputText(rawGuardian) || undefined
          : undefined,
        village: rawVillage
          ? sanitizeInputText(rawVillage) || undefined
          : undefined,
        attendance: attendance ?? undefined,
        marks,
      });
    }
  }

  return { school, gradingScale, classes, students, issues };
}

export const MAX_IMPORT_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

export async function importXlsxFile(file: File): Promise<ImportResult> {
  if (file.size > MAX_IMPORT_SIZE_BYTES) {
    throw new Error("ফাইলটি অনেক বড় (১০ MB-এর বেশি)");
  }
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  return parseWorkbook(wb);
}

/** Replace all app data with the parsed spreadsheet contents (atomic). */
export async function applyImport(result: ImportResult): Promise<void> {
  const { school, gradingScale, classes, students } = result;
  // The spreadsheet has no MTR data, so existing MTR records are intentionally
  // PRESERVED (never cleared) to avoid silent data loss on import.
  await db.transaction(
    "rw",
    db.school,
    db.gradingScale,
    db.classes,
    db.students,
    async () => {
      await db.school.clear();
      await db.gradingScale.clear();
      await db.classes.clear();
      await db.students.clear();
      await db.school.put(school);
      await db.gradingScale.bulkPut(stampSchoolId(gradingScale));
      await db.classes.bulkPut(stampSchoolId(classes));
      await db.students.bulkPut(stampSchoolId(students));
    },
  );
}

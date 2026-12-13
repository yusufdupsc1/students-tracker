// WARNING: package.json resolves vulnerable SheetJS 0.18.5 from npm (GHSA-4r6h
// prototype pollution, GHSA-5pgg ReDoS). The patched 0.20.3 exists only as a
// SheetJS CDN tarball, so `npm audit fix` cannot fix this. Mitigations below
// (10MB cap, key scrubbing, schema validation) run AFTER parsing and are
// defense-in-depth only. Pinning the patched tarball is plan item 1.3.
import type { WorkBook, WorkSheet } from "xlsx";
import { captureSnapshot } from "../db/snapshots";
import { db } from "../db/schema";
import { SCHOOL_ID, stampSchoolId } from "./schoolScope";
import type {
  School,
  GradingScaleRow,
  ClassConfig,
  Student,
  SubjectSlot,
} from "../types";
import { makeSubjectId } from "./classes";
import { computeImportDiff, type ImportDiff } from "./importDiff";
import {
  isValidatedImport,
  validateImportResult,
  type ImportResult,
  type ValidatedImport,
} from "./importSchema";
import { reportError } from "./errorReporter";
import { parseLocalizedNumber } from "./numerals";
import { normalizeAndValidateText } from "./sanitization";

export type { ImportResult, ValidatedImport };

// The source spreadsheet uses one sheet per class plus a 'Settings' sheet.
// Column/row coordinates below are 0-indexed (A1 = {r:0, c:0}), matching the
// existing Node seed script (scripts/seed-from-xlsx.mjs).
const SETTINGS_SHEET = "Settings";
const CLASS_SHEETS: [string, number][] = [
  ["প্রথম", 1],
  ["দ্বিতীয়", 2],
  ["তৃতীয়", 3],
  ["চতুর্থ", 4],
  ["পঞ্চম", 5],
];

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  return parseLocalizedNumber(
    typeof v === "number" || typeof v === "string" ? v : String(v),
  );
}

function str(v: unknown): string {
  if (v == null) return "";
  return String(v).trim();
}

/**
 * Recursively scrubs prototype-pollution keys (`__proto__`, `constructor`, `prototype`)
 * from parsed workbook structures and cells before reading properties.
 */
function scrubWorkbookPrototypePollution(
  target: unknown,
  seen = new WeakSet<object>(),
): void {
  if (target === null || typeof target !== "object") return;
  if (seen.has(target)) return;
  seen.add(target);

  if (Array.isArray(target)) {
    for (const item of target) {
      scrubWorkbookPrototypePollution(item, seen);
    }
    return;
  }

  const record = target as Record<string, unknown>;
  for (const key of Object.getOwnPropertyNames(record)) {
    if (FORBIDDEN_KEYS.has(key.toLowerCase())) {
      try {
        delete record[key];
      } catch (err) {
        reportError(err, "importXlsx.scrubPrototypePollution", { key });
      }
      continue;
    }
    scrubWorkbookPrototypePollution(record[key], seen);
  }
}

function getSheetBounds(
  XLSX: typeof import("xlsx"),
  ws: WorkSheet | undefined,
): {
  minRow: number;
  maxRow: number;
  maxSubjectCol: number;
  rowIndices: number[];
} {
  if (!ws) {
    return { minRow: 5, maxRow: -1, maxSubjectCol: 6, rowIndices: [] };
  }

  let refStartRow = 0;
  let refEndRow = -1;
  let refEndCol = 18;
  const ref = typeof ws["!ref"] === "string" ? ws["!ref"] : "";
  if (ref) {
    try {
      const decoded = XLSX.utils.decode_range(ref);
      if (
        Number.isFinite(decoded.s.r) &&
        Number.isFinite(decoded.e.r) &&
        decoded.e.r >= decoded.s.r
      ) {
        refStartRow = decoded.s.r;
        refEndRow = decoded.e.r;
      }
      if (Number.isFinite(decoded.e.c) && decoded.e.c >= decoded.s.c) {
        refEndCol = decoded.e.c;
      }
    } catch (err) {
      // Fall back to scanning populated cell keys directly if !ref is invalid
      reportError(err, "importXlsx.decodeRange");
    }
  }

  // Derive populated row indices bounded by ws["!ref"] so both 500+ row sheets
  // and sparse adversarial !ref ranges (e.g. A1:Z1048576) finish in O(cells).
  const rowSet = new Set<number>();
  for (const addr of Object.keys(ws)) {
    if (addr.startsWith("!")) continue;
    try {
      const cellCoord = XLSX.utils.decode_cell(addr);
      if (
        cellCoord.r >= Math.max(5, refStartRow) &&
        (refEndRow < 5 || cellCoord.r <= refEndRow)
      ) {
        rowSet.add(cellCoord.r);
      }
    } catch (err) {
      // Skip malformed cell address key
      reportError(err, "importXlsx.decodeCell", { addr });
    }
  }

  const rowIndices = Array.from(rowSet).sort((a, b) => a - b);
  return {
    minRow: Math.max(5, refStartRow),
    maxRow: rowIndices[rowIndices.length - 1] ?? refEndRow,
    maxSubjectCol: Math.min(Math.max(refEndCol, 6), 18),
    rowIndices,
  };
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

interface PendingXlsxRow {
  rowIndex: number;
  name: string;
  explicitRoll: number | null;
  guardian?: string | undefined;
  village?: string | undefined;
  attendance?: number | undefined;
  marks: Record<string, number | null>;
}

export async function parseWorkbook(wb: WorkBook): Promise<ValidatedImport> {
  if (
    !wb ||
    typeof wb !== "object" ||
    !wb.Sheets ||
    typeof wb.Sheets !== "object"
  ) {
    throw new Error("ওয়ার্কবুকের গঠন সঠিক নয়");
  }

  const XLSX = await import("xlsx");
  const issues: string[] = [];

  scrubWorkbookPrototypePollution(wb);

  const cellVal = (
    ws: WorkSheet | undefined,
    r: number,
    c: number,
  ): unknown => {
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
    name:
      normalizeAndValidateText(cellVal(settingsWs, 4, 1)) ||
      "বেজখন্ড সঃ প্রাঃ বিদ্যালয়",
    village: normalizeAndValidateText(address.village || rawAddr),
    postOffice: normalizeAndValidateText(address.postOffice),
    upazila: normalizeAndValidateText(address.upazila),
    district: normalizeAndValidateText(address.district),
  };

  const gradingScale: GradingScaleRow[] = [];
  for (let r = 15; r <= 21; r++) {
    const minPct = num(cellVal(settingsWs, r, 0));
    if (minPct == null || minPct < 0 || minPct > 100) continue;
    const gpa = num(cellVal(settingsWs, r, 2)) ?? 0;
    gradingScale.push({
      minPercent: minPct,
      gpa: gpa >= 0 ? gpa : 0,
      grade: normalizeAndValidateText(cellVal(settingsWs, r, 1)),
      remark: normalizeAndValidateText(cellVal(settingsWs, r, 4)),
    });
  }
  gradingScale.sort((a, b) => a.minPercent - b.minPercent);

  // --- Per-class sheets: subjects + two-pass students ---
  const classes: ClassConfig[] = [];
  const students: Student[] = [];

  for (const [sheetName, classId] of CLASS_SHEETS) {
    const cws = wb.Sheets[sheetName];
    if (!cws) {
      issues.push(`শিট "${sheetName}" পাওয়া যায়নি`);
      continue;
    }

    const { maxSubjectCol, rowIndices } = getSheetBounds(XLSX, cws);

    const subjects: SubjectSlot[] = [];
    const usedIds = new Set<string>();
    for (let c = 6; c <= maxSubjectCol; c++) {
      const label = cws[XLSX.utils.encode_cell({ r: 4, c })];
      const rawSubjName = label ? str(label.v) : "";
      if (!rawSubjName) break;
      const name = normalizeAndValidateText(rawSubjName);
      if (!name) break;
      const rawFullMarks =
        num(cws[XLSX.utils.encode_cell({ r: 3, c })]?.v) ?? 0;
      const fullMarks = rawFullMarks >= 0 ? rawFullMarks : 0;
      subjects.push({
        id: makeSubjectId(name, subjects.length, usedIds),
        name,
        fullMarks,
      });
    }
    classes.push({ id: classId, name: sheetName, subjects });

    // Pass 1: Collect rows and reserve explicit positive integer rolls first
    const pendingRows: PendingXlsxRow[] = [];
    const usedRolls = new Set<number>();

    for (const r of rowIndices) {
      const rawName = str(cellVal(cws, r, 3));
      const name = normalizeAndValidateText(rawName);
      if (!name) continue;

      const rollRaw = num(cws[XLSX.utils.encode_cell({ r, c: 1 })]?.v);
      let explicitRoll: number | null = null;
      if (rollRaw != null && Number.isInteger(rollRaw) && rollRaw > 0) {
        if (usedRolls.has(rollRaw)) {
          issues.push(
            `ক্লাস ${sheetName}: ডুপ্লিকেট রোল ${rollRaw} ("${name}") বাদ দেওয়া হয়েছে`,
          );
          continue;
        }
        explicitRoll = rollRaw;
        usedRolls.add(rollRaw);
      } else {
        issues.push(`ক্লাস ${sheetName}: "${name}" — রোল নেই`);
      }

      const marks: Record<string, number | null> = {};
      subjects.forEach((s, i) => {
        // null stays null (blank) — never coerced to 0.
        const val = num(cws[XLSX.utils.encode_cell({ r, c: 6 + i })]?.v);
        if (val !== null && val < 0) {
          marks[s.name] = null;
          issues.push(
            `ক্লাস ${sheetName} (${name}): ${s.name} ঋণাত্মক নম্বর (${val}) গ্রহণযোগ্য নয় — খালি ধরা হয়েছে`,
          );
        } else {
          marks[s.name] = val;
        }
      });

      const attRaw = num(cws[XLSX.utils.encode_cell({ r, c: 19 })]?.v);
      const attendance =
        attRaw !== null && attRaw >= 0 && attRaw <= 100 ? attRaw : undefined;
      const rawGuardian = str(cws[XLSX.utils.encode_cell({ r, c: 4 })]?.v);
      const rawVillage = str(cws[XLSX.utils.encode_cell({ r, c: 5 })]?.v);

      pendingRows.push({
        rowIndex: r,
        name,
        explicitRoll,
        guardian: rawGuardian
          ? normalizeAndValidateText(rawGuardian) || undefined
          : undefined,
        village: rawVillage
          ? normalizeAndValidateText(rawVillage) || undefined
          : undefined,
        attendance,
        marks,
      });
    }

    // Pass 2: Assign missing rolls without colliding with any explicit roll in this class
    let nextCandidateRoll = 1;
    for (const entry of pendingRows) {
      let roll = entry.explicitRoll;
      if (roll === null) {
        while (usedRolls.has(nextCandidateRoll)) {
          nextCandidateRoll += 1;
        }
        roll = nextCandidateRoll;
        usedRolls.add(roll);
        nextCandidateRoll += 1;
      }

      students.push({
        id: `${classId}_${roll}`,
        classId,
        roll,
        name: entry.name,
        guardian: entry.guardian,
        village: entry.village,
        attendance: entry.attendance,
        marks: entry.marks,
      });
    }
  }

  return validateImportResult({
    school,
    gradingScale,
    classes,
    students,
    issues,
  });
}

export const MAX_IMPORT_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

function hasSpreadsheetMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  // ZIP container (.xlsx / .xlsm) starts with PK\x03\x04
  const isZip =
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07);
  // OLE2 legacy binary (.xls) starts with D0 CF 11 E0
  const isOle2 =
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0;
  return isZip || isOle2;
}

export async function importXlsxFile(file: File): Promise<ValidatedImport> {
  if (file.size > MAX_IMPORT_SIZE_BYTES) {
    throw new Error("ফাইলটি অনেক বড় (১০ MB-এর বেশি)");
  }
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  if (!hasSpreadsheetMagicBytes(bytes)) {
    throw new Error("সঠিক .xlsx বা .xls স্প্রেডশিট ফাইল নয়");
  }
  const wb = XLSX.read(buf, { type: "array" });
  return parseWorkbook(wb);
}

export interface ApplyImportResult {
  dryRun: boolean;
  committed: boolean;
  counts: {
    classes: number;
    students: number;
    gradingScale: number;
  };
  diff: ImportDiff;
}

/** Replace all app data with validated import contents (dry-run or atomic single tx with auto-snapshot). */
export async function applyImport(
  result: ValidatedImport,
  options?: { dryRun?: boolean },
): Promise<ApplyImportResult> {
  if (!isValidatedImport(result)) {
    throw new Error("ইমপোর্ট প্রত্যাখ্যান করা হয়েছে: ইমপোর্ট ডেটা স্কিমা যাচাইকৃত নয়");
  }
  const validated = validateImportResult(result);
  const { school, gradingScale, classes, students } = validated;

  if (classes.length === 0 || students.length === 0) {
    throw new Error(
      "ইমপোর্ট প্রত্যাখ্যান করা হয়েছে: কমপক্ষে ১টি শ্রেণি ও ১ জন শিক্ষার্থী থাকতে হবে",
    );
  }

  const diff = await computeImportDiff(validated);
  const counts = {
    classes: classes.length,
    students: students.length,
    gradingScale: gradingScale.length,
  };

  if (options?.dryRun) {
    return {
      dryRun: true,
      committed: false,
      counts,
      diff,
    };
  }

  // Always capture a rollback snapshot before destructive replacement
  await captureSnapshot("ইমপোর্টের পূর্বে স্বয়ংক্রিয় ব্যাকআপ");

  // The spreadsheet has no MTR data, so existing MTR records are intentionally
  // PRESERVED (never cleared) to avoid silent data loss on import.
  await db.transaction(
    "rw",
    [db.school, db.gradingScale, db.classes, db.students],
    async () => {
      // Preserve stable UUIDv7 PKs for existing students matched by (schoolId, classId, roll)
      const effectiveSchoolId = school.id || SCHOOL_ID;
      const existingStudents = await db.students.toArray();
      const idByNaturalKey = new Map(
        existingStudents.map((s) => [
          `${s.schoolId ?? effectiveSchoolId}_${s.classId}_${s.roll}`,
          s.id,
        ]),
      );
      const reconciledStudents = stampSchoolId(
        students.map((s) => {
          const nk = `${s.schoolId ?? effectiveSchoolId}_${s.classId}_${s.roll}`;
          const existingId = idByNaturalKey.get(nk);
          return existingId ? { ...s, id: existingId } : s;
        }),
      );

      await db.school.clear();
      await db.gradingScale.clear();
      await db.classes.clear();
      await db.students.clear();
      await db.school.put(school);
      await db.gradingScale.bulkPut(stampSchoolId(gradingScale));
      await db.classes.bulkPut(stampSchoolId(classes));
      await db.students.bulkPut(reconciledStudents);
    },
  );

  return {
    dryRun: false,
    committed: true,
    counts,
    diff,
  };
}

// SheetJS is pinned to the patched 0.20.3 CDN tarball in package.json (the
// npm-registry 0.18.5 line is vulnerable to GHSA-4r6h prototype pollution and
// GHSA-5pgg ReDoS, and `npm audit fix` cannot reach the fix). The mitigations
// below (10MB cap, key scrubbing, schema validation) remain as
// defense-in-depth. Keep the tarball pin — do not revert to a registry range.
import type { WorkBook, WorkSheet } from "xlsx";
import { captureSnapshot } from "../db/snapshots";
import { db } from "../db/schema";
import { SCHOOL_ID, stampSchoolId } from "./schoolScope";
import type {
  School,
  GradingScaleRow,
  ClassConfig,
  FLNPhase,
  FLNPhaseRecord,
  MTRRecord,
  MTRSkillStatus,
  Student,
  SubjectSlot,
  TermKey,
} from "../types";
import {
  getFlnSkills,
  sanitizeLegacyFlnScores,
  type FLNSubject,
} from "../domain/flnRubrics";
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

const EXTRA_TERM_SHEETS: Array<{
  prefix: string;
  termKey: Exclude<TermKey, "term1">;
}> = [
  { prefix: "২য় ", termKey: "term2" },
  { prefix: "৩য় ", termKey: "term3" },
];

const MTR_PHASE_SHEETS: Array<{
  prefix: string;
  phase: NonNullable<MTRRecord["phase"]>;
}> = [
  { prefix: "MTR ", phase: "baseline" },
  { prefix: "MTR ২য় ", phase: "midline" },
  { prefix: "MTR ৩য় ", phase: "endline" },
];

const FLN_PHASE_PREFIXES: Array<{ prefix: string; phase: FLNPhase }> = [
  { prefix: "", phase: "baseline" },
  { prefix: "মিড ", phase: "midline" },
  { prefix: "এন্ড ", phase: "endline" },
];

const FLN_SUBJECT_PREFIXES: Array<{ label: string; subject: FLNSubject }> = [
  { label: "বাংলা রুব্রিক ", subject: "bangla" },
  { label: "ইংরেজি রুব্রিক ", subject: "english" },
  { label: "গণিত রুব্রিক ", subject: "math" },
];

function parseMtrSkill(raw: unknown): MTRSkillStatus {
  const v = str(raw).toLowerCase();
  if (!v) return "unassessed";
  if (
    v === "হ্যাঁ" ||
    v === "yes" ||
    v === "y" ||
    v === "true" ||
    v === "1" ||
    v === "✓"
  ) {
    return "yes";
  }
  if (
    v === "না" ||
    v === "no" ||
    v === "n" ||
    v === "false" ||
    v === "0" ||
    v === "✗"
  ) {
    return "no";
  }
  return "unassessed";
}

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

  // --- Optional 2nd & 3rd Term sheets (e.g. "২য় প্রথম", "৩য় প্রথম") ---
  const studentByClassRoll = new Map<string, Student>();
  for (const st of students) {
    studentByClassRoll.set(`${st.classId}_${st.roll}`, st);
  }
  const classSubjectsById = new Map<number, SubjectSlot[]>();
  for (const cc of classes) {
    classSubjectsById.set(cc.id, cc.subjects);
  }

  for (const { prefix, termKey } of EXTRA_TERM_SHEETS) {
    for (const [sheetName, classId] of CLASS_SHEETS) {
      const tws = wb.Sheets[`${prefix}${sheetName}`];
      if (!tws) continue;
      const baseSubjects = classSubjectsById.get(classId) ?? [];
      if (baseSubjects.length === 0) continue;

      const { rowIndices } = getSheetBounds(XLSX, tws);
      // Resolve subject name per column (prefer explicit header, fall back to Term 1 subject order)
      const colSubjects: Array<{ col: number; name: string }> = [];
      for (let i = 0; i < baseSubjects.length; i++) {
        const col = 6 + i;
        const headerVal = normalizeAndValidateText(cellVal(tws, 4, col));
        const matched =
          baseSubjects.find((s) => s.name === headerVal)?.name ??
          baseSubjects[i]?.name;
        if (matched) colSubjects.push({ col, name: matched });
      }

      for (const r of rowIndices) {
        const rollRaw = num(cellVal(tws, r, 1));
        if (rollRaw == null || !Number.isInteger(rollRaw) || rollRaw <= 0)
          continue;
        let target = studentByClassRoll.get(`${classId}_${rollRaw}`);
        if (!target) {
          const midYearName = normalizeAndValidateText(cellVal(tws, r, 3));
          if (!midYearName) continue;
          const blankMarks: Record<string, number | null> = {};
          for (const bs of baseSubjects) blankMarks[bs.name] = null;
          target = {
            id: `${classId}_${rollRaw}`,
            classId,
            roll: rollRaw,
            name: midYearName,
            marks: blankMarks,
          };
          students.push(target);
          studentByClassRoll.set(`${classId}_${rollRaw}`, target);
        }

        const termMarksMap: Record<string, number | null> = {};
        let hasAnyMark = false;
        for (const { col, name: subjName } of colSubjects) {
          const val = num(cellVal(tws, r, col));
          if (val !== null && val >= 0) {
            termMarksMap[subjName] = val;
            hasAnyMark = true;
          } else {
            termMarksMap[subjName] = null;
          }
        }

        // Fill missing guardian / village if Term 1 sheet left them blank
        if (!target.guardian) {
          const g = normalizeAndValidateText(cellVal(tws, r, 4));
          if (g) target.guardian = g;
        }
        if (!target.village) {
          const v = normalizeAndValidateText(cellVal(tws, r, 5));
          if (v) target.village = v;
        }

        if (hasAnyMark) {
          target.termMarks = {
            ...(target.termMarks ?? {}),
            term1: target.termMarks?.term1 ?? { ...target.marks },
            [termKey]: termMarksMap,
          };
        }
      }
    }
  }

  // --- Optional MTR competency sheets ("MTR প্রথম", "MTR ২য় প্রথম", "MTR ৩য় প্রথম") ---
  const mtrRecords: MTRRecord[] = [];
  const seenMtrIds = new Set<string>();
  for (const { prefix, phase } of MTR_PHASE_SHEETS) {
    for (const [sheetName, classId] of CLASS_SHEETS) {
      const mws = wb.Sheets[`${prefix}${sheetName}`];
      if (!mws) continue;
      // MTR data rows start at r = 3 (row 2 is header)
      const rowSet = new Set<number>();
      for (const addr of Object.keys(mws)) {
        if (addr.startsWith("!")) continue;
        try {
          const coord = XLSX.utils.decode_cell(addr);
          if (coord.r >= 3 && coord.r <= 200) rowSet.add(coord.r);
        } catch {
          // ignore malformed cell keys
        }
      }
      const sortedRows = Array.from(rowSet).sort((a, b) => a - b);
      for (const r of sortedRows) {
        const rollRaw = num(cellVal(mws, r, 1));
        if (rollRaw == null || !Number.isInteger(rollRaw) || rollRaw <= 0)
          continue;
        const student = studentByClassRoll.get(`${classId}_${rollRaw}`);
        if (!student) continue;

        const banglaReading = parseMtrSkill(cellVal(mws, r, 3));
        const mathFourRules = parseMtrSkill(cellVal(mws, r, 4));
        const englishReading = parseMtrSkill(cellVal(mws, r, 5));
        if (
          banglaReading === "unassessed" &&
          mathFourRules === "unassessed" &&
          englishReading === "unassessed"
        ) {
          continue;
        }
        const mtrId = `${classId}_${rollRaw}_${phase}`;
        if (seenMtrIds.has(mtrId)) continue;
        seenMtrIds.add(mtrId);
        mtrRecords.push({
          id: mtrId,
          studentId: student.id,
          classId,
          roll: rollRaw,
          phase,
          banglaReading,
          mathFourRules,
          englishReading,
        });
      }
    }
  }

  // --- Optional FLN rubric sheets (45 sheets: baseline/midline/endline x bangla/english/math x 5 classes) ---
  const flnPhases: FLNPhaseRecord[] = [];
  const seenFlnKeys = new Set<string>();
  for (const { prefix: phasePrefix, phase } of FLN_PHASE_PREFIXES) {
    for (const { label: subjLabel, subject } of FLN_SUBJECT_PREFIXES) {
      const skills = getFlnSkills(subject);
      for (const [sheetName, classId] of CLASS_SHEETS) {
        const fws = wb.Sheets[`${phasePrefix}${subjLabel}${sheetName}`];
        if (!fws) continue;
        // FLN rubric data rows start at r = 5 (r = 2 is header)
        const rowSet = new Set<number>();
        for (const addr of Object.keys(fws)) {
          if (addr.startsWith("!")) continue;
          try {
            const coord = XLSX.utils.decode_cell(addr);
            if (coord.r >= 5 && coord.r <= 250) rowSet.add(coord.r);
          } catch {
            // ignore malformed cell keys
          }
        }
        const sortedRows = Array.from(rowSet).sort((a, b) => a - b);
        for (const r of sortedRows) {
          const rollRaw = num(cellVal(fws, r, 1));
          if (rollRaw == null || !Number.isInteger(rollRaw) || rollRaw <= 0)
            continue;
          const student = studentByClassRoll.get(`${classId}_${rollRaw}`);
          if (!student) continue;

          const rawScores: Record<string, number | null> = {};
          let hasAnyScore = false;
          // Columns c = 3..9 map 1-to-1 to the first 7 domain FLN skills
          const maxCols = Math.min(7, skills.length);
          for (let i = 0; i < maxCols; i++) {
            const skill = skills[i];
            if (!skill) continue;
            const val = num(cellVal(fws, r, 3 + i));
            if (val !== null && Number.isFinite(val) && val >= 0) {
              rawScores[skill.key] = val;
              hasAnyScore = true;
            } else {
              rawScores[skill.key] = null;
            }
          }
          if (!hasAnyScore) continue;

          const sanitizedScores = sanitizeLegacyFlnScores(subject, rawScores);
          const flnId = `${classId}_${rollRaw}_${phase}_${subject}`;
          if (seenFlnKeys.has(flnId)) continue;
          seenFlnKeys.add(flnId);

          flnPhases.push({
            id: flnId,
            studentId: student.id,
            classId,
            roll: rollRaw,
            phase,
            subject,
            scores: sanitizedScores,
          });
        }
      }
    }
  }

  return validateImportResult({
    school,
    gradingScale,
    classes,
    students,
    ...(mtrRecords.length > 0 ? { mtrRecords } : {}),
    ...(flnPhases.length > 0 ? { flnPhases } : {}),
    issues,
  });
}

export const MAX_IMPORT_SIZE_BYTES = 20 * 1024 * 1024; // 20MB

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
    throw new Error("ফাইলটি অনেক বড় (২০ MB-এর বেশি)");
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
    mtrRecords?: number | undefined;
    flnPhases?: number | undefined;
  };
  diff: ImportDiff;
}

function mergeMarkMaps(
  existing: Record<string, number | null> | undefined,
  incoming: Record<string, number | null> | undefined,
): Record<string, number | null> {
  const out: Record<string, number | null> = { ...(existing ?? {}) };
  if (incoming) {
    for (const [subj, val] of Object.entries(incoming)) {
      if (val !== null && val !== undefined) {
        out[subj] = val;
      } else if (!(subj in out)) {
        out[subj] = null;
      }
    }
  }
  return out;
}

/**
 * Non-destructively merge validated import contents (school, gradingScale, classes,
 * students, Term 1/2/3 marks, MTR competency records, and FLN rubric phases) into
 * IndexedDB with zero unique-index conflicts and zero loss of app-only fields.
 */
export async function applyImport(
  result: ValidatedImport,
  options?: { dryRun?: boolean; schoolId?: string },
): Promise<ApplyImportResult> {
  if (!isValidatedImport(result)) {
    throw new Error("ইমপোর্ট প্রত্যাখ্যান করা হয়েছে: ইমপোর্ট ডেটা স্কিমা যাচাইকৃত নয়");
  }
  const validated = validateImportResult(result);
  const { school, gradingScale, classes, students, mtrRecords, flnPhases } =
    validated;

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
    ...(mtrRecords && mtrRecords.length > 0
      ? { mtrRecords: mtrRecords.length }
      : {}),
    ...(flnPhases && flnPhases.length > 0
      ? { flnPhases: flnPhases.length }
      : {}),
  };

  if (options?.dryRun) {
    return {
      dryRun: true,
      committed: false,
      counts,
      diff,
    };
  }

  // Always capture a rollback snapshot before merging
  await captureSnapshot("ইমপোর্টের পূর্বে স্বয়ংক্রিয় ব্যাকআপ");

  const effectiveSchoolId = options?.schoolId || school.id || SCHOOL_ID;
  const stampWithTenant = <T extends { schoolId?: string | undefined }>(
    rows: T[],
  ): T[] =>
    stampSchoolId(rows.map((r) => ({ ...r, schoolId: effectiveSchoolId })));

  // Existing students, MTR records, FLN phases, and attendance are NEVER wiped;
  // incoming workbook rows merge non-destructively by natural keys so unique
  // compound indexes (&[schoolId+classId+roll], &[schoolId+studentId+phase],
  // &[schoolId+studentId+phase+subject]) never throw ConstraintError.
  const txTables = [
    db.school,
    db.gradingScale,
    db.classes,
    db.students,
    ...(mtrRecords && mtrRecords.length > 0 ? [db.mtrRecords] : []),
    ...(flnPhases && flnPhases.length > 0 ? [db.flnPhases] : []),
  ];

  await db.transaction("rw", txTables, async () => {
    const nowIso = new Date().toISOString();
    const existingSchool = await db.school.get(effectiveSchoolId);
    const mergedSchool: School = {
      ...(existingSchool ?? {}),
      ...school,
      id: effectiveSchoolId,
      logoUrl: school.logoUrl ?? existingSchool?.logoUrl,
      headTeacherSignatureUrl:
        school.headTeacherSignatureUrl ??
        existingSchool?.headTeacherSignatureUrl,
      schoolSealUrl: school.schoolSealUrl ?? existingSchool?.schoolSealUrl,
      version: existingSchool?.version ?? school.version,
      updatedAt: nowIso,
    };

    // Preserve stable UUIDv7 PKs, OCC versions, phone/profile metadata, and
    // non-overridden marks/termMarks for existing students matched by (schoolId, classId, roll).
    const existingStudents = (await db.students.toArray()).filter(
      (s) => !s.schoolId || s.schoolId === effectiveSchoolId,
    );
    const existingByNaturalKey = new Map<string, Student>(
      existingStudents.map((s) => [
        `${effectiveSchoolId}_${s.classId}_${s.roll}`,
        s,
      ]),
    );
    const reconciledIdByClassRoll = new Map<string, string>();
    const reconciledStudents = stampWithTenant(
      students.map((s) => {
        const nk = `${effectiveSchoolId}_${s.classId}_${s.roll}`;
        const existing = existingByNaturalKey.get(nk);
        const reconciledId = existing?.id ?? s.id;
        reconciledIdByClassRoll.set(`${s.classId}_${s.roll}`, reconciledId);
        if (!existing) {
          return { ...s, id: reconciledId, updatedAt: nowIso };
        }
        const mergedMarks = mergeMarkMaps(existing.marks, s.marks);
        const mergedTermMarks: Student["termMarks"] =
          s.termMarks || existing.termMarks
            ? {
                ...(existing.termMarks ?? {}),
                ...(s.termMarks ?? {}),
                term1: mergeMarkMaps(
                  existing.termMarks?.term1 ?? existing.marks,
                  s.termMarks?.term1 ?? s.marks,
                ),
                ...(s.termMarks?.term2 !== undefined ||
                existing.termMarks?.term2 !== undefined
                  ? {
                      term2: mergeMarkMaps(
                        existing.termMarks?.term2,
                        s.termMarks?.term2,
                      ),
                    }
                  : {}),
                ...(s.termMarks?.term3 !== undefined ||
                existing.termMarks?.term3 !== undefined
                  ? {
                      term3: mergeMarkMaps(
                        existing.termMarks?.term3,
                        s.termMarks?.term3,
                      ),
                    }
                  : {}),
                ...(existing.termMarks?.split !== undefined
                  ? { split: existing.termMarks.split }
                  : {}),
              }
            : undefined;
        return {
          ...existing,
          ...s,
          id: reconciledId,
          marks: mergedMarks,
          guardian: s.guardian || existing.guardian,
          village: s.village || existing.village,
          attendance: s.attendance ?? existing.attendance,
          guardianPhone: s.guardianPhone ?? existing.guardianPhone,
          phone: s.phone ?? existing.phone,
          email: s.email ?? existing.email,
          dob: s.dob ?? existing.dob,
          gender: s.gender ?? existing.gender,
          bloodGroup: s.bloodGroup ?? existing.bloodGroup,
          religion: s.religion ?? existing.religion,
          section: s.section ?? existing.section,
          group: s.group ?? existing.group,
          specialNeeds: s.specialNeeds ?? existing.specialNeeds,
          photoUrl: s.photoUrl ?? existing.photoUrl,
          address: s.address ?? existing.address,
          admissionDate: s.admissionDate ?? existing.admissionDate,
          previousSchool: s.previousSchool ?? existing.previousSchool,
          version: existing.version ?? s.version,
          updatedAt: nowIso,
          ...(mergedTermMarks ? { termMarks: mergedTermMarks } : {}),
        };
      }),
    );

    // Scoped upsert — never clears other tenants or unmentioned students
    await db.school.put(mergedSchool);
    if (gradingScale.length > 0) {
      const staleGradeKeys = (await db.gradingScale.toArray())
        .filter((g) => !g.schoolId || g.schoolId === effectiveSchoolId)
        .map((g) => g.minPercent);
      if (staleGradeKeys.length > 0) {
        await db.gradingScale.bulkDelete(staleGradeKeys);
      }
      await db.gradingScale.bulkPut(stampWithTenant(gradingScale));
    }
    await db.classes.bulkPut(stampWithTenant(classes));
    await db.students.bulkPut(reconciledStudents);

    if (mtrRecords && mtrRecords.length > 0) {
      const existingMtrs = (await db.mtrRecords.toArray()).filter(
        (m) => !m.schoolId || m.schoolId === effectiveSchoolId,
      );
      const existingMtrById = new Map(existingMtrs.map((m) => [m.id, m]));
      const existingMtrByNatural = new Map(
        existingMtrs.map((m) => [
          `${effectiveSchoolId}_${m.studentId}_${m.phase ?? "baseline"}`,
          m,
        ]),
      );
      const mergedMtrById = new Map<string, MTRRecord>();
      for (const m of mtrRecords) {
        const reconciledStudentId =
          reconciledIdByClassRoll.get(`${m.classId}_${m.roll}`) ?? m.studentId;
        const phase = m.phase ?? "baseline";
        const naturalKey = `${effectiveSchoolId}_${reconciledStudentId}_${phase}`;
        const prev =
          existingMtrByNatural.get(naturalKey) ?? existingMtrById.get(m.id);
        const canonicalId = prev?.id ?? m.id;
        const pickSkill = (
          incomingSkill: MTRSkillStatus,
          prevSkill: MTRSkillStatus | undefined,
        ): MTRSkillStatus =>
          incomingSkill !== "unassessed"
            ? incomingSkill
            : (prevSkill ?? "unassessed");
        mergedMtrById.set(canonicalId, {
          ...(prev ?? {}),
          ...m,
          id: canonicalId,
          schoolId: effectiveSchoolId,
          studentId: reconciledStudentId,
          phase,
          banglaReading: pickSkill(m.banglaReading, prev?.banglaReading),
          mathFourRules: pickSkill(m.mathFourRules, prev?.mathFourRules),
          englishReading: pickSkill(m.englishReading, prev?.englishReading),
          version: prev?.version ?? m.version,
          updatedAt: nowIso,
        });
      }
      await db.mtrRecords.bulkPut(stampWithTenant([...mergedMtrById.values()]));
    }

    if (flnPhases && flnPhases.length > 0) {
      const existingFlns = (await db.flnPhases.toArray()).filter(
        (f) => !f.schoolId || f.schoolId === effectiveSchoolId,
      );
      const existingFlnById = new Map(existingFlns.map((f) => [f.id, f]));
      const existingFlnByNatural = new Map(
        existingFlns.map((f) => [
          `${effectiveSchoolId}_${f.studentId}_${f.phase}_${f.subject}`,
          f,
        ]),
      );
      const mergedFlnById = new Map<string, FLNPhaseRecord>();
      for (const f of flnPhases) {
        const reconciledStudentId =
          reconciledIdByClassRoll.get(`${f.classId}_${f.roll}`) ?? f.studentId;
        const naturalKey = `${effectiveSchoolId}_${reconciledStudentId}_${f.phase}_${f.subject}`;
        const prev =
          existingFlnByNatural.get(naturalKey) ?? existingFlnById.get(f.id);
        const canonicalId = prev?.id ?? f.id;
        const mergedScores = sanitizeLegacyFlnScores(
          f.subject,
          mergeMarkMaps(prev?.scores, f.scores),
        );
        mergedFlnById.set(canonicalId, {
          ...(prev ?? {}),
          ...f,
          id: canonicalId,
          schoolId: effectiveSchoolId,
          studentId: reconciledStudentId,
          scores: mergedScores,
          version: prev?.version ?? f.version,
          updatedAt: nowIso,
        });
      }
      await db.flnPhases.bulkPut(stampWithTenant([...mergedFlnById.values()]));
    }
  });

  return {
    dryRun: false,
    committed: true,
    counts,
    diff,
  };
}

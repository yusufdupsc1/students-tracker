import { db } from "../db/schema";
import {
  validateImportResult,
  type ImportResult,
  type ValidatedImport,
} from "./importSchema";
import type { School, GradingScaleRow, ClassConfig, Student } from "../types";
import { CLASS_NAMES } from "./classes";
import { parseLocalizedNumber } from "./numerals";
import { normalizeAndValidateText } from "./sanitization";

export type { ImportResult, ValidatedImport };

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

// Simple CSV parser that handles quoted fields with commas and newlines.
// Keeps `headers` strictly 1:1 aligned with column indices (never splices headers).
function parseCsvText(text: string): { headers: string[]; rows: string[][] } {
  const rows: string[][] = [];
  let curRow: string[] = [];
  let cur = "";
  let inQuotes = false;

  const pushField = () => {
    curRow.push(cur);
    cur = "";
  };
  const pushRow = () => {
    if (curRow.length === 1 && curRow[0] === "" && cur === "") {
      curRow = [];
      cur = "";
      return;
    }
    pushField();
    if (curRow.some((f) => f.trim() !== "")) {
      rows.push(curRow.map((f) => f.trim()));
    }
    curRow = [];
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '"') {
      if (inQuotes && next === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      pushField();
    } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && next === "\n") i++;
      pushRow();
    } else {
      cur += ch;
    }
  }
  if (inQuotes) {
    pushRow();
  } else if (cur !== "" || curRow.length > 0) {
    pushRow();
  }

  if (rows.length === 0) return { headers: [], rows: [] };
  // Never splice/filter `headers` — keep original indices intact and skip forbidden columns by index
  const firstRow = rows[0] ?? [];
  const headers = firstRow.map((h) => h.trim());
  const dataRows = rows.slice(1).filter((r) => r.some((c) => c.trim() !== ""));
  return { headers, rows: dataRows };
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/\s+/g, "").replace(/_/g, "");
}

function findHeader(
  headers: string[],
  candidates: string[],
  forbiddenIdx: Set<number>,
): number {
  const norm = headers.map((h, i) =>
    forbiddenIdx.has(i) ? "" : normalizeHeader(h),
  );
  for (const c of candidates) {
    const idx = norm.indexOf(normalizeHeader(c));
    if (idx !== -1) return idx;
  }
  return -1;
}

export const MAX_IMPORT_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

interface PendingCsvStudent {
  csvRowNumber: number;
  classId: number;
  explicitRoll: number | null;
  name: string;
  guardian?: string | undefined;
  village?: string | undefined;
  attendance?: number | undefined;
  marks: Record<string, number | null>;
}

export async function importCsvFile(file: File): Promise<ValidatedImport> {
  if (file.size > MAX_IMPORT_SIZE_BYTES) {
    throw new Error("ফাইলটি অনেক বড় (১০ MB-এর বেশি)");
  }
  const text = await file.text();
  const { headers, rows } = parseCsvText(text);
  const issues: string[] = [];

  if (headers.length === 0) {
    throw new Error("CSV ফাইল খালি বা হেডার পাওয়া যায়নি");
  }

  const forbiddenIdx = new Set<number>();
  headers.forEach((h, i) => {
    const clean = h.trim().toLowerCase();
    if (FORBIDDEN_KEYS.has(clean) || FORBIDDEN_KEYS.has(normalizeHeader(h))) {
      forbiddenIdx.add(i);
    }
  });

  // Detect known columns (English + Bengali variants), skipping forbidden indices
  const idxClass = findHeader(
    headers,
    ["class", "classid", "class_id", "শ্রেণি", "শ্রেণী", "ক্লাস"],
    forbiddenIdx,
  );
  const idxRoll = findHeader(headers, ["roll", "রোল"], forbiddenIdx);
  const idxName = findHeader(
    headers,
    ["name", "নাম", "student", "ছাত্র"],
    forbiddenIdx,
  );
  const idxGuardian = findHeader(
    headers,
    ["guardian", "parent", "অভিভাবক", "পিতা"],
    forbiddenIdx,
  );
  const idxVillage = findHeader(headers, ["village", "গ্রাম"], forbiddenIdx);
  const idxAttendance = findHeader(
    headers,
    ["attendance", "উপস্থিতি", "present"],
    forbiddenIdx,
  );

  if (idxName === -1) throw new Error("CSV এ Name/নাম কলাম পাওয়া যায়নি");
  if (idxRoll === -1)
    issues.push("CSV এ Roll কলাম নেই — স্বয়ংক্রিয় রোল দেওয়া হবে");

  const knownIdx = new Set(
    [idxClass, idxRoll, idxName, idxGuardian, idxVillage, idxAttendance].filter(
      (i) => i !== -1,
    ),
  );
  const subjectHeaders: { idx: number; name: string }[] = [];
  headers.forEach((h, i) => {
    if (forbiddenIdx.has(i) || knownIdx.has(i)) return;
    const trimmed = h.trim();
    if (!trimmed) return;
    const norm = normalizeHeader(trimmed);
    if (["sl", "no", "id", "serial"].includes(norm)) return;
    const cleanSubject = normalizeAndValidateText(trimmed);
    if (!cleanSubject) return;
    subjectHeaders.push({ idx: i, name: cleanSubject });
  });

  // Fetch existing school/classes/gradingScale/students so auto-roll checks existing DB
  const [existingSchool, existingClasses, existingScale, existingStudents] =
    await Promise.all([
      db.school.get("school"),
      db.classes.toArray(),
      db.gradingScale.toArray(),
      db.students.toArray(),
    ]);

  const dbRollsByClass = new Map<number, Set<number>>();
  for (const st of existingStudents) {
    let set = dbRollsByClass.get(st.classId);
    if (!set) {
      set = new Set<number>();
      dbRollsByClass.set(st.classId, set);
    }
    set.add(st.roll);
  }

  const school: School = existingSchool ?? {
    id: "school",
    name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
    village: "বেজখণ্ড",
    postOffice: "মাত্রাই",
    upazila: "কালাই",
    district: "জয়পুরহাট",
  };

  const gradingScale: GradingScaleRow[] = existingScale.length
    ? existingScale
    : [
        {
          schoolId: "school",
          minPercent: 0,
          gpa: 0,
          grade: "F",
          remark: "উন্নতির জন্য বিশেষ যত্ন প্রয়োজন",
        },
        {
          schoolId: "school",
          minPercent: 33,
          gpa: 1,
          grade: "D",
          remark: "আরও অনুশীলন প্রয়োজন",
        },
        {
          schoolId: "school",
          minPercent: 40,
          gpa: 2,
          grade: "C",
          remark: "সন্তোষজনক",
        },
        {
          schoolId: "school",
          minPercent: 50,
          gpa: 3,
          grade: "B",
          remark: "ভালো",
        },
        {
          schoolId: "school",
          minPercent: 60,
          gpa: 3.5,
          grade: "A-",
          remark: "খুব ভালো",
        },
        {
          schoolId: "school",
          minPercent: 70,
          gpa: 4,
          grade: "A",
          remark: "চমৎকার",
        },
        {
          schoolId: "school",
          minPercent: 80,
          gpa: 5,
          grade: "A+",
          remark: "অসাধারণ",
        },
      ];

  let resolvedClasses: ClassConfig[];
  if (existingClasses.length > 0) {
    resolvedClasses = existingClasses;
  } else {
    const mod = await import("../db/seed");
    resolvedClasses = mod.DEFAULT_CLASSES;
  }

  const classMap = new Map(resolvedClasses.map((c) => [c.id, c]));
  const classNameMap = new Map(
    resolvedClasses.map((c) => [c.name.trim().toLowerCase(), c.id]),
  );
  resolvedClasses.forEach((c) => classNameMap.set(String(c.id), c.id));

  // Pass 1: Parse rows and collect explicit rolls per class before auto-assigning missing rolls
  const pending: PendingCsvStudent[] = [];
  const usedRollsByClass = new Map<number, Set<number>>();

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    const get = (idx: number) =>
      idx >= 0 && idx < row.length && !forbiddenIdx.has(idx)
        ? (row[idx] ?? "").trim()
        : "";

    const name = normalizeAndValidateText(get(idxName));
    if (!name) {
      issues.push(`সারি ${r + 2}: নাম নেই — বাদ দেওয়া হয়েছে`);
      continue;
    }

    let classId = 1;
    if (idxClass !== -1) {
      const rawClass = get(idxClass);
      if (rawClass) {
        const classNum = parseLocalizedNumber(rawClass);
        if (
          classNum !== null &&
          Number.isInteger(classNum) &&
          classMap.has(classNum)
        ) {
          classId = classNum;
        } else {
          const byName = classNameMap.get(rawClass.toLowerCase());
          if (byName) classId = byName;
          else {
            const found = Object.entries(CLASS_NAMES).find(
              ([, v]) => v.toLowerCase() === rawClass.toLowerCase(),
            );
            if (found) classId = Number(found[0]);
            else
              issues.push(
                `সারি ${r + 2}: ক্লাস "${rawClass}" চেনা যায়নি — প্রথম ধরা হয়েছে`,
              );
          }
        }
      }
    }

    let classUsedRolls = usedRollsByClass.get(classId);
    if (!classUsedRolls) {
      classUsedRolls = new Set<number>();
      usedRollsByClass.set(classId, classUsedRolls);
    }

    const rollRaw = idxRoll !== -1 ? get(idxRoll) : "";
    const rollParsed = rollRaw ? parseLocalizedNumber(rollRaw) : null;
    let explicitRoll: number | null = null;
    if (rollParsed !== null && Number.isInteger(rollParsed) && rollParsed > 0) {
      if (classUsedRolls.has(rollParsed)) {
        issues.push(
          `সারি ${r + 2}: ক্লাস ${CLASS_NAMES[classId] ?? classId} এ রোল ${rollParsed} ডুপ্লিকেট — বাদ`,
        );
        continue;
      }
      explicitRoll = rollParsed;
      classUsedRolls.add(rollParsed);
    }

    const guardian =
      idxGuardian !== -1
        ? normalizeAndValidateText(get(idxGuardian)) || undefined
        : undefined;
    const village =
      idxVillage !== -1
        ? normalizeAndValidateText(get(idxVillage)) || undefined
        : undefined;
    const attendanceRaw = idxAttendance !== -1 ? get(idxAttendance) : "";
    let attendance: number | undefined = undefined;
    if (attendanceRaw) {
      const n = parseLocalizedNumber(attendanceRaw);
      if (n !== null && n >= 0 && n <= 100) attendance = n;
    }

    const marks: Record<string, number | null> = {};
    const classConf = classMap.get(classId);
    const activeSubjects = classConf
      ? classConf.subjects.filter((s) => s.fullMarks > 0).map((s) => s.name)
      : [];

    subjectHeaders.forEach(({ idx, name: subjName }) => {
      const raw = get(idx);
      if (raw === "") {
        marks[subjName] = null;
      } else {
        const n = parseLocalizedNumber(raw);
        if (n === null) {
          marks[subjName] = null;
          issues.push(
            `সারি ${r + 2}: ${subjName} নম্বর "${raw}" সঠিক নয় — খালি ধরা হয়েছে`,
          );
        } else if (n < 0) {
          marks[subjName] = null;
          issues.push(
            `সারি ${r + 2}: ${subjName} ঋণাত্মক নম্বর "${raw}" গ্রহণযোগ্য নয় — খালি ধরা হয়েছে`,
          );
        } else {
          const subjDef = classConf?.subjects.find((s) => s.name === subjName);
          if (subjDef && n > subjDef.fullMarks) {
            issues.push(
              `সারি ${r + 2}: ${subjName} ${n} > পূর্ণমান ${subjDef.fullMarks} — তবুও সংরক্ষিত`,
            );
          }
          marks[subjName] = n;
        }
      }
    });

    activeSubjects.forEach((subj) => {
      if (!(subj in marks)) marks[subj] = null;
    });

    pending.push({
      csvRowNumber: r + 2,
      classId,
      explicitRoll,
      name,
      guardian,
      village,
      attendance,
      marks,
    });
  }

  // Pass 2: Assign missing rolls checking BOTH existing DB rolls and CSV rolls in that class
  const students: Student[] = [];
  for (const row of pending) {
    let roll = row.explicitRoll;
    if (roll === null) {
      const csvRolls = usedRollsByClass.get(row.classId) ?? new Set<number>();
      const dbRolls = dbRollsByClass.get(row.classId) ?? new Set<number>();
      let candidate = 1;
      while (csvRolls.has(candidate) || dbRolls.has(candidate)) {
        candidate += 1;
      }
      roll = candidate;
      csvRolls.add(roll);
      usedRollsByClass.set(row.classId, csvRolls);
      issues.push(
        `সারি ${row.csvRowNumber} (${row.name}): রোল স্বয়ংক্রিয় ${roll} দেওয়া হয়েছে`,
      );
    }

    students.push({
      id: `${row.classId}_${roll}`,
      classId: row.classId,
      roll,
      name: row.name,
      guardian: row.guardian,
      village: row.village,
      attendance: row.attendance,
      marks: row.marks,
    });
  }

  if (students.length === 0) {
    throw new Error(
      "CSV থেকে কোনো শিক্ষার্থী পাওয়া যায়নি। হেডার ও ডেটা যাচাই করুন।",
    );
  }

  return validateImportResult({
    school,
    gradingScale,
    classes: resolvedClasses,
    students,
    issues,
  });
}

// CSV Export helper — consistent with import
export async function exportCsv(): Promise<string> {
  const [students, classes] = await Promise.all([
    db.students.toArray(),
    db.classes.toArray(),
  ]);
  if (students.length === 0)
    throw new Error("এক্সপোর্ট করার মতো কোনো শিক্ষার্থী নেই");

  const subjectSet = new Set<string>();
  classes.forEach((c) =>
    c.subjects
      .filter((s) => s.fullMarks > 0)
      .forEach((s) => subjectSet.add(s.name)),
  );
  const subjects = Array.from(subjectSet);

  const headers = [
    "Class",
    "Roll",
    "Name",
    "Guardian",
    "Village",
    "Attendance",
    ...subjects,
  ];
  const rows: string[] = [];
  rows.push(headers.map(escapeCsvField).join(","));

  const sorted = [...students].sort(
    (a, b) => a.classId - b.classId || a.roll - b.roll,
  );
  for (const s of sorted) {
    const fields: string[] = [];
    fields.push(escapeCsvField(String(s.classId)));
    fields.push(escapeCsvField(String(s.roll)));
    fields.push(escapeCsvField(s.name));
    fields.push(escapeCsvField(s.guardian ?? ""));
    fields.push(escapeCsvField(s.village ?? ""));
    fields.push(
      escapeCsvField(s.attendance != null ? String(s.attendance) : ""),
    );

    for (const subj of subjects) {
      const m = s.marks?.[subj];
      fields.push(escapeCsvField(m == null ? "" : String(m)));
    }
    rows.push(fields.join(","));
  }

  return rows.join("\n");
}

export function escapeCsvField(field: string): string {
  if (field == null) return "";
  const DANGEROUS_PREFIX = /^[=+\-@\t\r%|]/;
  let safe = String(field);
  if (DANGEROUS_PREFIX.test(safe)) {
    safe = "\t" + safe;
  }
  const needsQuote =
    safe.includes(",") ||
    safe.includes('"') ||
    safe.includes("\n") ||
    safe.includes("\r");
  if (!needsQuote) return safe;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadCsv(csvText: string, filename?: string) {
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download =
    filename ??
    `bejkhonda-students-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

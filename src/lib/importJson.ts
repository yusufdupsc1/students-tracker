import { db } from "../db/schema";
import {
  validateImportResult,
  type ImportResult,
  type ValidatedImport,
} from "./importSchema";
import type { School, GradingScaleRow, ClassConfig, Student } from "../types";
import {
  DEFAULT_CLASSES,
  DEFAULT_GRADING_SCALE,
  DEFAULT_SCHOOL,
} from "../db/seed";
import { parseLocalizedNumber } from "./numerals";
import {
  normalizeAndValidateText,
  containsPrototypePollution,
} from "./sanitization";

export type { ImportResult, ValidatedImport };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

type JsonShape =
  | { kind: "student-array"; items: unknown[] }
  | { kind: "payload-object"; payload: Record<string, unknown> }
  | { kind: "invalid" };

function classifyJsonShape(parsed: unknown): JsonShape {
  if (Array.isArray(parsed)) {
    return { kind: "student-array", items: parsed };
  }
  if (isPlainObject(parsed) && Array.isArray(parsed.students)) {
    return { kind: "payload-object", payload: parsed };
  }
  return { kind: "invalid" };
}

function normalizeStudentMarks(
  rawMarks: unknown,
  studentLabel: string,
  issues: string[],
): Record<string, number | null> {
  if (!isPlainObject(rawMarks)) return {};
  const marks: Record<string, number | null> = {};
  for (const key of Object.getOwnPropertyNames(rawMarks)) {
    const cleanKey = normalizeAndValidateText(key);
    if (!cleanKey) continue;
    const rawVal = rawMarks[key];
    if (rawVal === null || rawVal === undefined || rawVal === "") {
      marks[cleanKey] = null;
      continue;
    }
    const n = parseLocalizedNumber(
      typeof rawVal === "number" || typeof rawVal === "string"
        ? rawVal
        : String(rawVal),
    );
    if (n === null) {
      marks[cleanKey] = null;
      issues.push(`${studentLabel}: ${cleanKey} নম্বর সঠিক নয় — খালি ধরা হয়েছে`);
    } else if (n < 0) {
      marks[cleanKey] = null;
      issues.push(
        `${studentLabel}: ${cleanKey} ঋণাত্মক নম্বর (${n}) গ্রহণযোগ্য নয় — খালি ধরা হয়েছে`,
      );
    } else {
      marks[cleanKey] = n;
    }
  }
  return marks;
}

function parseStudentsArray(
  rawList: unknown[],
  allowFallbackDefaults: boolean,
  issues: string[],
): Student[] {
  const validStudents: Student[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!isPlainObject(item)) {
      issues.push(`সারি ${i + 1}: সঠিক অবজেক্ট নয় — বাদ`);
      continue;
    }

    const name = normalizeAndValidateText(item.name);
    if (!name) {
      issues.push(`সারি ${i + 1}: নাম নেই — বাদ`);
      continue;
    }

    const parsedClass = parseLocalizedNumber(
      (item.classId ?? item.class) as string | number | null | undefined,
    );
    const parsedRoll = parseLocalizedNumber(
      item.roll as string | number | null | undefined,
    );

    let classId: number;
    let roll: number;

    if (allowFallbackDefaults) {
      if (
        parsedClass === null ||
        !Number.isInteger(parsedClass) ||
        parsedClass < 1 ||
        parsedClass > 5
      ) {
        issues.push(
          `সারি ${i + 1}: ক্লাস ${String(item.classId ?? "")} সঠিক নয় — 1 ধরা হয়েছে`,
        );
        classId = 1;
      } else {
        classId = parsedClass;
      }
      roll =
        parsedRoll !== null && Number.isInteger(parsedRoll) && parsedRoll > 0
          ? parsedRoll
          : i + 1;
    } else {
      if (
        parsedClass === null ||
        !Number.isInteger(parsedClass) ||
        parsedClass < 1 ||
        parsedRoll === null ||
        !Number.isInteger(parsedRoll) ||
        parsedRoll < 1
      ) {
        issues.push(`বাদ দেওয়া হয়েছে: নাম/ক্লাস/রোল নেই — ${name}`);
        continue;
      }
      classId = parsedClass;
      roll = parsedRoll;
    }

    const rawId =
      typeof item.id === "string" && item.id.trim() !== ""
        ? item.id.trim()
        : `${classId}_${roll}`;
    if (seen.has(rawId) || seen.has(`${classId}_${roll}`)) {
      issues.push(`ডুপ্লিকেট: ${name} (ক্লাস ${classId} রোল ${roll})`);
      continue;
    }
    seen.add(rawId);
    seen.add(`${classId}_${roll}`);

    const attParsed = parseLocalizedNumber(
      item.attendance as string | number | null | undefined,
    );
    const attendance =
      attParsed !== null && attParsed >= 0 && attParsed <= 100
        ? attParsed
        : undefined;

    const guardian = normalizeAndValidateText(item.guardian) || undefined;
    const village = normalizeAndValidateText(item.village) || undefined;

    validStudents.push({
      id: rawId,
      classId,
      roll,
      name,
      guardian,
      village,
      attendance,
      marks: normalizeStudentMarks(item.marks, name, issues),
    });
  }

  return validStudents;
}

export const MAX_IMPORT_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

export async function importJsonFile(file: File): Promise<ValidatedImport> {
  if (file.size > MAX_IMPORT_SIZE_BYTES) {
    throw new Error("ফাইলটি অনেক বড় (১০ MB-এর বেশি)");
  }
  const text = await file.text();
  const RAW_POLLUTED_REGEX = /"(?:__proto__|constructor|prototype)"\s*:/i;
  if (RAW_POLLUTED_REGEX.test(text)) {
    throw new Error(
      "JSON ফাইলে নিরাপদবিরোধী কী (__proto__, constructor, prototype) পাওয়া গেছে",
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("JSON ফাইল সঠিক নয় — পার্স করা যায়নি");
  }

  if (containsPrototypePollution(parsed)) {
    throw new Error(
      "JSON ফাইলে নিরাপদবিরোধী কী (__proto__, constructor) পাওয়া গেছে",
    );
  }

  const shape = classifyJsonShape(parsed);
  if (shape.kind === "invalid") {
    throw new Error(
      "JSON ফরম্যাট চেনা যায়নি। Export করা JSON বা সঠিক ImportResult JSON দিন।",
    );
  }

  const issues: string[] = [];

  // Fetch existing to preserve if file is partial
  const [existingSchool, existingClasses, existingScale] = await Promise.all([
    db.school.get("school"),
    db.classes.toArray(),
    db.gradingScale.toArray(),
  ]);

  if (shape.kind === "student-array") {
    const students = parseStudentsArray(shape.items, true, issues);
    if (students.length === 0) {
      throw new Error("JSON অ্যারে থেকে কোনো শিক্ষার্থী পাওয়া যায়নি");
    }
    return validateImportResult({
      school: existingSchool ?? DEFAULT_SCHOOL,
      gradingScale:
        existingScale.length > 0 ? existingScale : DEFAULT_GRADING_SCALE,
      classes: existingClasses.length > 0 ? existingClasses : DEFAULT_CLASSES,
      students,
      issues,
    });
  }

  // Non-recursive explicit payload object handling (covers ImportResult, Backup, and `{ students: [...] }`)
  const payload = shape.payload;

  if (payload.school !== undefined && !isPlainObject(payload.school)) {
    throw new Error("JSON ফাইলের school তথ্য সঠিক নয়");
  }
  if (payload.classes !== undefined && !Array.isArray(payload.classes)) {
    throw new Error("JSON ফাইলের classes তালিকা সঠিক নয়");
  }
  if (
    payload.gradingScale !== undefined &&
    !Array.isArray(payload.gradingScale)
  ) {
    throw new Error("JSON ফাইলের gradingScale তালিকা সঠিক নয়");
  }

  const rawSchool = payload.school as Partial<School> | undefined;
  const fallbackSchool = existingSchool ?? DEFAULT_SCHOOL;
  const school: School = rawSchool
    ? {
        ...fallbackSchool,
        ...rawSchool,
        id:
          typeof rawSchool.id === "string" && rawSchool.id.trim() !== ""
            ? rawSchool.id.trim()
            : fallbackSchool.id,
        name: normalizeAndValidateText(rawSchool.name) || fallbackSchool.name,
        village: normalizeAndValidateText(
          rawSchool.village ?? fallbackSchool.village,
        ),
        postOffice: normalizeAndValidateText(
          rawSchool.postOffice ?? fallbackSchool.postOffice,
        ),
        upazila: normalizeAndValidateText(
          rawSchool.upazila ?? fallbackSchool.upazila,
        ),
        district: normalizeAndValidateText(
          rawSchool.district ?? fallbackSchool.district,
        ),
      }
    : fallbackSchool;

  const classes: ClassConfig[] =
    Array.isArray(payload.classes) && payload.classes.length > 0
      ? (payload.classes as ClassConfig[])
      : existingClasses.length > 0
        ? existingClasses
        : DEFAULT_CLASSES;

  const gradingScale: GradingScaleRow[] =
    Array.isArray(payload.gradingScale) && payload.gradingScale.length > 0
      ? (payload.gradingScale as GradingScaleRow[])
      : existingScale.length > 0
        ? existingScale
        : DEFAULT_GRADING_SCALE;

  const students = parseStudentsArray(
    payload.students as unknown[],
    false,
    issues,
  );
  if (students.length === 0) {
    throw new Error("JSON এ কোনো শিক্ষার্থী পাওয়া যায়নি");
  }

  return validateImportResult({
    school,
    gradingScale,
    classes,
    students,
    issues,
  });
}

export function exportJsonFile(data: unknown, filename?: string) {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download =
    filename ?? `bejkhonda-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return json;
}

import { db } from "../db/schema";
import type { ImportResult } from "./importXlsx";
import type { Backup } from "./backup";
import type { School, GradingScaleRow, ClassConfig, Student } from "../types";
import {
  DEFAULT_CLASSES,
  DEFAULT_GRADING_SCALE,
  DEFAULT_SCHOOL,
} from "../db/seed";
import { sanitizeInputText, containsPrototypePollution } from "./sanitization";

type ImportLike = {
  school?: unknown;
  students?: unknown;
  classes?: unknown;
  gradingScale?: unknown;
};

function isImportResult(obj: unknown): obj is ImportResult {
  return (
    obj !== null &&
    typeof obj === "object" &&
    Array.isArray((obj as ImportLike).students) &&
    Array.isArray((obj as ImportLike).classes) &&
    (obj as ImportLike).school !== undefined
  );
}

function isBackup(obj: unknown): obj is Backup {
  return (
    obj !== null &&
    typeof obj === "object" &&
    Array.isArray((obj as ImportLike).students) &&
    Array.isArray((obj as ImportLike).classes) &&
    Array.isArray((obj as ImportLike).gradingScale)
  );
}

export const MAX_IMPORT_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

export async function importJsonFile(file: File): Promise<ImportResult> {
  if (file.size > MAX_IMPORT_SIZE_BYTES) {
    throw new Error("ফাইলটি অনেক বড় (১০ MB-এর বেশি)");
  }
  const text = await file.text();
  const RAW_POLLUTED_REGEX = /"(?:__proto__|constructor|prototype)"\s*:/i;
  if (RAW_POLLUTED_REGEX.test(text)) {
    throw new Error("JSON ফাইলে নিরাপদবিরোধী কী (__proto__, constructor, prototype) পাওয়া গেছে");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("JSON ফাইল সঠিক নয় — পার্স করা যায়নি");
  }

  if (containsPrototypePollution(parsed)) {
    throw new Error("JSON ফাইলে নিরাপদবিরোধী কী (__proto__, constructor) পাওয়া গেছে");
  }

  const issues: string[] = [];

  // Fetch existing to preserve if file is partial
  const [existingSchool, existingClasses, existingScale] = await Promise.all([
    db.school.get("school"),
    db.classes.toArray(),
    db.gradingScale.toArray(),
  ]);

  // Case 1: Full ImportResult or Backup style
  if (isImportResult(parsed) || isBackup(parsed)) {
    const school: School = parsed.school ?? existingSchool ?? DEFAULT_SCHOOL;
    const classes: ClassConfig[] =
      Array.isArray(parsed.classes) && parsed.classes.length > 0
        ? parsed.classes
        : existingClasses.length > 0
          ? existingClasses
          : DEFAULT_CLASSES;
    const gradingScale: GradingScaleRow[] =
      Array.isArray(parsed.gradingScale) && parsed.gradingScale.length > 0
        ? parsed.gradingScale
        : existingScale.length > 0
          ? existingScale
          : DEFAULT_GRADING_SCALE;
    const students: Student[] = Array.isArray(parsed.students)
      ? parsed.students
      : [];

    if (students.length === 0)
      throw new Error("JSON এ কোনো শিক্ষার্থী পাওয়া যায়নি");

    // Validate students
    const seen = new Set<string>();
    const validStudents: Student[] = [];
    for (const s of students) {
      const name = sanitizeInputText(s.name);
      if (!name || !s?.classId || !s?.roll) {
        issues.push(
          `বাদ দেওয়া হয়েছে: নাম/ক্লাস/রোল নেই — ${JSON.stringify(s).slice(0, 60)}`,
        );
        continue;
      }
      const id = s.id ?? `${s.classId}_${s.roll}`;
      if (seen.has(id)) {
        issues.push(`ডুপ্লিকেট: ${name} (ক্লাস ${s.classId} রোল ${s.roll})`);
        continue;
      }
      seen.add(id);
      validStudents.push({
        ...s,
        id,
        name,
        guardian: s.guardian ? sanitizeInputText(s.guardian) : undefined,
        village: s.village ? sanitizeInputText(s.village) : undefined,
      });
    }

    return {
      school,
      gradingScale,
      classes,
      students: validStudents,
      issues,
    };
  }

  // Case 2: Simple array of students
  if (Array.isArray(parsed)) {
    const students: Student[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < parsed.length; i++) {
      const s = parsed[i];
      const rawName = typeof s.name === "string" ? s.name : String(s.name ?? "");
      const name = sanitizeInputText(rawName);
      if (!name) {
        issues.push(`সারি ${i + 1}: নাম নেই — বাদ`);
        continue;
      }
      const classId = Number(s.classId ?? s.class ?? 1);
      const roll = Number(s.roll ?? i + 1);
      if (!classId || classId < 1 || classId > 5) {
        issues.push(`সারি ${i + 1}: ক্লাস ${s.classId} সঠিক নয় — 1 ধরা হয়েছে`);
      }
      const validClassId = classId >= 1 && classId <= 5 ? classId : 1;
      const validRoll = Number.isInteger(roll) && roll > 0 ? roll : i + 1;
      const id = s.id ?? `${validClassId}_${validRoll}`;
      if (seen.has(id)) {
        issues.push(
          `সারি ${i + 1}: ডুপ্লিকেট শিক্ষার্থী বাদ — ক্লাস ${validClassId}, রোল ${validRoll}`,
        );
        continue;
      }
      seen.add(id);
      students.push({
        id,
        classId: validClassId,
        roll: validRoll,
        name,
        guardian: s.guardian ? sanitizeInputText(s.guardian) : undefined,
        village: s.village ? sanitizeInputText(s.village) : undefined,
        attendance: s.attendance != null ? Number(s.attendance) : undefined,
        marks: s.marks && typeof s.marks === "object" ? s.marks : {},
      });
    }
    if (students.length === 0)
      throw new Error("JSON অ্যারে থেকে কোনো শিক্ষার্থী পাওয়া যায়নি");

    return {
      school: existingSchool ?? DEFAULT_SCHOOL,
      gradingScale:
        existingScale.length > 0 ? existingScale : DEFAULT_GRADING_SCALE,
      classes: existingClasses.length > 0 ? existingClasses : DEFAULT_CLASSES,
      students,
      issues,
    };
  }

  // Case 3: Object with students field
  if (
    parsed &&
    typeof parsed === "object" &&
    Array.isArray((parsed as { students: unknown }).students)
  ) {
    const p = parsed as {
      students: unknown[];
      classes?: unknown;
      school?: unknown;
      gradingScale?: unknown;
    };
    return importJsonFile(
      new File(
        [
          JSON.stringify({
            ...p,
            classes: p.classes ?? existingClasses,
            school: p.school ?? existingSchool,
            gradingScale: p.gradingScale ?? existingScale,
          }),
        ],
        "temp.json",
        { type: "application/json" },
      ),
    );
  }

  throw new Error(
    "JSON ফরম্যাট চেনা যায়নি। Export করা JSON বা সঠিক ImportResult JSON দিন।",
  );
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

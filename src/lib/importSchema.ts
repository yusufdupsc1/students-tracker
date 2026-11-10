import type {
  ClassConfig,
  FLNPhase,
  FLNPhaseRecord,
  GradingScaleRow,
  MTRRecord,
  MTRSkillStatus,
  School,
  Student,
  SubjectSlot,
  TermKey,
} from "../types";
import {
  sanitizeLegacyFlnScores,
  VALID_FLN_PHASES,
  VALID_FLN_SUBJECTS,
  type FLNSubject,
} from "../domain/flnRubrics";
import {
  generateUuidV7,
  MAX_SUBJECT_FULL_MARKS,
  validateClassSubjects,
  validateGradingScaleRow,
  validateMarkValue,
  validateRoll,
} from "../domain";
import { normalizeClassSubjects } from "./classes";
import { SCHOOL_ID } from "./schoolScope";
import { parseLocalizedNumber } from "./numerals";
import {
  containsPrototypePollution,
  normalizeAndValidateText,
  validateLogoDataUrl,
} from "./sanitization";
import { sanitizeRawStudentPhotoUrl } from "./studentPhoto";

export interface ImportResult {
  school: School;
  gradingScale: GradingScaleRow[];
  classes: ClassConfig[];
  students: Student[];
  /** Optional MTR competency records extracted from workbook MTR sheets. */
  mtrRecords?: MTRRecord[] | undefined;
  /** Optional FLN rubric assessment records extracted from workbook FLN rubric sheets. */
  flnPhases?: FLNPhaseRecord[] | undefined;
  /** Non-fatal warnings (e.g. missing roll) — import still proceeds. */
  issues: string[];
}

declare const VALIDATED_IMPORT_BRAND: unique symbol;

export type ValidatedImport = ImportResult & {
  readonly [VALIDATED_IMPORT_BRAND]?: true;
};

const VALIDATED_IMPORT_TAG = Symbol.for("students-tracker.validatedImport");
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function cleanPlainObject<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const key of Object.getOwnPropertyNames(obj)) {
    if (!FORBIDDEN_KEYS.has(key.toLowerCase())) {
      out[key] = obj[key];
    }
  }
  return out as T;
}

function validateMarkMap(
  rawMap: unknown,
  label: string,
): Record<string, number | null> {
  if (!isPlainObject(rawMap)) {
    throw new Error(`${label}: নম্বরের গঠন সঠিক নয়`);
  }
  const cleanMarks: Record<string, number | null> = {};
  for (const key of Object.getOwnPropertyNames(rawMap)) {
    if (FORBIDDEN_KEYS.has(key.toLowerCase())) {
      throw new Error("ইমপোর্ট ডেটায় অনিরাপদ কী পাওয়া গেছে");
    }
    const cleanKey = normalizeAndValidateText(key);
    if (!cleanKey) continue;
    const rawVal = rawMap[key];
    if (rawVal === null || rawVal === undefined || rawVal === "") {
      cleanMarks[cleanKey] = null;
      continue;
    }
    const parsed = parseLocalizedNumber(rawVal as string | number);
    const res = validateMarkValue(parsed, MAX_SUBJECT_FULL_MARKS, cleanKey);
    if (!res.ok) {
      throw new Error(`${label} (${cleanKey}): ${res.error.messageBn}`);
    }
    cleanMarks[cleanKey] = res.value;
  }
  return cleanMarks;
}

function validateSchool(raw: unknown): School {
  if (!isPlainObject(raw)) {
    throw new Error("স্কুল তথ্যের গঠন সঠিক নয়");
  }
  const clean = cleanPlainObject(raw);
  if (clean.name !== undefined && typeof clean.name !== "string") {
    throw new Error("স্কুলের নাম সঠিক নয়");
  }
  const name = normalizeAndValidateText(clean.name);
  const id =
    typeof clean.id === "string" && clean.id.trim() !== ""
      ? clean.id.trim()
      : "school";

  return {
    ...clean,
    id,
    name,
    village: normalizeAndValidateText(clean.village),
    postOffice: normalizeAndValidateText(clean.postOffice),
    upazila: normalizeAndValidateText(clean.upazila),
    district: normalizeAndValidateText(clean.district),
    logoUrl: validateLogoDataUrl(clean.logoUrl),
    headTeacherSignatureUrl: validateLogoDataUrl(clean.headTeacherSignatureUrl),
    schoolSealUrl: validateLogoDataUrl(clean.schoolSealUrl),
  } as School;
}

function validateGradingScale(raw: unknown): GradingScaleRow[] {
  if (!Array.isArray(raw)) {
    throw new Error("গ্রেডিং স্কেলের গঠন সঠিক নয়");
  }
  return raw.map((item, idx) => {
    if (!isPlainObject(item)) {
      throw new Error(`গ্রেডিং স্কেল সারি ${idx + 1}: গঠন সঠিক নয়`);
    }
    const minPercent = parseLocalizedNumber(
      item.minPercent as string | number | null | undefined,
    );
    const gpa = parseLocalizedNumber(
      item.gpa as string | number | null | undefined,
    );
    const grade = normalizeAndValidateText(item.grade);
    const remark = normalizeAndValidateText(item.remark);
    const rowCheck = validateGradingScaleRow({
      schoolId:
        item.schoolId && typeof item.schoolId === "string"
          ? item.schoolId
          : SCHOOL_ID,
      minPercent,
      gpa,
      grade,
      remark,
    });
    if (!rowCheck.ok) {
      throw new Error(
        `গ্রেডিং স্কেল সারি ${idx + 1}: ${rowCheck.error.messageBn}`,
      );
    }
    return {
      ...(item.schoolId && typeof item.schoolId === "string"
        ? { schoolId: item.schoolId }
        : {}),
      minPercent: rowCheck.value.minPercent,
      gpa: rowCheck.value.gpa,
      grade: rowCheck.value.grade,
      remark: rowCheck.value.remark,
    };
  });
}

function validateClasses(raw: unknown): ClassConfig[] {
  if (!Array.isArray(raw)) {
    throw new Error("শ্রেণি তালিকার গঠন সঠিক নয়");
  }
  const seenIds = new Set<number>();
  return raw.map((item, idx) => {
    if (!isPlainObject(item)) {
      throw new Error(`শ্রেণি সারি ${idx + 1}: গঠন সঠিক নয়`);
    }
    const id = parseLocalizedNumber(
      item.id as string | number | null | undefined,
    );
    const name = normalizeAndValidateText(item.name);
    if (
      id === null ||
      !Number.isInteger(id) ||
      id < 1 ||
      !name ||
      !Array.isArray(item.subjects)
    ) {
      throw new Error(`শ্রেণি সারি ${idx + 1}: id, নাম বা বিষয় তালিকা সঠিক নয়`);
    }
    if (seenIds.has(id)) {
      throw new Error(`ডুপ্লিকেট শ্রেণি id (${id})`);
    }
    seenIds.add(id);

    const validatedSubjects: SubjectSlot[] = item.subjects.map((sub, sIdx) => {
      if (!isPlainObject(sub)) {
        throw new Error(`শ্রেণি ${name} বিষয় ${sIdx + 1}: গঠন সঠিক নয়`);
      }
      const subName = normalizeAndValidateText(sub.name);
      const fullMarks =
        parseLocalizedNumber(
          sub.fullMarks as string | number | null | undefined,
        ) ?? 0;
      if (!subName || !Number.isFinite(fullMarks) || fullMarks < 0) {
        throw new Error(
          `শ্রেণি ${name} বিষয় ${sIdx + 1}: নাম বা পূর্ণমান সঠিক নয়`,
        );
      }
      return {
        id: typeof sub.id === "string" ? sub.id.trim() : "",
        name: subName,
        fullMarks,
      };
    });

    const { subjects } = normalizeClassSubjects(validatedSubjects);
    const subjCheck = validateClassSubjects(subjects);
    if (!subjCheck.ok) {
      throw new Error(`শ্রেণি ${name}: ${subjCheck.error.messageBn}`);
    }
    return {
      ...(typeof item.schoolId === "string" ? { schoolId: item.schoolId } : {}),
      id,
      name,
      subjects,
      ...(Array.isArray(item.sections)
        ? {
            sections: item.sections
              .map((s) => normalizeAndValidateText(s))
              .filter(Boolean),
          }
        : {}),
    };
  });
}

function validateStudents(raw: unknown): Student[] {
  if (!Array.isArray(raw)) {
    throw new Error("শিক্ষার্থী তালিকার গঠন সঠিক নয়");
  }
  const seenIds = new Set<string>();
  const seenClassRoll = new Set<string>();
  return raw.map((item, idx) => {
    if (!isPlainObject(item)) {
      throw new Error(`শিক্ষার্থী সারি ${idx + 1}: গঠন সঠিক নয়`);
    }
    const clean = cleanPlainObject(item);
    const classId = parseLocalizedNumber(
      clean.classId as string | number | null | undefined,
    );
    const roll = parseLocalizedNumber(
      clean.roll as string | number | null | undefined,
    );
    const rollRes = validateRoll(roll);
    const name = normalizeAndValidateText(clean.name);
    if (
      classId === null ||
      !Number.isInteger(classId) ||
      classId < 1 ||
      !rollRes.ok ||
      !name
    ) {
      throw new Error(`শিক্ষার্থী সারি ${idx + 1}: শ্রেণি, রোল বা নাম সঠিক নয়`);
    }

    const classRollKey = `${classId}_${roll}`;
    const id =
      typeof clean.id === "string" && clean.id.trim() !== ""
        ? clean.id.trim()
        : generateUuidV7();
    if (seenIds.has(id) || seenClassRoll.has(classRollKey)) {
      throw new Error(`ডুপ্লিকেট শিক্ষার্থী (শ্রেণি ${classId}, রোল ${roll})`);
    }
    seenIds.add(id);
    seenClassRoll.add(classRollKey);

    const marks = validateMarkMap(clean.marks ?? {}, `শিক্ষার্থী ${name}`);

    let termMarks: Student["termMarks"] | undefined;
    if (clean.termMarks !== undefined) {
      if (!isPlainObject(clean.termMarks)) {
        throw new Error(`শিক্ষার্থী ${name}: termMarks গঠন সঠিক নয়`);
      }
      const nextTermMarks: NonNullable<Student["termMarks"]> = {};
      for (const termKey of ["term1", "term2", "term3"] as TermKey[]) {
        if (clean.termMarks[termKey] !== undefined) {
          nextTermMarks[termKey] = validateMarkMap(
            clean.termMarks[termKey],
            `শিক্ষার্থী ${name} (${termKey})`,
          );
        }
      }
      termMarks = nextTermMarks;
    }

    let attendance: number | undefined;
    if (
      clean.attendance !== undefined &&
      clean.attendance !== null &&
      clean.attendance !== ""
    ) {
      const parsedAtt = parseLocalizedNumber(
        clean.attendance as string | number,
      );
      if (parsedAtt === null || parsedAtt < 0 || parsedAtt > 100) {
        throw new Error(`শিক্ষার্থী ${name}: উপস্থিতি ০–১০০ হতে হবে`);
      }
      attendance = parsedAtt;
    }

    const guardian = normalizeAndValidateText(clean.guardian) || undefined;
    const village = normalizeAndValidateText(clean.village) || undefined;
    const photoUrl = sanitizeRawStudentPhotoUrl(
      typeof clean.photoUrl === "string" ? clean.photoUrl : undefined,
    );
    const specialNeeds = clean.specialNeeds === true ? true : undefined;

    return {
      ...clean,
      id,
      classId,
      roll,
      name,
      guardian,
      village,
      attendance,
      marks,
      photoUrl,
      ...(specialNeeds ? { specialNeeds } : { specialNeeds: undefined }),
      ...(termMarks ? { termMarks } : {}),
    } as Student;
  });
}

const VALID_MTR_STATUSES = new Set<MTRSkillStatus>(["yes", "no", "unassessed"]);
const VALID_MTR_PHASES = new Set<NonNullable<MTRRecord["phase"]>>([
  "baseline",
  "midline",
  "endline",
]);

function validateMtrRecords(raw: unknown): MTRRecord[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    throw new Error("MTR রেকর্ডের গঠন সঠিক নয়");
  }
  const out: MTRRecord[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const clean = cleanPlainObject(item);
    const classId = parseLocalizedNumber(
      clean.classId as string | number | null | undefined,
    );
    const roll = parseLocalizedNumber(
      clean.roll as string | number | null | undefined,
    );
    if (
      classId === null ||
      !Number.isInteger(classId) ||
      classId < 1 ||
      roll === null ||
      !Number.isInteger(roll) ||
      roll < 1
    ) {
      continue;
    }
    const phaseRaw =
      typeof clean.phase === "string" &&
      VALID_MTR_PHASES.has(clean.phase as NonNullable<MTRRecord["phase"]>)
        ? (clean.phase as NonNullable<MTRRecord["phase"]>)
        : "baseline";
    const normSkill = (v: unknown): MTRSkillStatus =>
      typeof v === "string" && VALID_MTR_STATUSES.has(v as MTRSkillStatus)
        ? (v as MTRSkillStatus)
        : "unassessed";
    const id =
      typeof clean.id === "string" && clean.id.trim() !== ""
        ? clean.id.trim()
        : `${classId}_${roll}_${phaseRaw}`;
    const studentId =
      typeof clean.studentId === "string" && clean.studentId.trim() !== ""
        ? clean.studentId.trim()
        : `${classId}_${roll}`;
    out.push({
      ...(typeof clean.schoolId === "string" && clean.schoolId.trim()
        ? { schoolId: clean.schoolId.trim() }
        : {}),
      id,
      studentId,
      classId,
      roll,
      phase: phaseRaw,
      banglaReading: normSkill(clean.banglaReading),
      mathFourRules: normSkill(clean.mathFourRules),
      englishReading: normSkill(clean.englishReading),
    });
  }
  return out;
}

const VALID_FLN_PHASE_SET = new Set<FLNPhase>(VALID_FLN_PHASES);
const VALID_FLN_SUBJECT_SET = new Set<FLNSubject>(VALID_FLN_SUBJECTS);

function validateFlnPhases(raw: unknown): FLNPhaseRecord[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    throw new Error("FLN রুব্রিক রেকর্ডের গঠন সঠিক নয়");
  }
  const out: FLNPhaseRecord[] = [];
  const seenKeys = new Set<string>();
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const clean = cleanPlainObject(item);
    const classId = parseLocalizedNumber(
      clean.classId as string | number | null | undefined,
    );
    const roll = parseLocalizedNumber(
      clean.roll as string | number | null | undefined,
    );
    if (
      classId === null ||
      !Number.isInteger(classId) ||
      classId < 1 ||
      roll === null ||
      !Number.isInteger(roll) ||
      roll < 1
    ) {
      continue;
    }
    const phase =
      typeof clean.phase === "string" &&
      VALID_FLN_PHASE_SET.has(clean.phase as FLNPhase)
        ? (clean.phase as FLNPhase)
        : null;
    const subject =
      typeof clean.subject === "string" &&
      VALID_FLN_SUBJECT_SET.has(clean.subject as FLNSubject)
        ? (clean.subject as FLNSubject)
        : null;
    if (!phase || !subject) continue;

    const rawScores = isPlainObject(clean.scores)
      ? cleanPlainObject(clean.scores)
      : {};
    const parsedScores: Record<string, number | null> = {};
    for (const [k, v] of Object.entries(rawScores)) {
      if (v === null || v === undefined || v === "") {
        parsedScores[k] = null;
      } else {
        const n = parseLocalizedNumber(v as string | number);
        if (n !== null && Number.isFinite(n)) parsedScores[k] = n;
      }
    }
    const scores = sanitizeLegacyFlnScores(subject, parsedScores);
    const hasScore = Object.values(scores).some(
      (v) => typeof v === "number" && Number.isFinite(v),
    );
    if (!hasScore) continue;

    const naturalKey = `${classId}_${roll}_${phase}_${subject}`;
    if (seenKeys.has(naturalKey)) continue;
    seenKeys.add(naturalKey);

    const id =
      typeof clean.id === "string" && clean.id.trim() !== ""
        ? clean.id.trim()
        : naturalKey;
    const studentId =
      typeof clean.studentId === "string" && clean.studentId.trim() !== ""
        ? clean.studentId.trim()
        : `${classId}_${roll}`;
    out.push({
      ...(typeof clean.schoolId === "string" && clean.schoolId.trim()
        ? { schoolId: clean.schoolId.trim() }
        : {}),
      id,
      studentId,
      classId,
      roll,
      phase,
      subject,
      scores,
    });
  }
  return out;
}

export function isValidatedImport(value: unknown): value is ValidatedImport {
  return (
    isPlainObject(value) &&
    Boolean((value as Record<symbol, unknown>)[VALIDATED_IMPORT_TAG])
  );
}

/**
 * Single runtime import schema validator shared by XLSX, JSON, and CSV parsers.
 * Produces a tagged ValidatedImport accepted by `applyImport`.
 */
export function validateImportResult(input: unknown): ValidatedImport {
  if (!isPlainObject(input) || containsPrototypePollution(input)) {
    throw new Error("ইমপোর্ট ডেটার গঠন সঠিক নয়");
  }

  const school = validateSchool(input.school);
  const gradingScale = validateGradingScale(input.gradingScale);
  const classes = validateClasses(input.classes);
  const students = validateStudents(input.students);
  const mtrRecords = validateMtrRecords(input.mtrRecords);
  const flnPhases = validateFlnPhases(input.flnPhases);
  const issues = Array.isArray(input.issues)
    ? input.issues.map((i) => normalizeAndValidateText(i)).filter(Boolean)
    : [];

  const result: ValidatedImport = {
    school,
    gradingScale,
    classes,
    students,
    ...(mtrRecords && mtrRecords.length > 0 ? { mtrRecords } : {}),
    ...(flnPhases && flnPhases.length > 0 ? { flnPhases } : {}),
    issues,
  };
  Object.defineProperty(result, VALIDATED_IMPORT_TAG, {
    value: true,
    enumerable: false,
    configurable: false,
    writable: false,
  });
  return result;
}

/**
 * Pure domain invariant validators.
 *
 * Zero React, zero Dexie, zero I/O.
 * All validators return Result<T, DomainError> for untrusted/boundary inputs.
 * Cross-table invariants (roll uniqueness, class existence in school, grade scale
 * contiguity, student marks against subject fullMarks) are pure functions taking
 * the relevant peer entities/collections so services & repositories can enforce them
 * atomically without coupling domain logic to storage.
 */

import type {
  AttendanceStatus,
  MarkMap,
  MarkValue,
  MTRSkillStatus,
  TermWeights,
  UserRole,
  ValidatedAttendanceRecord,
  ValidatedClassConfig,
  ValidatedFLNPhaseRecord,
  ValidatedGradingScaleRow,
  ValidatedMTRRecord,
  ValidatedSchool,
  ValidatedSnapshot,
  ValidatedStudent,
  ValidatedSubjectSlot,
  ValidatedUser,
} from "./entities";
import {
  getFlnSkillMap,
  VALID_FLN_PHASES,
  VALID_FLN_SUBJECTS,
  type FLNPhase,
  type FLNSubject,
} from "./flnRubrics";
import {
  formatIsoDateLocal,
  isUuid,
  makeAttendanceRecordId,
  makeFlnPhaseRecordId,
  parseClassId,
  parseIsoDate,
  parseSchoolId,
  parseStudentId,
  parseSubjectId,
  parseUserId,
  type ClassId,
  type IsoDateString,
  type SchoolId,
} from "./ids";
import { domainErr, ok, type DomainError, type Result } from "./result";

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const VALID_ATTENDANCE_STATUSES = new Set<AttendanceStatus>([
  "present",
  "absent",
  "leave",
]);
const VALID_MTR_STATUSES = new Set<MTRSkillStatus>(["yes", "no", "unassessed"]);
const VALID_ROLES = new Set<UserRole>([
  "admin",
  "head_teacher",
  "teacher",
  "viewer",
]);
const VALID_GENDERS = new Set(["male", "female", "other"]);
const VALID_FLN_SUBJECT_SET = new Set<string>(VALID_FLN_SUBJECTS);
const VALID_FLN_PHASE_SET = new Set<string>(VALID_FLN_PHASES);

export const MAX_TEXT_LENGTH = 500;
export const MAX_LOGO_DATA_URL_LENGTH = 140_000;
export const MAX_SUBJECT_FULL_MARKS = 1000;
export const MAX_ROLL_NUMBER = 9999;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasForbiddenOwnKeys(obj: object): boolean {
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
  }
  return false;
}

export function hasAtMostTwoDecimals(n: number): boolean {
  return Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
}

export function validateOptionalVersion(
  rawVersion: unknown,
): Result<number | undefined, DomainError> {
  if (rawVersion === undefined) return ok(undefined);
  if (
    typeof rawVersion !== "number" ||
    !Number.isInteger(rawVersion) ||
    rawVersion < 1
  ) {
    return domainErr(
      "INVALID_VERSION",
      "সংস্করণ নম্বর অবশ্যই ১ বা ততোধিক পূর্ণসংখ্যা হতে হবে",
      `version must be a positive integer >= 1 (received ${String(rawVersion)})`,
      "version",
      { received: rawVersion },
    );
  }
  return ok(rawVersion);
}

function normalizeZero(n: number): number {
  return n === 0 ? 0 : n;
}

function validateSafeText(
  raw: unknown,
  field: string,
  labelBn: string,
  opts: { allowEmpty?: boolean; maxLength?: number } = {},
): Result<string, DomainError> {
  const { allowEmpty = false, maxLength = MAX_TEXT_LENGTH } = opts;
  if (typeof raw !== "string") {
    return domainErr(
      "INVALID_STUDENT",
      `${labelBn} অবশ্যই টেক্সট হতে হবে`,
      `${field} must be a string`,
      field,
    );
  }
  const trimmed = raw.trim();
  if (!allowEmpty && trimmed.length === 0) {
    return domainErr(
      "INVALID_STUDENT",
      `${labelBn} খালি রাখা যাবে না`,
      `${field} must not be empty`,
      field,
    );
  }
  if (trimmed.length > maxLength) {
    return domainErr(
      "INVALID_STUDENT",
      `${labelBn} সর্বোচ্চ ${maxLength} অক্ষরের হতে পারে`,
      `${field} exceeds max length of ${maxLength}`,
      field,
      { length: trimmed.length },
    );
  }
  return ok(trimmed);
}

// ── INV-01: School scope ────────────────────────────────────────────────────

export function validateSchoolId(
  schoolId: unknown,
): Result<SchoolId, DomainError> {
  return parseSchoolId(schoolId);
}

// ── INV-02: Mark value & mark map ───────────────────────────────────────────

/**
 * Validates a single subject mark against [0, fullMarks].
 * - `null` means "not entered" and is valid and distinct from `0`.
 * - Rejects `undefined`, `NaN`, `Infinity`, negative numbers, `> fullMarks`,
 *   and numbers with more than 2 decimal places.
 */
export function validateMarkValue(
  value: unknown,
  fullMarks: number,
  fieldName = "mark",
): Result<MarkValue, DomainError> {
  if (
    typeof fullMarks !== "number" ||
    !Number.isFinite(fullMarks) ||
    fullMarks < 0 ||
    fullMarks > MAX_SUBJECT_FULL_MARKS
  ) {
    return domainErr(
      "INVALID_MARK",
      `পূর্ণমান ০ থেকে ${MAX_SUBJECT_FULL_MARKS}-এর মধ্যে হতে হবে`,
      `Invalid fullMarks (${String(fullMarks)}) for ${fieldName}`,
      fieldName,
      { fullMarks },
    );
  }
  if (value === null) {
    return ok(null);
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return domainErr(
      "INVALID_MARK",
      `${fieldName}: সঠিক সংখ্যা দিন`,
      `${fieldName} must be null or a finite number`,
      fieldName,
      { received: value },
    );
  }
  if (value < 0 || value > fullMarks) {
    return domainErr(
      "INVALID_MARK",
      `${fieldName}: নম্বর অবশ্যই ০ থেকে ${fullMarks}-এর মধ্যে হতে হবে`,
      `${fieldName} must be in [0, ${fullMarks}], received ${value}`,
      fieldName,
      { value, min: 0, max: fullMarks },
    );
  }
  if (!hasAtMostTwoDecimals(value)) {
    return domainErr(
      "INVALID_MARK",
      `${fieldName}: নম্বরে সর্বোচ্চ ২ দশমিক ঘর ব্যবহার করা যাবে`,
      `${fieldName} may have at most 2 decimal places, received ${value}`,
      fieldName,
      { value },
    );
  }
  return ok(normalizeZero(value));
}

export function validateStudentMarks(
  marks: unknown,
  subjects: readonly { id: string; name: string; fullMarks: number }[],
  opts: { requireKnownSubjects?: boolean } = {},
): Result<MarkMap, DomainError> {
  if (!isPlainRecord(marks) || hasForbiddenOwnKeys(marks)) {
    return domainErr(
      "INVALID_MARK",
      "নম্বরের তালিকা সঠিক ফরম্যাটে নেই",
      "marks must be a plain object",
      "marks",
    );
  }

  const byKey = new Map<
    string,
    { id: string; name: string; fullMarks: number }
  >();
  for (const s of subjects) {
    if (s.name) byKey.set(s.name, s);
    if (s.id) byKey.set(s.id, s);
  }

  const cleaned: Record<string, MarkValue> = {};
  for (const [key, rawVal] of Object.entries(marks)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return domainErr(
        "INVALID_MARK",
        `অননুমোদিত বিষয় কী: ${key}`,
        `Forbidden mark key: ${key}`,
        `marks.${key}`,
      );
    }
    const matched = byKey.get(key);
    if (!matched && opts.requireKnownSubjects) {
      return domainErr(
        "INVALID_MARK",
        `অজানা বিষয়: ${key}`,
        `Unknown subject "${key}" not present in class configuration`,
        `marks.${key}`,
        { subjectKey: key },
      );
    }
    const maxAllowed = matched ? matched.fullMarks : MAX_SUBJECT_FULL_MARKS;
    const res = validateMarkValue(rawVal, maxAllowed, key);
    if (!res.ok) return res;
    cleaned[key] = res.value;
  }

  return ok(cleaned);
}

// ── INV-03: Roll & class uniqueness ─────────────────────────────────────────

export function validateRoll(roll: unknown): Result<number, DomainError> {
  if (
    typeof roll !== "number" ||
    !Number.isFinite(roll) ||
    !Number.isInteger(roll) ||
    roll < 1 ||
    roll > MAX_ROLL_NUMBER
  ) {
    return domainErr(
      "INVALID_ROLL",
      `রোল নম্বর ১ থেকে ${MAX_ROLL_NUMBER}-এর মধ্যে পূর্ণসংখ্যা হতে হবে`,
      `roll must be an integer in [1, ${MAX_ROLL_NUMBER}]`,
      "roll",
      { received: roll },
    );
  }
  return ok(roll);
}

export function validateRollUniqueInClass(
  candidate: {
    id?: string | undefined;
    schoolId?: unknown;
    classId: unknown;
    roll: unknown;
  },
  existingStudents: readonly {
    id: string;
    schoolId?: string | undefined;
    classId: number;
    roll: number;
  }[],
): Result<true, DomainError> {
  const schoolRes = parseSchoolId(candidate.schoolId);
  if (!schoolRes.ok) return schoolRes;
  const classRes = parseClassId(candidate.classId);
  if (!classRes.ok) return classRes;
  const rollRes = validateRoll(candidate.roll);
  if (!rollRes.ok) return rollRes;

  const conflict = existingStudents.find(
    (s) =>
      s.id !== candidate.id &&
      s.schoolId === schoolRes.value &&
      s.classId === classRes.value &&
      s.roll === rollRes.value,
  );
  if (conflict) {
    return domainErr(
      "DUPLICATE_ROLL",
      `এই শ্রেণিতে রোল ${rollRes.value} ইতিমধ্যে আছে`,
      `Duplicate roll ${rollRes.value} in (schoolId=${schoolRes.value}, classId=${classRes.value})`,
      "roll",
      {
        schoolId: schoolRes.value,
        classId: classRes.value,
        roll: rollRes.value,
        conflictingStudentId: conflict.id,
      },
    );
  }
  return ok(true);
}

// ── INV-04: Class & subject slots ───────────────────────────────────────────

export function validateClassSubjects(
  rawSubjects: unknown,
): Result<ValidatedSubjectSlot[], DomainError> {
  if (!Array.isArray(rawSubjects)) {
    return domainErr(
      "INVALID_SUBJECT",
      "শ্রেণির বিষয়ের তালিকা অ্যারে হতে হবে",
      "Class subjects must be an array",
      "subjects",
    );
  }
  if (rawSubjects.length > 20) {
    return domainErr(
      "INVALID_SUBJECT",
      "একটি শ্রেণিতে সর্বোচ্চ ২০টি বিষয় থাকতে পারে",
      "Class exceeds max 20 subject slots",
      "subjects",
    );
  }

  const seenIds = new Set<string>();
  const validated: ValidatedSubjectSlot[] = [];

  for (let i = 0; i < rawSubjects.length; i++) {
    const slot = rawSubjects[i];
    if (!isPlainRecord(slot) || hasForbiddenOwnKeys(slot)) {
      return domainErr(
        "INVALID_SUBJECT",
        `বিষয় স্লট #${i + 1} সঠিক নয়`,
        `subjects[${i}] must be a plain object`,
        `subjects[${i}]`,
      );
    }

    const idRes = parseSubjectId(slot.id);
    if (!idRes.ok) return idRes;
    if (seenIds.has(idRes.value)) {
      return domainErr(
        "DUPLICATE_SUBJECT_ID",
        `একই শ্রেণিতে ডুপ্লিকেট বিষয় আইডি: ${idRes.value}`,
        `Duplicate subject id "${idRes.value}" within class`,
        `subjects[${i}].id`,
        { subjectId: idRes.value },
      );
    }
    seenIds.add(idRes.value);

    const fullMarks = slot.fullMarks;
    if (
      typeof fullMarks !== "number" ||
      !Number.isFinite(fullMarks) ||
      fullMarks < 0 ||
      fullMarks > MAX_SUBJECT_FULL_MARKS ||
      !hasAtMostTwoDecimals(fullMarks)
    ) {
      return domainErr(
        "INVALID_SUBJECT",
        `বিষয়ের পূর্ণমান ০ থেকে ${MAX_SUBJECT_FULL_MARKS}-এর মধ্যে হতে হবে`,
        `subjects[${i}].fullMarks must be finite in [0, ${MAX_SUBJECT_FULL_MARKS}]`,
        `subjects[${i}].fullMarks`,
        { fullMarks },
      );
    }

    if (typeof slot.name !== "string") {
      return domainErr(
        "INVALID_SUBJECT",
        "বিষয়ের নাম টেক্সট হতে হবে",
        `subjects[${i}].name must be a string`,
        `subjects[${i}].name`,
      );
    }
    const nameTrimmed = slot.name.trim();
    if (fullMarks > 0 && nameTrimmed.length === 0) {
      return domainErr(
        "INVALID_SUBJECT",
        "সক্রিয় বিষয়ের নাম খালি রাখা যাবে না",
        `Active subject "${idRes.value}" (fullMarks=${fullMarks}) must have a non-empty name`,
        `subjects[${i}].name`,
      );
    }
    if (nameTrimmed.length > 120) {
      return domainErr(
        "INVALID_SUBJECT",
        "বিষয়ের নাম সর্বোচ্চ ১২০ অক্ষরের হতে পারে",
        `subjects[${i}].name exceeds 120 chars`,
        `subjects[${i}].name`,
      );
    }

    validated.push({
      id: idRes.value,
      name: nameTrimmed,
      fullMarks: normalizeZero(fullMarks),
    });
  }

  return ok(validated);
}

export function validateClassConfig(
  raw: unknown,
): Result<ValidatedClassConfig, DomainError> {
  if (!isPlainRecord(raw) || hasForbiddenOwnKeys(raw)) {
    return domainErr(
      "INVALID_CLASS",
      "শ্রেণির তথ্য সঠিক নয়",
      "ClassConfig must be a plain object",
    );
  }
  const schoolRes = parseSchoolId(raw.schoolId);
  if (!schoolRes.ok) return schoolRes;
  const classRes = parseClassId(raw.id);
  if (!classRes.ok) return classRes;
  const nameRes = validateSafeText(raw.name, "name", "শ্রেণির নাম", {
    allowEmpty: false,
    maxLength: 120,
  });
  if (!nameRes.ok) {
    return domainErr(
      "INVALID_CLASS",
      nameRes.error.messageBn,
      nameRes.error.messageEn,
      "name",
    );
  }
  const subjectsRes = validateClassSubjects(raw.subjects);
  if (!subjectsRes.ok) return subjectsRes;

  let sections: string[] | undefined;
  if (raw.sections !== undefined) {
    if (
      !Array.isArray(raw.sections) ||
      raw.sections.some((s) => typeof s !== "string" || s.trim() === "")
    ) {
      return domainErr(
        "INVALID_CLASS",
        "শাখার নাম খালি হতে পারবে না",
        "sections must be an array of non-empty strings",
        "sections",
      );
    }
    sections = raw.sections.map((s) => s.trim());
  }

  const verRes = validateOptionalVersion(raw.version);
  if (!verRes.ok) return verRes;

  return ok({
    schoolId: schoolRes.value,
    id: classRes.value,
    name: nameRes.value,
    subjects: subjectsRes.value,
    sections,
    version: verRes.value,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
  });
}

// ── INV-05: Student class existence in same school ──────────────────────────

export function validateStudentClassInSchool(
  student: { schoolId?: unknown; classId: unknown },
  classes: readonly { schoolId?: string | undefined; id: number }[],
): Result<ClassId, DomainError> {
  const schoolRes = parseSchoolId(student.schoolId);
  if (!schoolRes.ok) return schoolRes;
  const classRes = parseClassId(student.classId);
  if (!classRes.ok) return classRes;

  const found = classes.find(
    (c) => c.id === classRes.value && c.schoolId === schoolRes.value,
  );
  if (!found) {
    return domainErr(
      "CLASS_NOT_IN_SCHOOL",
      `শ্রেণি ${classRes.value} এই বিদ্যালয়ে নিবন্ধিত নয়`,
      `classId ${classRes.value} does not exist in school "${schoolRes.value}"`,
      "classId",
      { schoolId: schoolRes.value, classId: classRes.value },
    );
  }
  return ok(classRes.value);
}

// ── INV-02/03/10: Student row validator ─────────────────────────────────────

function validateRowMarksLoose(
  rawMarks: unknown,
  fieldPrefix: string,
): Result<MarkMap, DomainError> {
  if (!isPlainRecord(rawMarks) || hasForbiddenOwnKeys(rawMarks)) {
    return domainErr(
      "INVALID_MARK",
      `${fieldPrefix} সঠিক ফরম্যাটে নেই`,
      `${fieldPrefix} must be a plain object`,
      fieldPrefix,
    );
  }
  const cleaned: Record<string, MarkValue> = {};
  for (const [subjKey, val] of Object.entries(rawMarks)) {
    if (FORBIDDEN_KEYS.has(subjKey)) {
      return domainErr(
        "INVALID_MARK",
        `অননুমোদিত বিষয় কী: ${subjKey}`,
        `Forbidden key in ${fieldPrefix}: ${subjKey}`,
        `${fieldPrefix}.${subjKey}`,
      );
    }
    const res = validateMarkValue(val, MAX_SUBJECT_FULL_MARKS, subjKey);
    if (!res.ok) return res;
    cleaned[subjKey] = res.value;
  }
  return ok(cleaned);
}

export function validateStudentRecord(
  raw: unknown,
): Result<ValidatedStudent, DomainError> {
  if (!isPlainRecord(raw) || hasForbiddenOwnKeys(raw)) {
    return domainErr(
      "INVALID_STUDENT",
      "শিক্ষার্থীর তথ্য সঠিক নয়",
      "Student must be a plain object",
    );
  }

  const schoolRes = parseSchoolId(raw.schoolId);
  if (!schoolRes.ok) return schoolRes;
  const idRes = parseStudentId(raw.id);
  if (!idRes.ok) return idRes;
  const classRes = parseClassId(raw.classId);
  if (!classRes.ok) return classRes;
  const rollRes = validateRoll(raw.roll);
  if (!rollRes.ok) return rollRes;

  const nameRes = validateSafeText(raw.name, "name", "শিক্ষার্থীর নাম", {
    allowEmpty: false,
    maxLength: MAX_TEXT_LENGTH,
  });
  if (!nameRes.ok) return nameRes;

  let attendance: number | undefined;
  if (raw.attendance !== undefined) {
    if (
      typeof raw.attendance !== "number" ||
      !Number.isFinite(raw.attendance) ||
      raw.attendance < 0 ||
      raw.attendance > 100 ||
      !hasAtMostTwoDecimals(raw.attendance)
    ) {
      return domainErr(
        "INVALID_ATTENDANCE_PCT",
        "উপস্থিতির হার ০ থেকে ১০০-এর মধ্যে হতে হবে",
        "attendance must be finite in [0, 100] with <= 2 decimal places",
        "attendance",
        { attendance: raw.attendance },
      );
    }
    attendance = normalizeZero(raw.attendance);
  }

  const marksRes = validateRowMarksLoose(raw.marks, "marks");
  if (!marksRes.ok) return marksRes;

  let termMarks: ValidatedStudent["termMarks"];
  if (raw.termMarks !== undefined) {
    if (!isPlainRecord(raw.termMarks) || hasForbiddenOwnKeys(raw.termMarks)) {
      return domainErr(
        "INVALID_MARK",
        "প্রান্তিক নম্বরের তথ্য সঠিক নয়",
        "termMarks must be a plain object",
        "termMarks",
      );
    }
    const tOut: { term1?: MarkMap; term2?: MarkMap; term3?: MarkMap } = {};
    for (const term of ["term1", "term2", "term3"] as const) {
      const tm = raw.termMarks[term];
      if (tm !== undefined) {
        const tmRes = validateRowMarksLoose(tm, `termMarks.${term}`);
        if (!tmRes.ok) return tmRes;
        tOut[term] = tmRes.value;
      }
    }
    termMarks = tOut;
  }

  let gender: ValidatedStudent["gender"];
  if (raw.gender !== undefined && raw.gender !== "") {
    if (typeof raw.gender !== "string" || !VALID_GENDERS.has(raw.gender)) {
      return domainErr(
        "INVALID_STUDENT",
        "লিঙ্গ নির্বাচন সঠিক নয়",
        "gender must be male, female, or other",
        "gender",
      );
    }
    gender = raw.gender as ValidatedStudent["gender"];
  }

  let dob: IsoDateString | undefined;
  if (raw.dob !== undefined && raw.dob !== "") {
    const dobRes = parseIsoDate(raw.dob, "dob");
    if (!dobRes.ok) return dobRes;
    dob = dobRes.value;
  }

  const verRes = validateOptionalVersion(raw.version);
  if (!verRes.ok) return verRes;

  return ok({
    schoolId: schoolRes.value,
    id: idRes.value,
    classId: classRes.value,
    roll: rollRes.value,
    name: nameRes.value,
    attendance,
    marks: marksRes.value,
    termMarks,
    gender,
    dob,
    version: verRes.value,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
  });
}

// ── INV-06: Attendance record & uniqueness ──────────────────────────────────

export function validateAttendanceRecord(
  raw: unknown,
  todayIso: IsoDateString = formatIsoDateLocal(),
): Result<ValidatedAttendanceRecord, DomainError> {
  if (!isPlainRecord(raw) || hasForbiddenOwnKeys(raw)) {
    return domainErr(
      "INVALID_ATTENDANCE_STATUS",
      "হাজিরার তথ্য সঠিক নয়",
      "AttendanceRecord must be a plain object",
    );
  }

  const schoolRes = parseSchoolId(raw.schoolId);
  if (!schoolRes.ok) return schoolRes;
  const studentRes = parseStudentId(raw.studentId);
  if (!studentRes.ok) return studentRes;
  const classRes = parseClassId(raw.classId);
  if (!classRes.ok) return classRes;
  const dateRes = parseIsoDate(raw.date, "date");
  if (!dateRes.ok) return dateRes;

  if (dateRes.value > todayIso) {
    return domainErr(
      "FUTURE_DATE",
      "ভবিষ্যতের তারিখে হাজিরা দেওয়া যাবে না",
      `Attendance date ${dateRes.value} cannot be in the future (today=${todayIso})`,
      "date",
      { date: dateRes.value, today: todayIso },
    );
  }

  if (
    typeof raw.status !== "string" ||
    !VALID_ATTENDANCE_STATUSES.has(raw.status as AttendanceStatus)
  ) {
    return domainErr(
      "INVALID_ATTENDANCE_STATUS",
      "হাজিরার অবস্থা অবশ্যই উপস্থিত, অনুপস্থিত বা ছুটি হতে হবে",
      `status must be present, absent, or leave (received ${String(raw.status)})`,
      "status",
      { received: raw.status },
    );
  }

  const expectedId = makeAttendanceRecordId(studentRes.value, dateRes.value);
  if (raw.id !== expectedId && !isUuid(raw.id)) {
    return domainErr(
      "DUPLICATE_ATTENDANCE",
      "প্রতি শিক্ষার্থী ও তারিখের জন্য কেবল একটি হাজিরা রেকর্ড থাকতে পারবে",
      `Attendance id must be a UUID or deterministic "${expectedId}"`,
      "id",
      { expectedId, receivedId: raw.id },
    );
  }

  if (typeof raw.updatedAt !== "string" || raw.updatedAt.trim() === "") {
    return domainErr(
      "INVALID_ATTENDANCE_STATUS",
      "হালনাগাদের সময় আবশ্যক",
      "updatedAt must be a non-empty ISO timestamp",
      "updatedAt",
    );
  }

  const verRes = validateOptionalVersion(raw.version);
  if (!verRes.ok) return verRes;

  return ok({
    id: String(raw.id),
    schoolId: schoolRes.value,
    studentId: studentRes.value,
    classId: classRes.value,
    date: dateRes.value,
    status: raw.status as AttendanceStatus,
    updatedAt: raw.updatedAt,
    version: verRes.value,
  });
}

export function validateAttendanceUniqueness(
  records: readonly { studentId: string; date: string }[],
): Result<true, DomainError> {
  const seen = new Set<string>();
  for (const r of records) {
    const key = makeAttendanceRecordId(r.studentId, r.date);
    if (seen.has(key)) {
      return domainErr(
        "DUPLICATE_ATTENDANCE",
        `শিক্ষার্থী ${r.studentId}-এর ${r.date} তারিখে একাধিক হাজিরা রেকর্ড আছে`,
        `Duplicate attendance record for (studentId=${r.studentId}, date=${r.date})`,
        "id",
        { studentId: r.studentId, date: r.date },
      );
    }
    seen.add(key);
  }
  return ok(true);
}

// ── INV-07: Grade scale row & whole-scale coverage ──────────────────────────

export function validateGradingScaleRow(
  raw: unknown,
): Result<ValidatedGradingScaleRow, DomainError> {
  if (!isPlainRecord(raw) || hasForbiddenOwnKeys(raw)) {
    return domainErr(
      "INVALID_GRADE_ROW",
      "গ্রেড স্কেল সারি সঠিক নয়",
      "GradingScaleRow must be a plain object",
    );
  }

  const schoolRes = parseSchoolId(raw.schoolId);
  if (!schoolRes.ok) return schoolRes;

  if (
    typeof raw.minPercent !== "number" ||
    !Number.isFinite(raw.minPercent) ||
    raw.minPercent < 0 ||
    raw.minPercent > 100 ||
    !hasAtMostTwoDecimals(raw.minPercent)
  ) {
    return domainErr(
      "INVALID_GRADE_ROW",
      "ন্যূনতম শতকরা নম্বর ০ থেকে ১০০-এর মধ্যে হতে হবে",
      "minPercent must be finite in [0, 100]",
      "minPercent",
      { minPercent: raw.minPercent },
    );
  }

  if (
    typeof raw.gpa !== "number" ||
    !Number.isFinite(raw.gpa) ||
    raw.gpa < 0 ||
    raw.gpa > 5 ||
    !hasAtMostTwoDecimals(raw.gpa)
  ) {
    return domainErr(
      "INVALID_GRADE_ROW",
      "GPA ০ থেকে ৫-এর মধ্যে হতে হবে",
      "gpa must be finite in [0, 5]",
      "gpa",
      { gpa: raw.gpa },
    );
  }

  if (typeof raw.grade !== "string" || raw.grade.trim() === "") {
    return domainErr(
      "INVALID_GRADE_ROW",
      "গ্রেডের নাম খালি রাখা যাবে না",
      "grade must be a non-empty string",
      "grade",
    );
  }
  if (raw.grade.trim().length > 30) {
    return domainErr(
      "INVALID_GRADE_ROW",
      "গ্রেডের নাম সর্বোচ্চ ৩০ অক্ষরের হতে পারে",
      "grade exceeds 30 chars",
      "grade",
    );
  }

  if (typeof raw.remark !== "string" || raw.remark.length > 200) {
    return domainErr(
      "INVALID_GRADE_ROW",
      "মন্তব্য সর্বোচ্চ ২০০ অক্ষরের টেক্সট হতে হবে",
      "remark must be a string <= 200 chars",
      "remark",
    );
  }

  const verRes = validateOptionalVersion(raw.version);
  if (!verRes.ok) return verRes;

  return ok({
    schoolId: schoolRes.value,
    minPercent: normalizeZero(raw.minPercent),
    gpa: normalizeZero(raw.gpa),
    grade: raw.grade.trim(),
    remark: raw.remark.trim(),
    version: verRes.value,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
  });
}

export function validateGradingScale(
  rawRows: unknown,
): Result<ValidatedGradingScaleRow[], DomainError> {
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return domainErr(
      "INVALID_GRADE_SCALE",
      "গ্রেড স্কেলে কমপক্ষে একটি ধাপ থাকতে হবে",
      "Grading scale must not be empty",
      "gradingScale",
    );
  }

  const seenPercent = new Set<number>();
  const validated: ValidatedGradingScaleRow[] = [];

  for (let i = 0; i < rawRows.length; i++) {
    const rowRes = validateGradingScaleRow(rawRows[i]);
    if (!rowRes.ok) return rowRes;
    if (seenPercent.has(rowRes.value.minPercent)) {
      return domainErr(
        "INVALID_GRADE_SCALE",
        `ডুপ্লিকেট শতকরা সীমা (${rowRes.value.minPercent}%) — গ্রেড পরিসর ওভারল্যাপ হতে পারবে না`,
        `Overlapping/duplicate minPercent=${rowRes.value.minPercent} in grading scale`,
        `gradingScale[${i}].minPercent`,
        { minPercent: rowRes.value.minPercent },
      );
    }
    seenPercent.add(rowRes.value.minPercent);
    validated.push(rowRes.value);
  }

  const sorted = [...validated].sort((a, b) => a.minPercent - b.minPercent);
  // Contiguous coverage of [0, 100]: VLOOKUP floor lookup covers all x in [0, 100]
  // without gaps iff sorted[0].minPercent === 0 and all minPercents are strictly increasing
  // within [0, 100].
  const lowest = sorted[0];
  if (!lowest || lowest.minPercent !== 0) {
    return domainErr(
      "INVALID_GRADE_SCALE",
      "গ্রেড স্কেল অবশ্যই ০% থেকে শুরু হতে হবে (০–১০০ সম্পূর্ণ পরিসর থাকতে হবে)",
      `Grading scale must start at minPercent=0 to cover [0, 100], starts at ${lowest?.minPercent}`,
      "gradingScale",
      { lowestMinPercent: lowest?.minPercent },
    );
  }

  return ok(sorted);
}

// ── INV-08: Term weights ────────────────────────────────────────────────────

export function validateTermWeights(
  raw: unknown,
): Result<TermWeights, DomainError> {
  if (!isPlainRecord(raw) || hasForbiddenOwnKeys(raw)) {
    return domainErr(
      "INVALID_TERM_WEIGHTS",
      "প্রান্তিকের গুরুত্ব (Term weights) অবজেক্ট হতে হবে",
      "termWeights must be a plain object",
      "termWeights",
    );
  }
  const fields = ["term1", "term2", "term3"] as const;
  for (const f of fields) {
    const v = raw[f];
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 100) {
      return domainErr(
        "INVALID_TERM_WEIGHTS",
        `${f}-এর মান ০ থেকে ১০০-এর মধ্যে হতে হবে`,
        `termWeights.${f} must be a finite number in [0, 100]`,
        `termWeights.${f}`,
        { value: v },
      );
    }
  }
  const term1 = raw.term1 as number;
  const term2 = raw.term2 as number;
  const term3 = raw.term3 as number;
  const sum = term1 + term2 + term3;
  if (Math.abs(sum - 100) > 1e-6) {
    return domainErr(
      "INVALID_TERM_WEIGHTS",
      `তিন প্রান্তিকের গুরুত্বের যোগফল ১০০% হতে হবে (বর্তমান: ${Math.round(sum * 100) / 100}%)`,
      `termWeights must sum to 100, got ${sum}`,
      "termWeights",
      { term1, term2, term3, sum },
    );
  }
  return ok({
    term1: normalizeZero(term1),
    term2: normalizeZero(term2),
    term3: normalizeZero(term3),
  });
}

// ── INV-09: FLN rubric scores & record ──────────────────────────────────────

export function validateFlnScores(
  subject: unknown,
  rawScores: unknown,
  opts: { requireAtLeastOne?: boolean } = {},
): Result<MarkMap, DomainError> {
  if (typeof subject !== "string" || !VALID_FLN_SUBJECT_SET.has(subject)) {
    return domainErr(
      "INVALID_FLN_SUBJECT",
      "FLN বিষয় অবশ্যই bangla, math বা english হতে হবে",
      `Invalid FLN subject "${String(subject)}"`,
      "subject",
    );
  }
  if (!isPlainRecord(rawScores) || hasForbiddenOwnKeys(rawScores)) {
    return domainErr(
      "INVALID_FLN_SCORE",
      "FLN স্কোর সঠিক ফরম্যাটে নেই",
      "scores must be a plain object",
      "scores",
    );
  }

  const skillMap = getFlnSkillMap(subject as FLNSubject);
  const cleaned: Record<string, MarkValue> = {};
  let hasNonNull = false;

  for (const [key, val] of Object.entries(rawScores)) {
    if (FORBIDDEN_KEYS.has(key)) {
      return domainErr(
        "INVALID_FLN_SCORE",
        `অননুমোদিত FLN দক্ষতা কী: ${key}`,
        `Forbidden FLN skill key "${key}"`,
        `scores.${key}`,
      );
    }
    const def = skillMap.get(key);
    if (!def) {
      return domainErr(
        "INVALID_FLN_SCORE",
        `${subject} বিষয়ে অজানা দক্ষতা কী: ${key}`,
        `Unknown FLN skill key "${key}" for subject "${subject}"`,
        `scores.${key}`,
        { subject, key },
      );
    }
    const res = validateMarkValue(val, def.maxScore, def.label);
    if (!res.ok) {
      return domainErr(
        "INVALID_FLN_SCORE",
        res.error.messageBn,
        `FLN score "${key}": ${res.error.messageEn}`,
        `scores.${key}`,
        res.error.details,
      );
    }
    if (res.value !== null) hasNonNull = true;
    cleaned[key] = res.value;
  }

  if (opts.requireAtLeastOne && !hasNonNull) {
    return domainErr(
      "INVALID_FLN_SCORE",
      "কমপক্ষে একটি দক্ষতার স্কোর দিন",
      "At least one FLN skill score must be entered",
      "scores",
    );
  }

  return ok(cleaned);
}

export function validateFlnPhaseRecord(
  raw: unknown,
): Result<ValidatedFLNPhaseRecord, DomainError> {
  if (!isPlainRecord(raw) || hasForbiddenOwnKeys(raw)) {
    return domainErr(
      "INVALID_FLN_SCORE",
      "FLN রেকর্ড সঠিক নয়",
      "FLNPhaseRecord must be a plain object",
    );
  }

  const schoolRes = parseSchoolId(raw.schoolId);
  if (!schoolRes.ok) return schoolRes;
  const studentRes = parseStudentId(raw.studentId);
  if (!studentRes.ok) return studentRes;
  const classRes = parseClassId(raw.classId);
  if (!classRes.ok) return classRes;
  const rollRes = validateRoll(raw.roll);
  if (!rollRes.ok) return rollRes;

  if (typeof raw.phase !== "string" || !VALID_FLN_PHASE_SET.has(raw.phase)) {
    return domainErr(
      "INVALID_FLN_PHASE",
      "FLN ধাপ অবশ্যই baseline, midline বা endline হতে হবে",
      `Invalid FLN phase "${String(raw.phase)}"`,
      "phase",
    );
  }

  if (
    typeof raw.subject !== "string" ||
    !VALID_FLN_SUBJECT_SET.has(raw.subject)
  ) {
    return domainErr(
      "INVALID_FLN_SUBJECT",
      "FLN বিষয় অবশ্যই bangla, math বা english হতে হবে",
      `Invalid FLN subject "${String(raw.subject)}"`,
      "subject",
    );
  }

  const expectedCanonical = makeFlnPhaseRecordId(
    classRes.value,
    rollRes.value,
    raw.phase,
    raw.subject,
  );
  const expectedByStudent = `${studentRes.value}_${raw.phase}_${raw.subject}`;
  if (
    raw.id !== expectedCanonical &&
    raw.id !== expectedByStudent &&
    !isUuid(raw.id)
  ) {
    return domainErr(
      "INVALID_ID",
      "FLN রেকর্ডের আইডি সঠিক ফরম্যাটে নেই",
      `FLN id must be a UUID or "${expectedCanonical}" (got "${String(raw.id)}")`,
      "id",
      { expectedCanonical, receivedId: raw.id },
    );
  }

  const scoresRes = validateFlnScores(raw.subject, raw.scores);
  if (!scoresRes.ok) return scoresRes;

  const verRes = validateOptionalVersion(raw.version);
  if (!verRes.ok) return verRes;

  return ok({
    id: String(raw.id),
    schoolId: schoolRes.value,
    studentId: studentRes.value,
    classId: classRes.value,
    roll: rollRes.value,
    phase: raw.phase as FLNPhase,
    subject: raw.subject as FLNSubject,
    scores: scoresRes.value,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
    version: verRes.value,
  });
}

// ── INV-11: MTR, School, User, Snapshot ─────────────────────────────────────

export function validateMtrRecord(
  raw: unknown,
): Result<ValidatedMTRRecord, DomainError> {
  if (!isPlainRecord(raw) || hasForbiddenOwnKeys(raw)) {
    return domainErr(
      "INVALID_MTR_RECORD",
      "MTR রেকর্ড সঠিক নয়",
      "MTRRecord must be a plain object",
    );
  }
  const schoolRes = parseSchoolId(raw.schoolId);
  if (!schoolRes.ok) return schoolRes;
  const studentRes = parseStudentId(raw.studentId);
  if (!studentRes.ok) return studentRes;
  const classRes = parseClassId(raw.classId);
  if (!classRes.ok) return classRes;
  const rollRes = validateRoll(raw.roll);
  if (!rollRes.ok) return rollRes;

  if (typeof raw.id !== "string" || raw.id.trim() === "") {
    return domainErr(
      "INVALID_ID",
      "MTR রেকর্ডের আইডি আবশ্যক",
      "MTRRecord.id must be a non-empty string",
      "id",
    );
  }

  for (const field of [
    "banglaReading",
    "mathFourRules",
    "englishReading",
  ] as const) {
    const val = raw[field];
    if (
      typeof val !== "string" ||
      !VALID_MTR_STATUSES.has(val as MTRSkillStatus)
    ) {
      return domainErr(
        "INVALID_MTR_RECORD",
        `${field} অবশ্যই yes, no বা unassessed হতে হবে`,
        `MTR ${field} must be yes, no, or unassessed`,
        field,
        { received: val },
      );
    }
  }

  let phase: FLNPhase | undefined;
  if (raw.phase !== undefined) {
    if (typeof raw.phase !== "string" || !VALID_FLN_PHASE_SET.has(raw.phase)) {
      return domainErr(
        "INVALID_MTR_RECORD",
        "MTR ধাপ অবশ্যই baseline, midline বা endline হতে হবে",
        `Invalid MTR phase "${String(raw.phase)}"`,
        "phase",
      );
    }
    phase = raw.phase as FLNPhase;
  }

  const verRes = validateOptionalVersion(raw.version);
  if (!verRes.ok) return verRes;

  return ok({
    schoolId: schoolRes.value,
    id: raw.id.trim(),
    studentId: studentRes.value,
    classId: classRes.value,
    roll: rollRes.value,
    banglaReading: raw.banglaReading as MTRSkillStatus,
    mathFourRules: raw.mathFourRules as MTRSkillStatus,
    englishReading: raw.englishReading as MTRSkillStatus,
    phase,
    version: verRes.value,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
  });
}

export function validateSchoolRecord(
  raw: unknown,
): Result<ValidatedSchool, DomainError> {
  if (!isPlainRecord(raw) || hasForbiddenOwnKeys(raw)) {
    return domainErr(
      "INVALID_SCHOOL",
      "বিদ্যালয়ের তথ্য সঠিক নয়",
      "School must be a plain object",
    );
  }
  const idRes = parseSchoolId(raw.id);
  if (!idRes.ok) return idRes;
  const nameRes = validateSafeText(raw.name, "name", "বিদ্যালয়ের নাম", {
    allowEmpty: true,
    maxLength: MAX_TEXT_LENGTH,
  });
  if (!nameRes.ok) {
    return domainErr(
      "INVALID_SCHOOL",
      nameRes.error.messageBn,
      nameRes.error.messageEn,
      "name",
    );
  }

  for (const field of [
    "village",
    "postOffice",
    "upazila",
    "district",
  ] as const) {
    if (typeof raw[field] !== "string" || raw[field].length > MAX_TEXT_LENGTH) {
      return domainErr(
        "INVALID_SCHOOL",
        `${field} অবশ্যই বৈধ টেক্সট হতে হবে`,
        `School.${field} must be a string <= ${MAX_TEXT_LENGTH} chars`,
        field,
      );
    }
  }

  let termWeights: TermWeights | undefined;
  if (raw.termWeights !== undefined) {
    const twRes = validateTermWeights(raw.termWeights);
    if (!twRes.ok) return twRes;
    termWeights = twRes.value;
  }

  let atRiskCutoff: number | undefined;
  if (raw.atRiskCutoff !== undefined) {
    if (
      typeof raw.atRiskCutoff !== "number" ||
      !Number.isFinite(raw.atRiskCutoff) ||
      raw.atRiskCutoff < 0 ||
      raw.atRiskCutoff > 100
    ) {
      return domainErr(
        "INVALID_SCHOOL",
        "ঝুঁকিপূর্ণ সীমা ০ থেকে ১০০-এর মধ্যে হতে হবে",
        "atRiskCutoff must be finite in [0, 100]",
        "atRiskCutoff",
      );
    }
    atRiskCutoff = raw.atRiskCutoff;
  }

  let onTrackCutoff: number | undefined;
  if (raw.onTrackCutoff !== undefined) {
    if (
      typeof raw.onTrackCutoff !== "number" ||
      !Number.isFinite(raw.onTrackCutoff) ||
      raw.onTrackCutoff < 0 ||
      raw.onTrackCutoff > 100
    ) {
      return domainErr(
        "INVALID_SCHOOL",
        "ভালো ফলাফলের সীমা ০ থেকে ১০০-এর মধ্যে হতে হবে",
        "onTrackCutoff must be finite in [0, 100]",
        "onTrackCutoff",
      );
    }
    onTrackCutoff = raw.onTrackCutoff;
  }

  if (
    atRiskCutoff !== undefined &&
    onTrackCutoff !== undefined &&
    atRiskCutoff > onTrackCutoff
  ) {
    return domainErr(
      "INVALID_SCHOOL",
      "ঝুঁকিপূর্ণ সীমা ভালো ফলাফলের সীমার চেয়ে বেশি হতে পারবে না",
      `atRiskCutoff (${atRiskCutoff}) cannot exceed onTrackCutoff (${onTrackCutoff})`,
      "atRiskCutoff",
    );
  }

  let logoUrl: string | undefined;
  if (raw.logoUrl !== undefined && raw.logoUrl !== "") {
    if (
      typeof raw.logoUrl !== "string" ||
      raw.logoUrl.length > MAX_LOGO_DATA_URL_LENGTH ||
      !/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/.test(
        raw.logoUrl,
      )
    ) {
      return domainErr(
        "INVALID_SCHOOL",
        "লোগো অবশ্যই নিরাপদ ইমেজ Data URL হতে হবে",
        "logoUrl must be a base64 image Data URL within size limit",
        "logoUrl",
      );
    }
    logoUrl = raw.logoUrl;
  }

  const verRes = validateOptionalVersion(raw.version);
  if (!verRes.ok) return verRes;

  return ok({
    id: idRes.value,
    name: nameRes.value,
    village: (raw.village as string).trim(),
    postOffice: (raw.postOffice as string).trim(),
    upazila: (raw.upazila as string).trim(),
    district: (raw.district as string).trim(),
    termWeights,
    atRiskCutoff,
    onTrackCutoff,
    logoUrl,
    version: verRes.value,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : undefined,
  });
}

export function validateUserRecord(
  raw: unknown,
): Result<ValidatedUser, DomainError> {
  if (!isPlainRecord(raw) || hasForbiddenOwnKeys(raw)) {
    return domainErr(
      "INVALID_USER",
      "ব্যবহারকারীর তথ্য সঠিক নয়",
      "LocalUser must be a plain object",
    );
  }

  const idRes = parseUserId(raw.id);
  if (!idRes.ok) return idRes;
  const schoolRes = parseSchoolId(raw.schoolId);
  if (!schoolRes.ok) return schoolRes;

  if (
    typeof raw.email !== "string" ||
    raw.email.trim() === "" ||
    !raw.email.includes("@") ||
    raw.email !== raw.email.toLowerCase()
  ) {
    return domainErr(
      "INVALID_USER",
      "ইমেইল ছোট হাতের অক্ষরে সঠিক ফরম্যাটে হতে হবে",
      "email must be non-empty lowercase email address",
      "email",
    );
  }

  const nameRes = validateSafeText(raw.fullName, "fullName", "পূর্ণ নাম", {
    allowEmpty: false,
    maxLength: MAX_TEXT_LENGTH,
  });
  if (!nameRes.ok) {
    return domainErr(
      "INVALID_USER",
      nameRes.error.messageBn,
      nameRes.error.messageEn,
      "fullName",
    );
  }

  if (typeof raw.passwordHash !== "string" || raw.passwordHash === "") {
    return domainErr(
      "INVALID_USER",
      "পাসওয়ার্ড হ্যাশ আবশ্যক",
      "passwordHash must be a non-empty string",
      "passwordHash",
    );
  }

  if (typeof raw.role !== "string" || !VALID_ROLES.has(raw.role as UserRole)) {
    return domainErr(
      "INVALID_USER",
      "ভূমিকা অবশ্যই admin, head_teacher, teacher বা viewer হতে হবে",
      `role must be admin, head_teacher, teacher, or viewer (received ${String(raw.role)})`,
      "role",
    );
  }

  let assignedClassIds: ClassId[] | "all" | undefined;
  if (raw.assignedClassIds !== undefined) {
    if (raw.assignedClassIds === "all") {
      assignedClassIds = "all";
    } else if (Array.isArray(raw.assignedClassIds)) {
      const parsedIds: ClassId[] = [];
      for (const cid of raw.assignedClassIds) {
        const cRes = parseClassId(cid);
        if (!cRes.ok) {
          return domainErr(
            "INVALID_USER",
            "বরাদ্দকৃত শ্রেণির আইডি সঠিক নয়",
            "assignedClassIds contains invalid classId",
            "assignedClassIds",
          );
        }
        if (!parsedIds.includes(cRes.value)) parsedIds.push(cRes.value);
      }
      assignedClassIds = parsedIds;
    } else {
      return domainErr(
        "INVALID_USER",
        "বরাদ্দকৃত শ্রেণির তালিকা সঠিক নয়",
        'assignedClassIds must be "all" or an array of classIds',
        "assignedClassIds",
      );
    }
  }

  if (
    typeof raw.createdAt !== "string" ||
    raw.createdAt === "" ||
    typeof raw.updatedAt !== "string" ||
    raw.updatedAt === ""
  ) {
    return domainErr(
      "INVALID_USER",
      "তৈরি ও হালনাগাদের সময় আবশ্যক",
      "createdAt and updatedAt are required",
      "createdAt",
    );
  }

  const verRes = validateOptionalVersion(raw.version);
  if (!verRes.ok) return verRes;

  return ok({
    id: idRes.value,
    email: raw.email.trim(),
    fullName: nameRes.value,
    passwordHash: raw.passwordHash,
    role: raw.role as UserRole,
    approved: typeof raw.approved === "boolean" ? raw.approved : undefined,
    assignedClassIds,
    schoolId: schoolRes.value,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
    passwordChangedAt:
      typeof raw.passwordChangedAt === "string"
        ? raw.passwordChangedAt
        : undefined,
    version: verRes.value,
  });
}

export function validateSnapshotRecord(
  raw: unknown,
): Result<ValidatedSnapshot, DomainError> {
  if (!isPlainRecord(raw) || hasForbiddenOwnKeys(raw)) {
    return domainErr(
      "INVALID_SNAPSHOT",
      "স্ন্যাপশট রেকর্ড সঠিক নয়",
      "Snapshot must be a plain object",
    );
  }
  const schoolRes = parseSchoolId(raw.schoolId);
  if (!schoolRes.ok) return schoolRes;

  if (typeof raw.createdAt !== "string" || raw.createdAt.trim() === "") {
    return domainErr(
      "INVALID_SNAPSHOT",
      "স্ন্যাপশট তৈরির সময় আবশ্যক",
      "Snapshot.createdAt is required",
      "createdAt",
    );
  }
  if (typeof raw.reason !== "string" || raw.reason.trim() === "") {
    return domainErr(
      "INVALID_SNAPSHOT",
      "স্ন্যাপশটের কারণ আবশ্যক",
      "Snapshot.reason is required",
      "reason",
    );
  }
  if (typeof raw.json !== "string" || raw.json.trim() === "") {
    return domainErr(
      "INVALID_SNAPSHOT",
      "স্ন্যাপশটের ডেটা খালি হতে পারবে না",
      "Snapshot.json must be non-empty",
      "json",
    );
  }
  return ok({
    id: typeof raw.id === "number" ? raw.id : undefined,
    schoolId: schoolRes.value,
    createdAt: raw.createdAt,
    reason: raw.reason.trim(),
    json: raw.json,
  });
}

export interface ValidatedAuditLog {
  readonly id?: number | undefined;
  readonly schoolId: SchoolId;
  readonly actorId: string;
  readonly actorRole: UserRole;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId?: string | undefined;
  readonly classId?: number | undefined;
  readonly beforeHash: string;
  readonly afterHash: string;
  readonly timestamp: string;
}

export function validateAuditLogRecord(
  raw: unknown,
): Result<ValidatedAuditLog, DomainError> {
  if (!isPlainRecord(raw) || hasForbiddenOwnKeys(raw)) {
    return domainErr(
      "INVALID_ID",
      "অডিট লগ রেকর্ড সঠিক নয়",
      "AuditLog must be a plain object",
    );
  }
  const schoolRes = parseSchoolId(raw.schoolId);
  if (!schoolRes.ok) return schoolRes;
  const actorRes = parseUserId(raw.actorId);
  if (!actorRes.ok) return actorRes;
  if (
    typeof raw.actorRole !== "string" ||
    !VALID_ROLES.has(raw.actorRole as UserRole)
  ) {
    return domainErr(
      "INVALID_USER",
      "অডিট লগে সঠিক ভূমিকা থাকতে হবে",
      `Invalid actorRole "${String(raw.actorRole)}"`,
      "actorRole",
    );
  }
  if (typeof raw.action !== "string" || raw.action.trim() === "") {
    return domainErr(
      "INVALID_ID",
      "অডিট লগে action আবশ্যক",
      "AuditLog.action must be non-empty",
      "action",
    );
  }
  if (typeof raw.resourceType !== "string" || raw.resourceType.trim() === "") {
    return domainErr(
      "INVALID_ID",
      "অডিট লগে resourceType আবশ্যক",
      "AuditLog.resourceType must be non-empty",
      "resourceType",
    );
  }
  if (
    typeof raw.beforeHash !== "string" ||
    raw.beforeHash.trim() === "" ||
    typeof raw.afterHash !== "string" ||
    raw.afterHash.trim() === ""
  ) {
    return domainErr(
      "INVALID_ID",
      "অডিট লগে beforeHash ও afterHash আবশ্যক",
      "AuditLog beforeHash and afterHash are required",
      "beforeHash",
    );
  }
  if (typeof raw.timestamp !== "string" || raw.timestamp.trim() === "") {
    return domainErr(
      "INVALID_ID",
      "অডিট লগে সময় আবশ্যক",
      "AuditLog.timestamp is required",
      "timestamp",
    );
  }

  return ok({
    id: typeof raw.id === "number" ? raw.id : undefined,
    schoolId: schoolRes.value,
    actorId: actorRes.value,
    actorRole: raw.actorRole as UserRole,
    action: raw.action.trim(),
    resourceType: raw.resourceType.trim(),
    resourceId: typeof raw.resourceId === "string" ? raw.resourceId : undefined,
    classId: typeof raw.classId === "number" ? raw.classId : undefined,
    beforeHash: raw.beforeHash.trim(),
    afterHash: raw.afterHash.trim(),
    timestamp: raw.timestamp,
  });
}

export interface ValidatedImportJob {
  readonly id: string;
  readonly schoolId: SchoolId;
  readonly actorId: string;
  readonly status: "in_progress" | "completed" | "failed";
  readonly totalItems: number;
  readonly processedCount: number;
  readonly chunkSize: number;
  readonly nextChunkIndex: number;
  readonly payloadHash: string;
  readonly errorMessage?: string | undefined;
  readonly createdAt: string;
  readonly updatedAt: string;
}

const VALID_IMPORT_JOB_STATUSES = new Set([
  "in_progress",
  "completed",
  "failed",
]);

export function validateImportJobRecord(
  raw: unknown,
): Result<ValidatedImportJob, DomainError> {
  if (!isPlainRecord(raw) || hasForbiddenOwnKeys(raw)) {
    return domainErr(
      "INVALID_ID",
      "ইমপোর্ট কাজের রেকর্ড সঠিক নয়",
      "ImportJob must be a plain object",
    );
  }
  const schoolRes = parseSchoolId(raw.schoolId);
  if (!schoolRes.ok) return schoolRes;
  const actorRes = parseUserId(raw.actorId);
  if (!actorRes.ok) return actorRes;
  if (typeof raw.id !== "string" || raw.id.trim() === "") {
    return domainErr(
      "INVALID_ID",
      "ইমপোর্ট কাজের আইডি আবশ্যক",
      "ImportJob.id must be non-empty",
      "id",
    );
  }
  if (
    typeof raw.status !== "string" ||
    !VALID_IMPORT_JOB_STATUSES.has(raw.status)
  ) {
    return domainErr(
      "INVALID_ID",
      "ইমপোর্ট কাজের অবস্থা সঠিক নয়",
      `Invalid ImportJob status "${String(raw.status)}"`,
      "status",
    );
  }
  for (const field of [
    "totalItems",
    "processedCount",
    "chunkSize",
    "nextChunkIndex",
  ] as const) {
    const val = raw[field];
    if (typeof val !== "number" || !Number.isInteger(val) || val < 0) {
      return domainErr(
        "INVALID_ID",
        `ইমপোর্ট কাজের ${field} সঠিক নয়`,
        `ImportJob.${field} must be a non-negative integer`,
        field,
      );
    }
  }
  if ((raw.chunkSize as number) < 1) {
    return domainErr(
      "INVALID_ID",
      "chunkSize কমপক্ষে ১ হতে হবে",
      "ImportJob.chunkSize must be >= 1",
      "chunkSize",
    );
  }
  if (typeof raw.payloadHash !== "string" || raw.payloadHash.trim() === "") {
    return domainErr(
      "INVALID_ID",
      "payloadHash আবশ্যক",
      "ImportJob.payloadHash must be non-empty",
      "payloadHash",
    );
  }
  if (
    typeof raw.createdAt !== "string" ||
    raw.createdAt.trim() === "" ||
    typeof raw.updatedAt !== "string" ||
    raw.updatedAt.trim() === ""
  ) {
    return domainErr(
      "INVALID_ID",
      "createdAt ও updatedAt আবশ্যক",
      "ImportJob timestamps are required",
      "updatedAt",
    );
  }
  return ok({
    id: raw.id.trim(),
    schoolId: schoolRes.value,
    actorId: actorRes.value,
    status: raw.status as ValidatedImportJob["status"],
    totalItems: raw.totalItems as number,
    processedCount: raw.processedCount as number,
    chunkSize: raw.chunkSize as number,
    nextChunkIndex: raw.nextChunkIndex as number,
    payloadHash: raw.payloadHash.trim(),
    errorMessage:
      typeof raw.errorMessage === "string" ? raw.errorMessage : undefined,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  });
}

export interface ValidatedProcessedOp {
  readonly opId: string;
  readonly schoolId: SchoolId;
  readonly actorId: string;
  readonly operation: string;
  readonly payloadHash: string;
  readonly resultJson: string;
  readonly createdAt: string;
  readonly expiresAt: number;
}

export function validateProcessedOpRecord(
  raw: unknown,
): Result<ValidatedProcessedOp, DomainError> {
  if (!isPlainRecord(raw) || hasForbiddenOwnKeys(raw)) {
    return domainErr(
      "INVALID_ID",
      "ProcessedOp রেকর্ড সঠিক নয়",
      "ProcessedOp must be a plain object",
    );
  }
  if (typeof raw.opId !== "string" || raw.opId.trim() === "") {
    return domainErr(
      "INVALID_ID",
      "opId আবশ্যক",
      "ProcessedOp.opId is required",
      "opId",
    );
  }
  const schoolRes = parseSchoolId(raw.schoolId);
  if (!schoolRes.ok) return schoolRes;
  const actorRes = parseUserId(raw.actorId);
  if (!actorRes.ok) return actorRes;
  if (typeof raw.operation !== "string" || raw.operation.trim() === "") {
    return domainErr(
      "INVALID_ID",
      "operation আবশ্যক",
      "ProcessedOp.operation is required",
      "operation",
    );
  }
  if (typeof raw.payloadHash !== "string" || raw.payloadHash.trim() === "") {
    return domainErr(
      "INVALID_ID",
      "payloadHash আবশ্যক",
      "ProcessedOp.payloadHash is required",
      "payloadHash",
    );
  }
  if (typeof raw.resultJson !== "string") {
    return domainErr(
      "INVALID_ID",
      "resultJson অবশ্যই স্ট্রিং হতে হবে",
      "ProcessedOp.resultJson must be a string",
      "resultJson",
    );
  }
  if (typeof raw.createdAt !== "string" || raw.createdAt.trim() === "") {
    return domainErr(
      "INVALID_ID",
      "createdAt আবশ্যক",
      "ProcessedOp.createdAt is required",
      "createdAt",
    );
  }
  if (
    typeof raw.expiresAt !== "number" ||
    !Number.isFinite(raw.expiresAt) ||
    raw.expiresAt <= 0
  ) {
    return domainErr(
      "INVALID_ID",
      "expiresAt সঠিক সময় হতে হবে",
      "ProcessedOp.expiresAt must be a positive timestamp",
      "expiresAt",
    );
  }
  return ok({
    opId: raw.opId.trim(),
    schoolId: schoolRes.value,
    actorId: actorRes.value,
    operation: raw.operation.trim(),
    payloadHash: raw.payloadHash.trim(),
    resultJson: raw.resultJson,
    createdAt: raw.createdAt,
    expiresAt: raw.expiresAt,
  });
}

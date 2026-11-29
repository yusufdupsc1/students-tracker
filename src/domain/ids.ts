/**
 * Branded domain identifier types and smart constructors.
 * Makes illegal ID states and cross-entity ID mixups unrepresentable at compile time.
 */

import { domainErr, ok, type DomainError, type Result } from "./result";

declare const __brand: unique symbol;

export type Brand<T, Name extends string> = T & { readonly [__brand]: Name };

export type SchoolId = Brand<string, "SchoolId">;
export type ClassId = Brand<number, "ClassId">;
export type StudentId = Brand<string, "StudentId">;
export type SubjectId = Brand<string, "SubjectId">;
export type UserId = Brand<string, "UserId">;
export type IsoDateString = Brand<string, "IsoDateString">;

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseNonEmptyId<Name extends string>(
  raw: unknown,
  field: string,
  maxLength: number,
  labelBn: string,
  code: DomainError["code"] = "INVALID_ID",
): Result<Brand<string, Name>, DomainError> {
  if (typeof raw !== "string") {
    return domainErr(
      code,
      `${labelBn} অবশ্যই টেক্সট হতে হবে`,
      `${field} must be a non-empty string`,
      field,
      { received: raw },
    );
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return domainErr(
      code,
      `${labelBn} খালি রাখা যাবে না`,
      `${field} must not be empty`,
      field,
      { received: raw },
    );
  }
  if (trimmed !== raw) {
    return domainErr(
      code,
      `${labelBn}-এ শুরু বা শেষে ফাঁকা জায়গা থাকতে পারবে না`,
      `${field} must not have leading or trailing whitespace`,
      field,
      { received: raw },
    );
  }
  if (trimmed.length > maxLength) {
    return domainErr(
      code,
      `${labelBn} সর্বোচ্চ ${maxLength} অক্ষরের হতে পারে`,
      `${field} exceeds max length of ${maxLength}`,
      field,
      { length: trimmed.length },
    );
  }
  if (FORBIDDEN_KEYS.has(trimmed)) {
    return domainErr(
      code,
      `অনুমোদিত নয় এমন ${labelBn}`,
      `${field} contains forbidden identifier "${trimmed}"`,
      field,
    );
  }
  return ok(trimmed as Brand<string, Name>);
}

export function parseSchoolId(raw: unknown): Result<SchoolId, DomainError> {
  if (raw == null || (typeof raw === "string" && raw.trim() === "")) {
    return domainErr(
      "MISSING_SCHOOL_ID",
      "বিদ্যালয়ের আইডি (schoolId) আবশ্যক",
      "schoolId is required on every domain row",
      "schoolId",
      { received: raw },
    );
  }
  return parseNonEmptyId<"SchoolId">(
    raw,
    "schoolId",
    120,
    "বিদ্যালয়ের আইডি",
    "MISSING_SCHOOL_ID",
  );
}

export function parseClassId(raw: unknown): Result<ClassId, DomainError> {
  if (
    typeof raw !== "number" ||
    !Number.isFinite(raw) ||
    !Number.isInteger(raw) ||
    raw < 1 ||
    raw > 12
  ) {
    return domainErr(
      "INVALID_CLASS",
      "শ্রেণির আইডি ১ থেকে ১২-এর মধ্যে পূর্ণসংখ্যা হতে হবে",
      "classId must be an integer between 1 and 12",
      "classId",
      { received: raw },
    );
  }
  return ok(raw as ClassId);
}

export function parseStudentId(raw: unknown): Result<StudentId, DomainError> {
  return parseNonEmptyId<"StudentId">(
    raw,
    "studentId",
    120,
    "শিক্ষার্থীর আইডি",
    "INVALID_ID",
  );
}

export function parseSubjectId(raw: unknown): Result<SubjectId, DomainError> {
  return parseNonEmptyId<"SubjectId">(
    raw,
    "subject.id",
    80,
    "বিষয়ের আইডি",
    "INVALID_SUBJECT",
  );
}

export function parseUserId(raw: unknown): Result<UserId, DomainError> {
  return parseNonEmptyId<"UserId">(
    raw,
    "user.id",
    120,
    "ব্যবহারকারীর আইডি",
    "INVALID_ID",
  );
}

export function parseIsoDate(
  raw: unknown,
  field = "date",
): Result<IsoDateString, DomainError> {
  if (typeof raw !== "string") {
    return domainErr(
      "INVALID_DATE",
      "সঠিক তারিখ (YYYY-MM-DD) দিন",
      `${field} must be a YYYY-MM-DD string`,
      field,
      { received: raw },
    );
  }
  const m = ISO_DATE_RE.exec(raw);
  if (!m) {
    return domainErr(
      "INVALID_DATE",
      "সঠিক তারিখ (YYYY-MM-DD) দিন",
      `${field} must match YYYY-MM-DD`,
      field,
      { received: raw },
    );
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return domainErr(
      "INVALID_DATE",
      "সঠিক তারিখ (YYYY-MM-DD) দিন",
      `${field} has out-of-range month or day`,
      field,
      { received: raw },
    );
  }
  // Strict calendar verification (rejects Feb 29 non-leap, Apr 31, etc.)
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return domainErr(
      "INVALID_DATE",
      "অবৈধ ক্যালেন্ডার তারিখ",
      `${field} is not a valid calendar date`,
      field,
      { received: raw },
    );
  }
  return ok(raw as IsoDateString);
}

export function formatIsoDateLocal(now: Date = new Date()): IsoDateString {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}` as IsoDateString;
}

export function makeCanonicalStudentId(
  classId: ClassId,
  roll: number,
): StudentId {
  return `${classId}_${roll}` as StudentId;
}

export function makeAttendanceRecordId(
  studentId: StudentId | string,
  date: IsoDateString | string,
): string {
  return `${studentId}_${date}`;
}

export function makeFlnPhaseRecordId(
  classId: number,
  roll: number,
  phase: string,
  subject: string,
): string {
  return `${classId}_${roll}_${phase}_${subject}`;
}

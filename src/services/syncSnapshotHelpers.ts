/**
 * Pure canonicalization and field-diff helpers extracted from syncService
 * to keep snapshot comparison deterministic and independently testable.
 */

export function canonicalizeSyncValue(val: unknown): unknown {
  if (val === undefined || val === null || val === "") return null;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (typeof val === "boolean" || typeof val === "string") return val;
  if (Array.isArray(val)) return val.map(canonicalizeSyncValue);
  if (typeof val === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(val as Record<string, unknown>).sort()) {
      const v = canonicalizeSyncValue((val as Record<string, unknown>)[k]);
      if (v !== null) out[k] = v;
    }
    return Object.keys(out).length === 0 ? null : out;
  }
  return val;
}

export function recordsMatchFields(
  local: Record<string, unknown>,
  remote: Record<string, unknown> | undefined,
  fields: readonly string[],
): boolean {
  if (!remote || remote.deletedAt) return false;
  for (const f of fields) {
    const lv = canonicalizeSyncValue(local[f]);
    const rv = canonicalizeSyncValue(remote[f]);
    if (JSON.stringify(lv) !== JSON.stringify(rv)) return false;
  }
  return true;
}

export const SCHOOL_DIFF_FIELDS = [
  "name",
  "village",
  "postOffice",
  "upazila",
  "district",
  "headTeacherName",
  "eiin",
  "academicYear",
  "termWeights",
  "atRiskCutoff",
  "onTrackCutoff",
  "logoUrl",
  "headTeacherSignatureUrl",
  "schoolSealUrl",
] as const;

export const STUDENT_DIFF_FIELDS = [
  "classId",
  "roll",
  "name",
  "guardian",
  "fatherName",
  "motherName",
  "phone",
  "village",
  "attendance",
  "marks",
  "termMarks",
  "gender",
  "dob",
  "bloodGroup",
  "photoUrl",
  "specialNeeds",
  "religion",
] as const;

export const ATTENDANCE_DIFF_FIELDS = [
  "studentId",
  "classId",
  "date",
  "status",
] as const;

export const FLN_DIFF_FIELDS = [
  "studentId",
  "classId",
  "roll",
  "phase",
  "subject",
  "scores",
] as const;

export const MTR_DIFF_FIELDS = [
  "studentId",
  "classId",
  "roll",
  "phase",
  "banglaReading",
  "banglaWriting",
  "englishReading",
  "englishWriting",
  "mathFourRules",
] as const;

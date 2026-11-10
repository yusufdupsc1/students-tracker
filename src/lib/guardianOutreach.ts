import type { Student, TermKey } from "../types";
import { getTermLabel } from "./dashboardTermAnalytics";
import { toBn } from "./numerals";
import { validateBdPhone, type PhoneValidationResult } from "./phone";

/**
 * Resolves a student's best guardian contact phone, preferring `guardianPhone`
 * (dedicated guardian SMS/WhatsApp field) and falling back to `phone`.
 */
export function resolveStudentPhone(
  student: Pick<Student, "guardianPhone" | "phone">,
): PhoneValidationResult {
  const primary = student.guardianPhone?.trim() ?? "";
  if (primary) {
    const primaryVal = validateBdPhone(primary);
    if (primaryVal.valid) return primaryVal;
  }
  const fallback = student.phone?.trim() ?? "";
  if (fallback) {
    return validateBdPhone(fallback);
  }
  return validateBdPhone(primary);
}

/**
 * Builds a device-native multi-recipient `sms:` URI (`sms:017...,018...?body=...`)
 * for instant Android/iOS bulk SMS without requiring an external SMS API key.
 * Deduplicates numbers and returns null if no valid local numbers exist.
 */
export function buildBulkDeviceSmsLink(
  normalizedLocalPhones: readonly string[],
  message: string,
): string | null {
  const unique = Array.from(
    new Set(
      normalizedLocalPhones
        .map((p) => p.trim())
        .filter((p) => /^01[3-9]\d{8}$/.test(p)),
    ),
  );
  if (unique.length === 0) return null;
  return `sms:${unique.join(",")}?body=${encodeURIComponent(message)}`;
}

export interface AcademicOutreachParams {
  readonly student: Pick<Student, "name" | "roll">;
  readonly className: string;
  readonly term: TermKey;
  readonly avgPct: number;
  readonly grade?: string | undefined;
  readonly weakestSubject?:
    { readonly subjectName: string; readonly pct: number } | null | undefined;
  readonly schoolName?: string | undefined;
}

/**
 * Polite, actionable Bengali guardian message for an at-risk (<50%) or
 * declining student, citing term average and weakest subject.
 */
export function buildAtRiskGuardianMessage(
  params: AcademicOutreachParams,
): string {
  const school = params.schoolName?.trim() || "বিদ্যালয়";
  const termLabel = getTermLabel(params.term);
  const weakNote = params.weakestSubject
    ? ` বিশেষ করে ${params.weakestSubject.subjectName} বিষয়ে (${toBn(Math.round(params.weakestSubject.pct))}%) অতিরিক্ত যত্ন প্রয়োজন।`
    : "";
  return `আসসালামু আলাইকুম। ${school} থেকে জানাচ্ছি যে, ${params.className}-এর শিক্ষার্থী ${params.student.name} (রোল ${toBn(params.student.roll)}) ${termLabel} মূল্যায়নে গড় ${toBn(params.avgPct.toFixed(1))}% নম্বর পেয়েছে।${weakNote} তার নিয়মিত পড়াশোনার বিষয়ে বিদ্যালয়ে যোগাযোগ করার অনুরোধ রইল। ধন্যবাদ।`;
}

/**
 * Warm Bengali congratulatory message for an achieved (80%+) student's guardian.
 */
export function buildAchievedGuardianMessage(
  params: AcademicOutreachParams,
): string {
  const school = params.schoolName?.trim() || "বিদ্যালয়";
  const termLabel = getTermLabel(params.term);
  const gradePart = params.grade ? ` (গ্রেড ${params.grade})` : "";
  return `আসসালামু আলাইকুম। ${school} থেকে অভিনন্দন! ${params.className}-এর শিক্ষার্থী ${params.student.name} (রোল ${toBn(params.student.roll)}) ${termLabel} মূল্যায়নে গড় ${toBn(params.avgPct.toFixed(1))}%${gradePart} অর্জন করেছে। আপনার সন্তানের উজ্জ্বল ভবিষ্যৎ কামনা করি। ধন্যবাদ।`;
}

/**
 * Generic bulk SMS body for a group of absentees on a given date.
 */
export function buildBulkAbsenteeSmsBody(
  date: string,
  schoolName?: string,
): string {
  const school = schoolName?.trim() || "বিদ্যালয়";
  return `আসসালামু আলাইকুম। ${school} থেকে জানাচ্ছি যে, আপনার সন্তান ${toBn(date)} তারিখে বিদ্যালয়ে অনুপস্থিত ছিল। অনুগ্রহ করে নিয়মিত উপস্থিতি নিশ্চিত করুন। ধন্যবাদ।`;
}

/**
 * Generic bulk SMS body for guardians of students needing academic support.
 */
export function buildBulkAtRiskSmsBody(
  term: TermKey,
  schoolName?: string,
): string {
  const school = schoolName?.trim() || "বিদ্যালয়";
  const termLabel = getTermLabel(term);
  return `আসসালামু আলাইকুম। ${school} থেকে জানাচ্ছি যে, ${termLabel} মূল্যায়নের ফলাফল উন্নয়নে আপনার সন্তানের পড়াশোনায় অতিরিক্ত তদারকি প্রয়োজন। অনুগ্রহ করে শ্রেণিশিক্ষকের সাথে যোগাযোগ করুন। ধন্যবাদ।`;
}

export interface FollowupDigestRow {
  readonly name: string;
  readonly className: string;
  readonly roll: number;
  readonly phone?: string | undefined;
  readonly detail: string;
}

/**
 * Formats a clean Bengali summary list for clipboard sharing in teacher/SMC groups.
 */
export function buildGuardianFollowupDigest(
  title: string,
  rows: readonly FollowupDigestRow[],
): string {
  const lines = [
    `${title} (মোট ${toBn(rows.length)} জন)`,
    ...rows.map((r, idx) => {
      const phonePart = r.phone?.trim() ? ` | ফোন: ${r.phone.trim()}` : "";
      return `${toBn(idx + 1)}. ${r.name} (${r.className}, রোল ${toBn(r.roll)}) — ${r.detail}${phonePart}`;
    }),
  ];
  return lines.join("\n");
}

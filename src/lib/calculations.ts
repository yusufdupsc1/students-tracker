import type {
  Student,
  ClassConfig,
  GradingScaleRow,
  SubjectSlot,
  TermKey,
} from "../types";

/** Active subjects for a class: only slots with fullMarks > 0 count. */
export function getActiveSubjects(classConfig: ClassConfig): SubjectSlot[] {
  return classConfig.subjects.filter((s) => s.fullMarks > 0);
}

/** Resolves marks for a given term, defaulting to Term 1 / legacy marks map. */
export function getStudentTermMarks(
  student: Student,
  term?: TermKey,
): Record<string, number | null> {
  if (term === "term2") return student.termMarks?.term2 ?? {};
  if (term === "term3") return student.termMarks?.term3 ?? {};
  return student.termMarks?.term1 ?? student.marks ?? {};
}

function enteredMark(
  student: Student,
  name: string,
  term?: TermKey,
): number | null {
  const marks = getStudentTermMarks(student, term);
  const v = marks[name];
  // `undefined` (key missing) and `null` (explicitly blank) are both "not entered".
  return v == null ? null : v;
}

/**
 * Sum of ENTERED marks for active subjects in a given term.
 * Blank marks (null/undefined) are SKIPPED — they are never treated as 0.
 * An explicit 0 IS counted, because 0 is a real mark, not a missing one.
 */
export function calculateTotal(
  student: Student,
  classConfig: ClassConfig,
  term?: TermKey,
): number {
  return getActiveSubjects(classConfig).reduce((sum, s) => {
    const m = enteredMark(student, s.name, term);
    return m == null ? sum : sum + m;
  }, 0);
}

/**
 * Average % = total obtained / sum of ALL active subjects' full marks * 100.
 * The denominator uses every active subject's full marks, even when some marks
 * are still blank (this is what makes an "Incomplete" student's average correct).
 */
export function calculateAverage(
  student: Student,
  classConfig: ClassConfig,
  term?: TermKey,
): number {
  const active = getActiveSubjects(classConfig);
  const totalFull = active.reduce((a, s) => a + s.fullMarks, 0);
  if (totalFull === 0) return 0;
  return (calculateTotal(student, classConfig, term) / totalFull) * 100;
}

/**
 * VLOOKUP-style ascending lookup: the scale row with the largest minPercent
 * that is <= average. The grading scale is the single source of truth.
 */
export function lookupGpaAndGrade(
  average: number,
  gradingScale: GradingScaleRow[],
): { gpa: number; grade: string; remark: string } {
  const sorted = [...gradingScale].sort((a, b) => a.minPercent - b.minPercent);
  let match = sorted[0];
  if (!match) return { gpa: 0, grade: "\u2014", remark: "" };
  for (const row of sorted) {
    if (average >= row.minPercent) match = row;
    else break;
  }
  return { gpa: match.gpa, grade: match.grade, remark: match.remark ?? "" };
}

/** Lowest passing percentage, derived from the scale (the first non-F boundary). */
export function passThreshold(gradingScale: GradingScaleRow[]): number {
  const passing = gradingScale.filter((r) => r.grade !== "F");
  if (passing.length === 0) return 33;
  return Math.min(...passing.map((r) => r.minPercent));
}

/**
 * Result status for a given term:
 *  - 'Incomplete' — when ANY active subject's mark is still blank.
 *  - 'Fail'  — every active subject has a mark, but >=1 subject is below pass threshold.
 *  - 'Pass'  — every active subject has a mark AND all are at/above threshold.
 */
export function calculateResult(
  student: Student,
  classConfig: ClassConfig,
  gradingScale: GradingScaleRow[],
  term?: TermKey,
): "Pass" | "Fail" | "Incomplete" {
  const active = getActiveSubjects(classConfig);
  if (active.length === 0) {
    return "Incomplete";
  }

  const enteredCount = active.filter(
    (s) => enteredMark(student, s.name, term) != null,
  ).length;
  if (enteredCount < active.length) {
    return "Incomplete";
  }

  const baseThreshold = passThreshold(gradingScale);
  const threshold = student.specialNeeds
    ? Math.min(baseThreshold, 33)
    : baseThreshold;
  for (const s of active) {
    const m = enteredMark(student, s.name, term) as number;
    const pct = (m / s.fullMarks) * 100;
    if (pct < threshold) return "Fail";
  }
  return "Pass";
}

/**
 * Merit rank within a class for a specific term, by total descending.
 */
export function calculateMeritRank(
  students: Student[],
  classConfig: ClassConfig,
  term?: TermKey,
): Record<string, number> {
  const active = getActiveSubjects(classConfig);
  const ranked = students
    .filter((s) => {
      const marks = getStudentTermMarks(s, term);
      return active.some((sub) => {
        const v = marks[sub.name];
        return v !== null && v !== undefined && Number.isFinite(v);
      });
    })
    .map((s) => ({ id: s.id, total: calculateTotal(s, classConfig, term) }))
    .sort((a, b) => b.total - a.total);

  const ranks: Record<string, number> = {};
  let rank = 1;
  for (let i = 0; i < ranked.length; i++) {
    const curr = ranked[i];
    if (!curr) continue;
    const prev = i > 0 ? ranked[i - 1] : undefined;
    if (prev && curr.total !== prev.total) rank = i + 1;
    ranks[curr.id] = rank;
  }
  return ranks;
}

export interface AnnualSummary {
  term1Pct: number | null;
  term2Pct: number | null;
  term3Pct: number | null;
  weightedAvgPct: number;
  gpa: number;
  grade: string;
  remark: string;
  result: "Pass" | "Fail" | "Incomplete";
  termsCompleted: number;
}

/**
 * Computes the 3-term weighted annual summary according to Settings weights.
 * Default weights: Term 1 (34%), Term 2 (33%), Term 3 (33%).
 * Enforces Policy A: Fail in any active subject across completed terms = Fail.
 */
export function calculateAnnualSummary(
  student: Student,
  classConfig: ClassConfig,
  gradingScale: GradingScaleRow[],
  weights: { term1: number; term2: number; term3: number } = {
    term1: 34,
    term2: 33,
    term3: 33,
  },
): AnnualSummary {
  const res1 = calculateResult(student, classConfig, gradingScale, "term1");
  const res2 = calculateResult(student, classConfig, gradingScale, "term2");
  const res3 = calculateResult(student, classConfig, gradingScale, "term3");

  const t1Pct =
    res1 !== "Incomplete"
      ? calculateAverage(student, classConfig, "term1")
      : null;
  const t2Pct =
    res2 !== "Incomplete"
      ? calculateAverage(student, classConfig, "term2")
      : null;
  const t3Pct =
    res3 !== "Incomplete"
      ? calculateAverage(student, classConfig, "term3")
      : null;

  let weightSum = 0;
  let weightedTotal = 0;
  let termsCompleted = 0;

  if (t1Pct != null) {
    weightedTotal += t1Pct * weights.term1;
    weightSum += weights.term1;
    termsCompleted++;
  }
  if (t2Pct != null) {
    weightedTotal += t2Pct * weights.term2;
    weightSum += weights.term2;
    termsCompleted++;
  }
  if (t3Pct != null) {
    weightedTotal += t3Pct * weights.term3;
    weightSum += weights.term3;
    termsCompleted++;
  }

  const weightedAvgPct = weightSum > 0 ? weightedTotal / weightSum : 0;
  const lookup = lookupGpaAndGrade(weightedAvgPct, gradingScale);

  // Policy A: If any evaluated term failed, annual result is Fail
  let result: "Pass" | "Fail" | "Incomplete" = "Pass";
  if (termsCompleted === 0) {
    result = "Incomplete";
  } else if (res1 === "Fail" || res2 === "Fail" || res3 === "Fail") {
    result = "Fail";
  } else if (
    res1 === "Incomplete" ||
    res2 === "Incomplete" ||
    res3 === "Incomplete"
  ) {
    // Partial terms complete, but in-progress
    result = "Pass";
  }

  const failRow = gradingScale.find((r) => r.grade === "F");
  const finalGpa = result === "Fail" ? 0 : lookup.gpa;
  const finalGrade = result === "Fail" ? "F" : lookup.grade;
  const finalRemark =
    result === "Fail"
      ? failRow?.remark || "উন্নতির জন্য বিশেষ যত্ন প্রয়োজন"
      : result === "Incomplete"
        ? "মূল্যায়ন অসম্পূর্ণ"
        : lookup.remark;

  return {
    term1Pct: t1Pct,
    term2Pct: t2Pct,
    term3Pct: t3Pct,
    weightedAvgPct,
    gpa: finalGpa,
    grade: finalGrade,
    remark: finalRemark,
    result,
    termsCompleted,
  };
}

/**
 * Computes a student's weighted annual mark for a single subject across terms
 * that have an entered mark for that subject (returns null if none entered).
 */
export function calculateSubjectAnnualMark(
  student: Student,
  subjectName: string,
  weights: { term1: number; term2: number; term3: number } = {
    term1: 34,
    term2: 33,
    term3: 33,
  },
): number | null {
  const terms: { key: TermKey; weight: number }[] = [
    { key: "term1", weight: weights.term1 },
    { key: "term2", weight: weights.term2 },
    { key: "term3", weight: weights.term3 },
  ];
  let weightedSum = 0;
  let weightSum = 0;
  for (const { key, weight } of terms) {
    const mark = enteredMark(student, subjectName, key);
    if (mark != null && weight > 0) {
      weightedSum += mark * weight;
      weightSum += weight;
    }
  }
  if (weightSum === 0) return null;
  return Math.round((weightedSum / weightSum) * 10) / 10;
}

/**
 * Calculates annual merit ranks for students based on weighted average percentage.
 */
const ANNUAL_RESULT_PRIORITY: Record<AnnualSummary["result"], number> = {
  Pass: 2,
  Incomplete: 1,
  Fail: 0,
};

export function calculateAnnualMeritRank(
  students: Student[],
  classConfig: ClassConfig,
  gradingScale: GradingScaleRow[],
  weights?: { term1: number; term2: number; term3: number },
): Record<string, number> {
  const ranked = students
    .map((s) => ({
      id: s.id,
      summary: calculateAnnualSummary(s, classConfig, gradingScale, weights),
      attendance: s.attendance ?? 0,
    }))
    .filter((entry) => entry.summary.termsCompleted > 0)
    .sort((a, b) => {
      const prioDiff =
        ANNUAL_RESULT_PRIORITY[b.summary.result] -
        ANNUAL_RESULT_PRIORITY[a.summary.result];
      if (prioDiff !== 0) return prioDiff;
      if (b.summary.weightedAvgPct !== a.summary.weightedAvgPct) {
        return b.summary.weightedAvgPct - a.summary.weightedAvgPct;
      }
      return b.attendance - a.attendance;
    });

  const ranks: Record<string, number> = {};
  let rank = 1;
  for (let i = 0; i < ranked.length; i++) {
    const curr = ranked[i];
    if (!curr) continue;
    const prev = i > 0 ? ranked[i - 1] : undefined;
    if (
      prev &&
      (curr.summary.result !== prev.summary.result ||
        curr.summary.weightedAvgPct !== prev.summary.weightedAvgPct)
    ) {
      rank = i + 1;
    }
    ranks[curr.id] = rank;
  }
  return ranks;
}

/**
 * Generates insightful Bengali teacher remarks based on performance and attendance.
 */
export function generateAutoRemarks({
  gpa,
  grade,
  attendance,
  weakestSubject,
}: {
  gpa: number;
  grade: string;
  attendance?: number | undefined;
  weakestSubject?: string | undefined;
}): string {
  if (grade === "A+" || gpa >= 5) {
    if (attendance && attendance >= 90) {
      return "অসাধারণ ফলাফল ও নিয়মিত উপস্থিতি! বিদ্যালয়ের মুখ উজ্জ্বল করার মতো মেধা।";
    }
    return "অসাধারণ মেধা ও পাঠ্যক্রমে ধারাবাহিক সাফল্য বজায় রয়েছে। অভিনন্দন!";
  }
  if (grade === "A" || gpa >= 4) {
    return `ফলাফল অত্যন্ত প্রশংসনীয়। ${weakestSubject ? `${weakestSubject}-এ আরেকটু যত্ন নিলে` : "সামান্য পরিশ্রমে"} পরবর্তী মূল্যায়নে A+ অর্জন সম্ভব।`;
  }
  if (grade === "B" || gpa >= 3) {
    return `ফলাফল ভালো ও সন্তোষজনক। ${weakestSubject ? `${weakestSubject}-এ নিয়মিত অনুশীলন` : "নিয়মিত পাঠাভ্যাস"} এবং শ্রেণিকক্ষে সক্রিয় অংশগ্রহণ প্রত্যাশিত।`;
  }
  if (grade === "C" || grade === "D" || gpa >= 1) {
    return `পাস মার্ক অর্জন করেছে, তবে বিশেষ যত্ন প্রয়োজন। ${weakestSubject ? `${weakestSubject}-এর ভিত্তি` : "পড়ার টেবিলে সময়"} বাড়াতে অভিভাবকদের সহযোগিতা কাম্য।`;
  }
  // Grade F or Below Pass
  return `কাঙ্ক্ষিত মান অর্জিত হয়নি। ${weakestSubject ? `${weakestSubject}-এ বিশেষ রিমিডিয়াল ক্লাস` : "নিয়মিত ক্লাসে উপস্থিতি"} ও অভিভাবকের নিবিড় তদারকি অপরিহার্য।`;
}

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
export function toBn(n: number | string): string {
  return String(n).replace(/\d/g, (d) => BN_DIGITS[parseInt(d, 10)] ?? d);
}

/**
 * Prepares pre-formatted Bengali SMS / WhatsApp notification for guardians.
 */
export function generateWhatsAppMessage({
  student,
  termTitle,
  total,
  avgPct,
  gpa,
  grade,
  merit,
  schoolName,
  attendancePct,
}: {
  student: Student;
  termTitle: string;
  total: number;
  avgPct: number;
  gpa: number;
  grade: string;
  merit?: number | undefined;
  schoolName?: string | undefined;
  attendancePct?: number | null | undefined;
}): string {
  const school = schoolName || "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়";
  const meritText = merit ? `\n🏅 মেধা স্থান: ${toBn(merit)}তম` : "";
  const effectiveAttendance =
    attendancePct !== undefined ? attendancePct : student.attendance;
  const attendText =
    effectiveAttendance != null
      ? `\n📅 উপস্থিতি: ${toBn(effectiveAttendance)}%`
      : "";

  return (
    `সম্মানিত অভিভাবক,\n` +
    `${school}-এর পক্ষ থেকে শুভেচ্ছা।\n\n` +
    `শিক্ষার্থী: ${student.name} (শ্রেণি: ${toBn(student.classId)}, রোল: ${toBn(student.roll)})\n` +
    `পরীক্ষা: ${termTitle}\n` +
    `--------------------------\n` +
    `📊 মোট নম্বর: ${toBn(Math.round(total))}\n` +
    `📈 প্রাপ্ত গড়: ${toBn(avgPct.toFixed(1))}%\n` +
    `🎯 জিপিএ (GPA): ${toBn(gpa.toFixed(2))}\n` +
    `🏆 গ্রেড: ${grade}` +
    meritText +
    attendText +
    `\n--------------------------\n` +
    `আপনার সন্তানের সার্বিক অগ্রগতিতে আমাদের সাথে যোগাযোগ রাখুন। ধন্যবাদ।`
  );
}

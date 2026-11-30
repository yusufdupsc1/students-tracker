/**
 * Shared FLN Rubric skill definitions — single source of truth.
 *
 * These keys are used by both FLNRubricEntry (data entry) and ReportCard
 * (display). Using consistent keys here guarantees that scores entered in
 * the rubric entry page are correctly read back by the report card.
 *
 * Each subject has exactly 10 skills. Keys are stable identifiers (not
 * translated labels) so they never break across locales or edits.
 */

export type FLNSubject = "bangla" | "math" | "english";
export type FLNPhase = "baseline" | "midline" | "endline";

export interface FLNSkillDef {
  key: string; // stable storage key, e.g. "bn_1"
  label: string; // Bengali display label
  maxScore: number;
}

export const FLN_SKILLS_BANGLA: FLNSkillDef[] = [
  { key: "bn_1", label: "বর্ণ-ধ্বনি শনাক্তকরণ", maxScore: 100 },
  { key: "bn_2", label: "পরিচিত শব্দ পঠন", maxScore: 10 },
  { key: "bn_3", label: "নন-ওয়ার্ড ডিকোডিং", maxScore: 10 },
  { key: "bn_4", label: "মৌখিক সাবলীলতা (cwpm)", maxScore: 10 },
  { key: "bn_5", label: "পঠন-বোধগম্যতা", maxScore: 10 },
  { key: "bn_6", label: "শ্রবণ-বোধগম্যতা (0/10)", maxScore: 10 },
  { key: "bn_7", label: "শব্দভান্ডার", maxScore: 10 },
  { key: "bn_8", label: "শ্রুতি লেখন", maxScore: 10 },
  { key: "bn_9", label: "বাক্য গঠন", maxScore: 10 },
  { key: "bn_10", label: "বাচনভঙ্গি ও বক্তৃতা", maxScore: 20 },
];

export const FLN_SKILLS_MATH: FLNSkillDef[] = [
  { key: "math_1", label: "সংখ্যা শনাক্তকরণ", maxScore: 20 },
  { key: "math_2", label: "সংখ্যার তুলনা", maxScore: 20 },
  { key: "math_3", label: "অনুপস্থিত সংখ্যা/প্যাটার্ন", maxScore: 20 },
  { key: "math_4", label: "যোগ দক্ষতা", maxScore: 20 },
  { key: "math_5", label: "বিয়োগ দক্ষতা", maxScore: 20 },
  { key: "math_6", label: "স্থানীয় মান", maxScore: 10 },
  { key: "math_7", label: "শব্দ সমস্যা/সমাধান", maxScore: 10 },
  { key: "math_8", label: "গুণন দক্ষতা", maxScore: 10 },
  { key: "math_9", label: "ভাগ দক্ষতা", maxScore: 10 },
  { key: "math_10", label: "জ্যামিতি আকার শনাক্তকরণ", maxScore: 10 },
];

export const FLN_SKILLS_ENGLISH: FLNSkillDef[] = [
  { key: "eng_1", label: "Letter Knowledge", maxScore: 52 },
  { key: "eng_2", label: "Familiar Word Reading", maxScore: 10 },
  { key: "eng_3", label: "Nonword Reading", maxScore: 8 },
  { key: "eng_4", label: "Oral Reading Fluency (cwpm)", maxScore: 10 },
  { key: "eng_5", label: "Reading Comprehension", maxScore: 10 },
  { key: "eng_6", label: "Listening Comprehension (0/10)", maxScore: 10 },
  { key: "eng_7", label: "Vocabulary", maxScore: 10 },
  { key: "eng_8", label: "Letter Sound Knowledge", maxScore: 26 },
  { key: "eng_9", label: "Spelling", maxScore: 10 },
  { key: "eng_10", label: "Sentence Writing", maxScore: 4 },
];

export function getFLSkills(subject: FLNSubject): FLNSkillDef[] {
  switch (subject) {
    case "bangla":
      return FLN_SKILLS_BANGLA;
    case "math":
      return FLN_SKILLS_MATH;
    case "english":
      return FLN_SKILLS_ENGLISH;
  }
}

export const SUBJECT_LABELS: Record<FLNSubject, string> = {
  bangla: "বাংলা",
  math: "গণিত",
  english: "ইংরেজি",
};

export const PHASE_LABELS: Record<FLNPhase, string> = {
  baseline: "বেইজলাইন",
  midline: "মিডলাইন",
  endline: "এন্ডলাইন",
};

export const CLASS_NAMES_FLN: Record<number, string> = {
  1: "প্রথম",
  2: "দ্বিতীয়",
  3: "তৃতীয়",
  4: "চতুর্থ",
  5: "পঞ্চম",
};

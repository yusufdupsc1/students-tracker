/**
 * Pure FLN Rubric skill definitions — single domain source of truth.
 * Zero React, zero Dexie, zero I/O.
 */

export type FLNSubject = "bangla" | "math" | "english";
export type FLNPhase = "baseline" | "midline" | "endline";

export interface FLNSkillDef {
  readonly key: string;
  readonly label: string;
  readonly maxScore: number;
}

export const VALID_FLN_SUBJECTS: readonly FLNSubject[] = [
  "bangla",
  "math",
  "english",
];

export const VALID_FLN_PHASES: readonly FLNPhase[] = [
  "baseline",
  "midline",
  "endline",
];

export const FLN_SKILLS_BANGLA: readonly FLNSkillDef[] = [
  { key: "bn_1", label: "বর্ণ-ধ্বনি শনাক্তকরণ", maxScore: 50 },
  { key: "bn_2", label: "পরিচিত শব্দ পঠন", maxScore: 10 },
  { key: "bn_3", label: "নন-ওয়ার্ড ডিকোডিং", maxScore: 10 },
  { key: "bn_4", label: "মৌখিক সাবলীলতা (cwpm)", maxScore: 10 },
  { key: "bn_5", label: "পঠন-বোধগম্যতা", maxScore: 10 },
  { key: "bn_6", label: "শ্রবণ-বোধগম্যতা", maxScore: 10 },
  { key: "bn_7", label: "শব্দভান্ডার", maxScore: 10 },
  { key: "bn_8", label: "শ্রুতি লেখন", maxScore: 10 },
  { key: "bn_9", label: "বাক্য গঠন", maxScore: 10 },
  { key: "bn_10", label: "বাচনভঙ্গি ও বক্তৃতা", maxScore: 20 },
];

export const FLN_SKILLS_MATH: readonly FLNSkillDef[] = [
  { key: "math_1", label: "সংখ্যা শনাক্তকরণ", maxScore: 10 },
  { key: "math_2", label: "সংখ্যার তুলনা", maxScore: 10 },
  { key: "math_3", label: "অনুপস্থিত সংখ্যা/প্যাটার্ন", maxScore: 10 },
  { key: "math_4", label: "যোগ দক্ষতা", maxScore: 20 },
  { key: "math_5", label: "বিয়োগ দক্ষতা", maxScore: 20 },
  { key: "math_6", label: "স্থানীয় মান", maxScore: 10 },
  { key: "math_7", label: "শব্দ সমস্যা/সমাধান", maxScore: 10 },
  { key: "math_8", label: "গুণন দক্ষতা", maxScore: 20 },
  { key: "math_9", label: "ভাগ দক্ষতা", maxScore: 20 },
  { key: "math_10", label: "জ্যামিতি আকার শনাক্তকরণ", maxScore: 20 },
];

export const FLN_SKILLS_ENGLISH: readonly FLNSkillDef[] = [
  { key: "eng_1", label: "Letter Knowledge", maxScore: 52 },
  { key: "eng_2", label: "Familiar Word Reading", maxScore: 8 },
  { key: "eng_3", label: "Nonword Reading", maxScore: 10 },
  { key: "eng_4", label: "Oral Reading Fluency (cwpm)", maxScore: 10 },
  { key: "eng_5", label: "Reading Comprehension", maxScore: 10 },
  { key: "eng_6", label: "Listening Comprehension", maxScore: 10 },
  { key: "eng_7", label: "Vocabulary", maxScore: 20 },
  { key: "eng_8", label: "Letter Sound Knowledge", maxScore: 10 },
  { key: "eng_9", label: "Spelling", maxScore: 10 },
  { key: "eng_10", label: "Sentence Reading", maxScore: 10 },
];

export function getFlnSkills(subject: FLNSubject): readonly FLNSkillDef[] {
  switch (subject) {
    case "bangla":
      return FLN_SKILLS_BANGLA;
    case "math":
      return FLN_SKILLS_MATH;
    case "english":
      return FLN_SKILLS_ENGLISH;
  }
}

export function getFlnSkillMap(
  subject: FLNSubject,
): ReadonlyMap<string, FLNSkillDef> {
  return new Map(getFlnSkills(subject).map((s) => [s.key, s]));
}

/**
 * Clamps legacy persisted or remote FLN scores to the current rubric maxScores
 * and drops unknown keys so historical rows never fail validation when merged
 * or pulled from cloud sync.
 */
export function sanitizeLegacyFlnScores(
  subject: FLNSubject,
  scores: Record<string, number | null> | undefined,
): Record<string, number | null> {
  if (!scores) return {};
  const map = getFlnSkillMap(subject);
  const out: Record<string, number | null> = {};
  for (const [key, val] of Object.entries(scores)) {
    const def = map.get(key);
    if (!def) continue;
    if (val === null || val === undefined) {
      out[key] = null;
    } else if (typeof val === "number" && Number.isFinite(val)) {
      out[key] = Math.min(def.maxScore, Math.max(0, val));
    }
  }
  return out;
}

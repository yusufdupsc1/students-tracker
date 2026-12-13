/**
 * FLN rubric facade — UI labels only.
 *
 * Skill keys, labels and maxScores are defined ONCE in
 * `src/domain/flnRubrics.ts` (domain values are authoritative; they are
 * what the DB/domain validators enforce). This module previously carried a
 * second, divergent copy of the tables (e.g. bn_4 maxScore 10 here vs 60 in
 * domain), so entry UI and validation disagreed. It now re-exports the
 * domain tables for existing consumers and keeps only display labels.
 */

import {
  FLN_SKILLS_BANGLA,
  FLN_SKILLS_ENGLISH,
  FLN_SKILLS_MATH,
  getFlnSkills,
  type FLNPhase,
  type FLNSkillDef,
  type FLNSubject,
} from "../domain/flnRubrics";

export { FLN_SKILLS_BANGLA, FLN_SKILLS_ENGLISH, FLN_SKILLS_MATH };
export type { FLNPhase, FLNSkillDef, FLNSubject };

/** Back-compat alias for {@link getFlnSkills} (domain source of truth). */
export function getFLSkills(subject: FLNSubject): readonly FLNSkillDef[] {
  return getFlnSkills(subject);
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

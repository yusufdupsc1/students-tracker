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

import {
  FLN_SKILLS_BANGLA as DOMAIN_FLN_SKILLS_BANGLA,
  FLN_SKILLS_ENGLISH as DOMAIN_FLN_SKILLS_ENGLISH,
  FLN_SKILLS_MATH as DOMAIN_FLN_SKILLS_MATH,
  getFlnSkills,
  type FLNPhase,
  type FLNSkillDef,
  type FLNSubject,
} from "../domain";

export type { FLNSubject, FLNPhase, FLNSkillDef };

export const FLN_SKILLS_BANGLA: FLNSkillDef[] =
  DOMAIN_FLN_SKILLS_BANGLA as unknown as FLNSkillDef[];
export const FLN_SKILLS_MATH: FLNSkillDef[] =
  DOMAIN_FLN_SKILLS_MATH as unknown as FLNSkillDef[];
export const FLN_SKILLS_ENGLISH: FLNSkillDef[] =
  DOMAIN_FLN_SKILLS_ENGLISH as unknown as FLNSkillDef[];

export function getFLSkills(subject: FLNSubject): FLNSkillDef[] {
  return getFlnSkills(subject) as unknown as FLNSkillDef[];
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

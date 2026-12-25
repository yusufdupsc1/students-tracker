import { describe, it, expect } from "vitest";
import {
  getFLSkills,
  FLN_SKILLS_BANGLA,
  FLN_SKILLS_MATH,
  FLN_SKILLS_ENGLISH,
  SUBJECT_LABELS,
  PHASE_LABELS,
  CLASS_NAMES_FLN,
} from "./flnSkills";

describe("flnSkills", () => {
  it("returns exactly 10 skills per subject", () => {
    expect(FLN_SKILLS_BANGLA).toHaveLength(10);
    expect(FLN_SKILLS_MATH).toHaveLength(10);
    expect(FLN_SKILLS_ENGLISH).toHaveLength(10);
  });

  it("getFLSkills returns the correct array per subject", () => {
    expect(getFLSkills("bangla")).toBe(FLN_SKILLS_BANGLA);
    expect(getFLSkills("math")).toBe(FLN_SKILLS_MATH);
    expect(getFLSkills("english")).toBe(FLN_SKILLS_ENGLISH);
  });

  it("every skill has a key, label, and positive maxScore", () => {
    for (const skill of [
      ...FLN_SKILLS_BANGLA,
      ...FLN_SKILLS_MATH,
      ...FLN_SKILLS_ENGLISH,
    ]) {
      expect(typeof skill.key).toBe("string");
      expect(skill.key.length).toBeGreaterThan(0);
      expect(typeof skill.label).toBe("string");
      expect(skill.label.length).toBeGreaterThan(0);
      expect(skill.maxScore).toBeGreaterThan(0);
    }
  });

  it("skill keys are unique across all subjects", () => {
    const keys = [
      ...FLN_SKILLS_BANGLA.map((s) => s.key),
      ...FLN_SKILLS_MATH.map((s) => s.key),
      ...FLN_SKILLS_ENGLISH.map((s) => s.key),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("subject labels are defined for all subjects", () => {
    expect(SUBJECT_LABELS.bangla).toBe("বাংলা");
    expect(SUBJECT_LABELS.math).toBe("গণিত");
    expect(SUBJECT_LABELS.english).toBe("ইংরেজি");
  });

  it("phase labels are defined for all phases", () => {
    expect(PHASE_LABELS.baseline).toBe("বেইজলাইন");
    expect(PHASE_LABELS.midline).toBe("মিডলাইন");
    expect(PHASE_LABELS.endline).toBe("এন্ডলাইন");
  });

  it("class names are defined", () => {
    expect(CLASS_NAMES_FLN[1]).toBe("প্রথম");
    expect(CLASS_NAMES_FLN[2]).toBe("দ্বিতীয়");
    expect(CLASS_NAMES_FLN[3]).toBe("তৃতীয়");
    expect(CLASS_NAMES_FLN[4]).toBe("চতুর্থ");
    expect(CLASS_NAMES_FLN[5]).toBe("পঞ্চম");
  });

  it("re-exports the domain rubric tables (single source of truth)", async () => {
    const domain = await import("../domain/flnRubrics");
    expect(FLN_SKILLS_BANGLA).toBe(domain.FLN_SKILLS_BANGLA);
    expect(FLN_SKILLS_MATH).toBe(domain.FLN_SKILLS_MATH);
    expect(FLN_SKILLS_ENGLISH).toBe(domain.FLN_SKILLS_ENGLISH);
    expect(getFLSkills("bangla")).toBe(domain.getFlnSkills("bangla"));
  });

  it("uses updated Bangla rubric scores and labels for bn_1, bn_8, and bn_10", () => {
    const byKey = new Map(FLN_SKILLS_BANGLA.map((s) => [s.key, s]));
    expect(FLN_SKILLS_BANGLA.map((s) => s.maxScore)).toEqual([
      50, 10, 10, 10, 10, 10, 10, 10, 10, 20,
    ]);
    expect(FLN_SKILLS_MATH.map((s) => s.maxScore)).toEqual([
      10, 10, 10, 20, 20, 10, 10, 20, 20, 20,
    ]);
    expect(FLN_SKILLS_ENGLISH.map((s) => s.maxScore)).toEqual([
      52, 8, 10, 10, 10, 10, 20, 10, 10, 10,
    ]);
    expect(byKey.get("bn_8")?.label).toBe("শ্রুতি লেখন");
    expect(byKey.get("bn_10")?.label).toBe("বাচনভঙ্গি ও বক্তৃতা");
  });
});

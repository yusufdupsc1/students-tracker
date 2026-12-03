import { describe, it, expect } from "vitest";
import {
  CLASS_LIST,
  CLASS_NAMES,
  className,
  makeSubjectId,
  normalizeClassSubjects,
} from "./classes";

describe("classes module", () => {
  it("defines all 5 primary school classes in order", () => {
    expect(CLASS_LIST).toEqual([1, 2, 3, 4, 5]);
  });

  it("maps each class id to its official Bengali name", () => {
    expect(CLASS_NAMES[1]).toBe("প্রথম");
    expect(CLASS_NAMES[2]).toBe("দ্বিতীয়");
    expect(CLASS_NAMES[3]).toBe("তৃতীয়");
    expect(CLASS_NAMES[4]).toBe("চতুর্থ");
    expect(CLASS_NAMES[5]).toBe("পঞ্চম");
  });

  it("className helper returns Bengali name for valid classes and fallback for unknown", () => {
    expect(className(1)).toBe("প্রথম");
    expect(className(3)).toBe("তৃতীয়");
    expect(className(5)).toBe("পঞ্চম");
    expect(className(99)).toBe("ক্লাস 99");
  });

  it("makeSubjectId and normalizeClassSubjects backfill empty, duplicate, and untrimmed IDs", () => {
    const used = new Set<string>(["english"]);
    expect(makeSubjectId("English", 0, used)).toBe("english-2");
    expect(makeSubjectId("English", 0, used)).toBe("english-3");
    expect(makeSubjectId("বাংলা", 1)).toBe("subj-2");

    const res = normalizeClassSubjects([
      { id: " math ", name: "Math", fullMarks: 100 },
      { id: "", name: "বাংলা", fullMarks: 50 },
      { id: "math", name: "Math", fullMarks: 50 },
    ]);
    expect(res.changed).toBe(true);
    expect(res.subjects.map((s) => s.id)).toEqual(["math", "subj-2", "math-2"]);
  });
});

import { describe, expect, it } from "vitest";
import {
  DEFAULT_SCHOOL_FULL_NAME,
  DEFAULT_SCHOOL_NAME,
  DEFAULT_SCHOOL_SHORT_NAME,
  resolveSchoolDisplayName,
} from "./schoolDefaults";

describe("schoolDefaults", () => {
  it("returns trimmed custom school name when provided", () => {
    expect(resolveSchoolDisplayName("  নতুন সঃ প্রাঃ বিদ্যালয়  ")).toBe(
      "নতুন সঃ প্রাঃ বিদ্যালয়",
    );
  });

  it("falls back to canonical school name variants when empty or missing", () => {
    expect(resolveSchoolDisplayName(undefined)).toBe(DEFAULT_SCHOOL_NAME);
    expect(resolveSchoolDisplayName("")).toBe(DEFAULT_SCHOOL_NAME);
    expect(resolveSchoolDisplayName("   ", "short")).toBe(
      DEFAULT_SCHOOL_SHORT_NAME,
    );
    expect(resolveSchoolDisplayName(null, "full")).toBe(
      DEFAULT_SCHOOL_FULL_NAME,
    );
  });
});

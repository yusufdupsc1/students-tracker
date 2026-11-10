import { describe, expect, it } from "vitest";

import {
  parseLocalizedNumber,
  toBn,
  toBnDigits,
  toEnDigits,
  bnToEn,
  enToBn,
} from "./numerals";

describe("toBnDigits", () => {
  it("converts integers to Bengali digits", () => {
    expect(toBnDigits(45)).toBe("৪৫");
    expect(toBnDigits(0)).toBe("০");
    expect(toBnDigits(9)).toBe("৯");
  });

  it("converts floats to Bengali digits", () => {
    expect(toBnDigits(45.5)).toBe("৪৫.৫");
    expect(toBnDigits(-3.25)).toBe("-৩.২৫");
  });

  it("converts digit strings to Bengali digits", () => {
    expect(toBnDigits("45")).toBe("৪৫");
    expect(toBnDigits("abc123xyz")).toBe("abc১২৩xyz");
  });

  it("returns empty string for null and undefined", () => {
    expect(toBnDigits(null)).toBe("");
    expect(toBnDigits(undefined)).toBe("");
  });
});

describe("toEnDigits", () => {
  it("converts Bengali digits to ASCII digits", () => {
    expect(toEnDigits("৪৫")).toBe("45");
    expect(toEnDigits("০")).toBe("0");
  });

  it("converts mixed Bengali/English digits and punctuation", () => {
    expect(toEnDigits("৪৫.৫-৩")).toBe("45.5-3");
    expect(toEnDigits("roll: ১২, marks: ৮৫")).toBe("roll: 12, marks: 85");
  });

  it("trims surrounding whitespace", () => {
    expect(toEnDigits("  ৪৫  ")).toBe("45");
    expect(toEnDigits("\t১\n")).toBe("1");
  });
});

describe("parseLocalizedNumber", () => {
  it("parses English digit strings", () => {
    expect(parseLocalizedNumber("45")).toBe(45);
    expect(parseLocalizedNumber("0")).toBe(0);
    expect(parseLocalizedNumber("-3")).toBe(-3);
  });

  it("parses Bengali digit strings", () => {
    expect(parseLocalizedNumber("৪৫")).toBe(45);
    expect(parseLocalizedNumber("০")).toBe(0);
    expect(parseLocalizedNumber("-৩")).toBe(-3);
  });

  it("parses decimals in both scripts", () => {
    expect(parseLocalizedNumber("45.5")).toBe(45.5);
    expect(parseLocalizedNumber("৪৫.৫")).toBe(45.5);
  });

  it("parses number inputs", () => {
    expect(parseLocalizedNumber(45)).toBe(45);
    expect(parseLocalizedNumber(-3.25)).toBe(-3.25);
  });

  it("returns null for empty and whitespace strings", () => {
    expect(parseLocalizedNumber("")).toBeNull();
    expect(parseLocalizedNumber("   ")).toBeNull();
    expect(parseLocalizedNumber("\t\n")).toBeNull();
  });

  it("returns null for garbage and partial input", () => {
    expect(parseLocalizedNumber("abc")).toBeNull();
    expect(parseLocalizedNumber("12abc")).toBeNull();
    expect(parseLocalizedNumber("abc12")).toBeNull();
    expect(parseLocalizedNumber(".")).toBeNull();
    expect(parseLocalizedNumber("45.")).toBeNull();
  });

  it("returns null for non-finite values", () => {
    expect(parseLocalizedNumber("9".repeat(400))).toBeNull();
    expect(parseLocalizedNumber(NaN)).toBeNull();
    expect(parseLocalizedNumber(Infinity)).toBeNull();
    expect(parseLocalizedNumber(-Infinity)).toBeNull();
  });

  it("returns null for null and undefined", () => {
    expect(parseLocalizedNumber(null)).toBeNull();
    expect(parseLocalizedNumber(undefined)).toBeNull();
  });
});

describe("toBn", () => {
  it("converts digits to Bengali digits", () => {
    expect(toBn(45)).toBe("৪৫");
    expect(toBn(0)).toBe("০");
    expect(toBn("45.5")).toBe("৪৫.৫");
    expect(toBn(-3)).toBe("-৩");
  });
});

describe("bnToEn", () => {
  it("converts Bengali digits to ASCII digits", () => {
    expect(bnToEn("৪৫")).toBe("45");
    expect(bnToEn("roll: ১২")).toBe("roll: 12");
  });
});

describe("enToBn", () => {
  it("converts ASCII digits to Bengali digits", () => {
    expect(enToBn("45")).toBe("৪৫");
    expect(enToBn("roll: 12")).toBe("roll: ১২");
  });
});

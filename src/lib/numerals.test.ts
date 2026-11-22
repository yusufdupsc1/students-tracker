import { describe, it, expect } from "vitest";
import {
  parseLocalizedNumber,
  toBn,
  bnToEn,
  enToBn,
} from "./numerals";

describe("parseLocalizedNumber", () => {
  it("parses Bengali digits", () => {
    expect(parseLocalizedNumber("৪৫")).toBe(45);
    expect(parseLocalizedNumber("৯")).toBe(9);
    expect(parseLocalizedNumber("০")).toBe(0);
  });

  it("parses Bengali digits with whitespace", () => {
    expect(parseLocalizedNumber("  ৪৫  ")).toBe(45);
    expect(parseLocalizedNumber("\n১২\t")).toBe(12);
  });

  it("parses decimals with Bengali digits", () => {
    expect(parseLocalizedNumber("৪৫.৫")).toBe(45.5);
    expect(parseLocalizedNumber("৩.১৪")).toBe(3.14);
  });

  it("parses English digits", () => {
    expect(parseLocalizedNumber("45")).toBe(45);
    expect(parseLocalizedNumber("3.14")).toBe(3.14);
  });

  it("returns NaN for invalid input", () => {
    expect(Number.isNaN(parseLocalizedNumber("abc"))).toBe(true);
    expect(Number.isNaN(parseLocalizedNumber(""))).toBe(true);
    expect(Number.isNaN(parseLocalizedNumber("  "))).toBe(true);
  });

  it("parses pure Bengali digit strings", () => {
    expect(parseLocalizedNumber("১২")).toBe(12);
    expect(parseLocalizedNumber("৪৫")).toBe(45);
  });
});

describe("toBn", () => {
  it("formats integers to Bengali digits", () => {
    expect(toBn(45)).toBe("৪৫");
    expect(toBn(0)).toBe("০");
    expect(toBn(9)).toBe("৯");
  });

  it("formats decimal strings to Bengali digits", () => {
    expect(toBn("45.5")).toBe("৪৫.৫");
    expect(toBn("3.14")).toBe("৩.১৪");
  });

  it("leaves non-digit characters untouched", () => {
    expect(toBn(" roll 12 ")).toBe(" roll ১২ ");
  });
});

describe("bnToEn", () => {
  it("converts Bengali digits to English", () => {
    expect(bnToEn("৪৫")).toBe("45");
    expect(bnToEn("০")).toBe("0");
    expect(bnToEn("৯")).toBe("9");
  });

  it("leaves non-digit characters untouched", () => {
    expect(bnToEn(" roll ১২ ")).toBe(" roll 12 ");
  });
});

describe("enToBn", () => {
  it("converts English digits to Bengali", () => {
    expect(enToBn("45")).toBe("৪৫");
    expect(enToBn("0")).toBe("০");
    expect(enToBn("9")).toBe("৯");
  });

  it("leaves non-digit characters untouched", () => {
    expect(enToBn(" roll 12 ")).toBe(" roll ১২ ");
  });
});

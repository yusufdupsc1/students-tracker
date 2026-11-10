import { describe, it, expect, beforeEach } from "vitest";
import { importCsvFile, exportCsv, downloadCsv } from "./importCsv";
import { db } from "../db/schema";
import type { Student } from "../types";

// Helper to create a File from string
function csvFile(content: string, name = "test.csv"): File {
  return new File([content], name, { type: "text/csv" });
}

describe("importCsvFile", () => {
  beforeEach(async () => {
    // Ensure DB is clean for isolated test (but don't delete users)
    await db.students.clear();
    await db.classes.clear();
    // Re-seed minimal classes for test
    const { DEFAULT_CLASSES } = await import("../db/seed");
    await db.classes.bulkPut(DEFAULT_CLASSES.slice(0, 2));
  });

  it("parses CSV with English headers", async () => {
    const csv = `Class,Roll,Name,Guardian,Village,Attendance,Bangla,English,Math
1,1,Rahim,Parent,Bejkhonda,90,40,35,45
1,2,Karim,Parent2,Village2,85,30,30,30`;
    const file = csvFile(csv);
    const result = await importCsvFile(file);
    expect(result.students).toHaveLength(2);
    expect(result.students[0]?.name).toBe("Rahim");
    expect(result.students[0]?.classId).toBe(1);
    expect(result.students[0]?.roll).toBe(1);
    expect(result.students[0]?.marks["Bangla"]).toBe(40);
  });

  it("parses CSV with Bengali headers", async () => {
    const csv = `শ্রেণি,রোল,নাম,অভিভাবক,গ্রাম,উপস্থিতি,বাংলা,English
2,5,Ayesha,Guardian,Village,95,45,40`;
    const file = csvFile(csv);
    const result = await importCsvFile(file);
    expect(result.students).toHaveLength(1);
    expect(result.students[0]?.name).toBe("Ayesha");
    expect(result.students[0]?.classId).toBe(2);
  });

  it("handles quoted fields with commas", async () => {
    const csv = `Class,Roll,Name,Guardian
1,1,"Rahim, Jr.",Parent`;
    const file = csvFile(csv);
    const result = await importCsvFile(file);
    expect(result.students[0]?.name).toBe("Rahim, Jr.");
  });

  it("throws on empty file", async () => {
    const file = csvFile("");
    await expect(importCsvFile(file)).rejects.toThrow();
  });

  it("throws when Name column missing", async () => {
    const csv = `Class,Roll,Guardian\n1,1,Parent`;
    const file = csvFile(csv);
    await expect(importCsvFile(file)).rejects.toThrow("Name");
  });

  it("auto-assigns roll when missing", async () => {
    const csv = `Class,Name\n1,Rahim`;
    const file = csvFile(csv);
    const result = await importCsvFile(file);
    expect(result.students[0]?.roll).toBe(1);
    expect(result.issues.length).toBeGreaterThan(0);
  });
});

describe("exportCsv", () => {
  it("exports students to CSV with correct headers", async () => {
    await db.students.clear();
    await db.students.put({
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "Test",
      marks: { বাংলা: 40, English: 35 },
      schoolId: "school",
    } as Student);
    const csv = await exportCsv();
    expect(csv).toContain("Class");
    expect(csv).toContain("Roll");
    expect(csv).toContain("Test");
    expect(csv).toContain("40");
  });

  it("throws when no students", async () => {
    await db.students.clear();
    await expect(exportCsv()).rejects.toThrow("কোনো শিক্ষার্থী");
  });

  it("downloads CSV text via browser download anchor", () => {
    expect(() => downloadCsv("Class,Roll,Name\n1,1,Rahim")).not.toThrow();
  });

  it("warns when marks exceed fullMarks", async () => {
    const csvContent = "Class,Roll,Name,English\n1,1,Super Student,150";
    const file = new File([csvContent], "high_marks.csv", { type: "text/csv" });
    const res = await importCsvFile(file);
    expect(res.students).toHaveLength(1);
    expect(res.issues.some((issue) => issue.includes("পূর্ণমান"))).toBe(true);
  });

  it("throws when CSV has headers but zero student data rows", async () => {
    const csvContent = "Class,Roll,Name,Bangla\n";
    const file = new File([csvContent], "empty.csv", { type: "text/csv" });
    await expect(importCsvFile(file)).rejects.toThrow(
      "CSV থেকে কোনো শিক্ষার্থী পাওয়া যায়নি",
    );
  });

  it("ignores forbidden headers by index without shifting subsequent columns", async () => {
    const csv = "Class,__proto__,Roll,Name,Bangla\n1,evil,2,Rahim,45";
    const result = await importCsvFile(csvFile(csv));
    expect(result.students).toHaveLength(1);
    expect(result.students[0]?.roll).toBe(2);
    expect(result.students[0]?.name).toBe("Rahim");
    expect(result.students[0]?.marks["Bangla"]).toBe(45);
  });

  it("rejects negative marks and supports Bengali numerals", async () => {
    const csv = "Class,Roll,Name,Bangla,English\n১,২,তানহা,-10,৪২";
    const result = await importCsvFile(csvFile(csv));
    expect(result.students[0]?.classId).toBe(1);
    expect(result.students[0]?.roll).toBe(2);
    expect(result.students[0]?.marks["Bangla"]).toBeNull();
    expect(result.students[0]?.marks["English"]).toBe(42);
    expect(
      result.issues.some((i) => i.includes("ঋণাত্মক") || i.includes("-10")),
    ).toBe(true);
  });

  it("checks existing DB students when auto-assigning missing rolls", async () => {
    await db.students.put({
      id: "1_1",
      schoolId: "school",
      classId: 1,
      roll: 1,
      name: "Existing Roll 1",
      marks: {},
    });
    const csv = "Class,Name\n1,Newcomer";
    const result = await importCsvFile(csvFile(csv));
    expect(result.students[0]?.roll).toBe(2);
    expect(result.students[0]?.id).toBe("1_2");
  });

  it("fuzz malformed CSV payloads never throw uncaught or hang", async () => {
    const payloads = [
      'Class,Name,Bangla\n1,"unterminated,50',
      "\x00\x01\x02,,,\n",
      "Roll,Guardian\n1,X",
    ];
    for (const p of payloads) {
      await expect(
        importCsvFile(csvFile(p)).catch((e) => {
          expect(e).toBeInstanceOf(Error);
          return null;
        }),
      ).resolves.not.toThrow();
    }
  });
});

import { describe, it, expect, beforeEach } from "vitest";
import { importJsonFile, exportJsonFile } from "./importJson";
import { db } from "../db/schema";

function jsonFile(obj: unknown, name = "test.json"): File {
  return new File([JSON.stringify(obj)], name, { type: "application/json" });
}

describe("importJsonFile", () => {
  beforeEach(async () => {
    await db.students.clear();
    await db.classes.clear();
    const { DEFAULT_CLASSES } = await import("../db/seed");
    await db.classes.bulkPut(DEFAULT_CLASSES.slice(0, 2));
    await db.school.put({
      id: "school",
      name: "Test",
      village: "",
      postOffice: "",
      upazila: "",
      district: "",
    });
    await db.gradingScale.bulkPut([
      { schoolId: "school", minPercent: 0, gpa: 0, grade: "F", remark: "" },
      { schoolId: "school", minPercent: 33, gpa: 1, grade: "D", remark: "" },
    ]);
  });

  it("parses ImportResult style", async () => {
    const data = {
      school: {
        id: "school",
        name: "Test",
        village: "",
        postOffice: "",
        upazila: "",
        district: "",
      },
      classes: [{ id: 1, name: "প্রথম", subjects: [] }],
      gradingScale: [
        { schoolId: "school", minPercent: 0, gpa: 0, grade: "F", remark: "" },
      ],
      students: [{ id: "1_1", classId: 1, roll: 1, name: "Rahim", marks: {} }],
    };
    const file = jsonFile(data);
    const result = await importJsonFile(file);
    expect(result.students).toHaveLength(1);
    expect(result.students[0]?.name).toBe("Rahim");
  });

  it("parses ImportResult style with invalid students, duplicates, and default fallbacks", async () => {
    // Clear school and gradingScale to test fallbacks
    await db.school.clear();
    await db.gradingScale.clear();
    await db.classes.clear();

    const data = {
      students: [
        {
          name: "Valid Student",
          classId: 1,
          roll: 1,
          guardian: "Father",
          village: "Village",
        },
        { name: "", classId: 1, roll: 2 }, // missing name
        { name: "No Class", roll: 3 }, // missing class
        { name: "No Roll", classId: 1 }, // missing roll
        { name: "Duplicate", classId: 1, roll: 1 }, // duplicate roll in class 1
      ],
    };
    const file = jsonFile(data);
    const result = await importJsonFile(file);
    expect(result.students).toHaveLength(1);
    expect(result.students[0]?.name).toBe("Valid Student");
    expect(result.students[0]?.guardian).toBe("Father");
    expect(result.students[0]?.village).toBe("Village");
    expect(result.issues.length).toBe(4);
    expect(result.school.id).toBe("school");
    expect(result.gradingScale.length).toBeGreaterThan(0);
    expect(result.classes.length).toBeGreaterThan(0);
  });

  it("throws when simple student array has zero valid students", async () => {
    const arr = [
      { classId: 1, roll: 1, name: "" }, // missing name
      { classId: 1, roll: 2, name: "   " }, // whitespace name
    ];
    const file = jsonFile(arr);
    await expect(importJsonFile(file)).rejects.toThrow(
      "JSON অ্যারে থেকে কোনো শিক্ষার্থী পাওয়া যায়নি",
    );
  });

  it("parses simple student array", async () => {
    const arr = [
      { classId: 1, roll: 2, name: "Karim", marks: {} },
      { classId: 1, roll: 2, name: "Karim Duplicate", marks: {} }, // duplicate branch
      { classId: 99, roll: 3, name: "Invalid Class", marks: {} }, // invalid classId branch
      { classId: 1, roll: 4, name: "", marks: {} }, // empty name branch
    ];
    const file = jsonFile(arr);
    const result = await importJsonFile(file);
    expect(result.students).toHaveLength(2);
    expect(result.issues.length).toBeGreaterThan(0);
  });

  it("throws on invalid JSON", async () => {
    const file = new File(["not json"], "bad.json", {
      type: "application/json",
    });
    await expect(importJsonFile(file)).rejects.toThrow();
  });

  it("throws on empty students", async () => {
    const file = jsonFile({
      school: {},
      classes: [],
      gradingScale: [],
      students: [],
    });
    await expect(importJsonFile(file)).rejects.toThrow();
  });

  it("parses Case 3: object containing students field", async () => {
    const data = {
      students: [{ classId: 2, roll: 5, name: "Sakib" }],
    };
    const file = jsonFile(data);
    const result = await importJsonFile(file);
    expect(result.students).toHaveLength(1);
    expect(result.students[0]?.name).toBe("Sakib");
  });

  it("throws on unrecognized JSON structure", async () => {
    const file = jsonFile({ unrelatedKey: 12345 });
    await expect(importJsonFile(file)).rejects.toThrow(
      "JSON ফরম্যাট চেনা যায়নি",
    );
  });

  it("throws on oversized JSON file (>10MB)", async () => {
    const bigFile = new File(["{}"], "huge.json", { type: "application/json" });
    Object.defineProperty(bigFile, "size", { value: 11 * 1024 * 1024 });
    await expect(importJsonFile(bigFile)).rejects.toThrow("ফাইলটি অনেক বড়");
  });

  it("exports JSON to file with download link", () => {
    const json = exportJsonFile({ test: 123 }, "custom.json");
    expect(json).toContain('"test": 123');
  });

  it("handles null, primitive, and malformed JSON shapes safely without uncaught TypeError", async () => {
    const fuzzInputs = [
      "null",
      "123",
      '"text"',
      "true",
      "[]",
      JSON.stringify([
        null,
        42,
        "bad",
        { name: null },
        { classId: 1, roll: 1, name: "Valid", marks: {} },
      ]),
      JSON.stringify({ students: [null, "bad"] }),
      JSON.stringify({
        school: null,
        classes: "not-array",
        students: "not-array",
      }),
    ];

    for (const [i, payload] of fuzzInputs.entries()) {
      const f = new File([payload], `fuzz-${i}.json`, {
        type: "application/json",
      });
      if (i === 5) {
        const parsed = await importJsonFile(f);
        expect(parsed.students).toHaveLength(1);
        expect(parsed.students[0]?.name).toBe("Valid");
      } else {
        await expect(importJsonFile(f)).rejects.toThrow();
      }
    }
  });
});

import { describe, expect, it } from "vitest";
import {
  buildTabulationSheetData,
  sanitizeSpreadsheetCell,
} from "./tabulationExport";
import type { ClassConfig, GradingScaleRow, School, Student } from "../types";

const SCHOOL: School = {
  id: "school_1",
  name: "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়",
  eiin: "110540",
  village: "বেজখণ্ড",
  postOffice: "বেজখণ্ড",
  upazila: "কালাই",
  district: "জয়পুরহাট",
  academicYear: "2026",
  session: "2026-2027",
  termWeights: { term1: 34, term2: 33, term3: 33 },
};

const CLASS_3: ClassConfig = {
  id: 3,
  name: "তৃতীয়",
  subjects: [
    { id: "sub_bn", name: "বাংলা", fullMarks: 100 },
    {
      id: "sub_health",
      name: "শারীরিক ও মানসিক স্বাস্থ্য সুরক্ষা",
      fullMarks: 100,
    },
  ],
};

const SCALE: GradingScaleRow[] = [
  { minPercent: 80, gpa: 5, grade: "A+", remark: "অতি উত্তম" },
  { minPercent: 70, gpa: 4, grade: "A", remark: "উত্তম" },
  { minPercent: 40, gpa: 2, grade: "C", remark: "সন্তোষজনক" },
  { minPercent: 0, gpa: 0, grade: "F", remark: "সহায়তা প্রয়োজন" },
];

const STUDENTS: Student[] = [
  {
    id: "3_1",
    classId: 3,
    roll: 1,
    name: "মেঘনা",
    guardian: "করিম মিয়া",
    phone: "01712345678",
    attendance: 92,
    marks: { বাংলা: 85, "শারীরিক ও মানসিক স্বাস্থ্য সুরক্ষা": 90 },
    termMarks: {
      term1: { বাংলা: 85, "শারীরিক ও মানসিক স্বাস্থ্য সুরক্ষা": 90 },
      split: {
        term1: {
          বাংলা: { formative: 26, summative: 59 },
          "শারীরিক ও মানসিক স্বাস্থ্য সুরক্ষা": { formative: 90, summative: 0 },
        },
      },
    },
  },
  {
    id: "3_2",
    classId: 3,
    roll: 2,
    name: "=SUM(A1:A2)",
    guardian: "+cmd|' /C calc'!A0",
    phone: "01812345678",
    attendance: 72,
    marks: { বাংলা: 30 },
    termMarks: { term1: { বাংলা: 30 } },
  },
];

describe("tabulationExport", () => {
  it("neutralizes Excel formula-injection characters in string cells", () => {
    expect(sanitizeSpreadsheetCell("=1+1")).toBe("'=1+1");
    expect(sanitizeSpreadsheetCell("+cmd")).toBe("'+cmd");
    expect(sanitizeSpreadsheetCell("-10")).toBe("'-10");
    expect(sanitizeSpreadsheetCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(sanitizeSpreadsheetCell("মেঘনা")).toBe("মেঘনা");
    expect(sanitizeSpreadsheetCell(85)).toBe(85);
  });

  it("builds term tabulation sheet with NCTB 2026 splits, <85% warning, and summary stats", () => {
    const data = buildTabulationSheetData({
      school: SCHOOL,
      classConfig: CLASS_3,
      students: STUDENTS,
      scale: SCALE,
      attendanceRecords: [],
      ranks: { "3_1": 1 },
      term: "term1",
    });

    expect(data.fileName).toBe("tabulation-class-3-term1-2026.xlsx");
    expect(data.headers).toContain("বাংলা (গাঠনিক ৩০)");
    expect(data.headers).toContain("বাংলা (সামষ্টিক ৭০)");
    expect(data.headers).toContain("বাংলা (মোট ১০০)");
    expect(data.headers).toContain(
      "শারীরিক ও মানসিক স্বাস্থ্য সুরক্ষা (ধারাবাহিক ১০০)",
    );

    expect(data.rows).toHaveLength(2);
    const row0 = data.rows[0]!;
    const row1 = data.rows[1]!;

    expect(row0[1]).toBe("মেঘনা");
    expect(row0).toContain(26);
    expect(row0).toContain(59);
    expect(row0).toContain(85);
    expect(row0).toContain("উত্তীর্ণ");
    expect(row0).toContain("স্বাভাবিক");

    expect(row1[1]).toBe("'=SUM(A1:A2)");
    expect(row1[2]).toBe("'+cmd|' /C calc'!A0");
    expect(String(row1[row1.length - 1])).toContain("উপস্থিতি < ৮৫%");

    const lowAttRow = data.summaryRows.find(
      (r) => r[0] === "৮৫%-এর কম উপস্থিতি (জন)",
    );
    expect(lowAttRow?.[1]).toBe(1);
  });

  it("builds annual tabulation sheet with 3-term percentages and annual summary", () => {
    const data = buildTabulationSheetData({
      school: SCHOOL,
      classConfig: CLASS_3,
      students: STUDENTS,
      scale: SCALE,
      attendanceRecords: [],
      ranks: { "3_1": 1 },
      term: "annual",
    });

    expect(data.fileName).toBe("tabulation-class-3-annual-2026.xlsx");
    expect(data.headers).toContain("১ম প্রান্তিক (%)");
    expect(data.headers).toContain("২য় প্রান্তিক (%)");
    expect(data.headers).toContain("৩য় প্রান্তিক (%)");
    expect(data.rows).toHaveLength(2);
  });
});

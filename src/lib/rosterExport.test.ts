import { describe, expect, it } from "vitest";
import { buildRosterSheetData } from "./rosterExport";
import type { ClassConfig, School, Student } from "../types";

const CLASS_CFG: ClassConfig = {
  id: 3,
  name: "তৃতীয়",
  subjects: [],
};

const SCHOOL: School = {
  id: "school",
  name: "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়",
  village: "বেজখণ্ড",
  postOffice: "মাতরাই",
  upazila: "কালাই",
  district: "জয়পুরহাট",
  academicYear: "2026",
};

const STUDENTS: Student[] = [
  {
    id: "3_2",
    classId: 3,
    roll: 2,
    name: "=CMD('calc')",
    gender: "female",
    guardian: "রহিমা বেগম",
    phone: "01711000002",
    village: "বেজখণ্ড",
    specialNeeds: true,
    attendance: 92,
    marks: {},
  },
  {
    id: "3_1",
    classId: 3,
    roll: 1,
    name: "আরিফ",
    gender: "male",
    guardian: "করিম মিয়া",
    section: "ক",
    dob: "2018-04-12",
    religion: "ইসলাম",
    bloodGroup: "O+",
    attendance: 84,
    marks: {},
  },
  {
    id: "4_1",
    classId: 4,
    roll: 1,
    name: "অন্য শ্রেণি",
    marks: {},
  },
];

describe("buildRosterSheetData", () => {
  it("sorts by roll, filters class, sanitizes formulas, and computes summary counts", () => {
    const data = buildRosterSheetData({
      school: SCHOOL,
      classConfig: CLASS_CFG,
      students: STUDENTS,
    });

    expect(data.fileName).toBe("roster-class-3.xlsx");
    expect(data.rows).toHaveLength(2);
    // Roll 1 comes first
    expect(data.rows[0]?.[0]).toBe(1);
    expect(data.rows[0]?.[1]).toBe("আরিফ");
    expect(data.rows[0]?.[2]).toBe("ছাত্র");
    expect(data.rows[0]?.[5]).toBe("—");
    expect(data.rows[0]?.[10]).toBe("না");

    // Roll 2 formula-sanitized and specialNeeds flagged
    expect(data.rows[1]?.[0]).toBe(2);
    expect(String(data.rows[1]?.[1])).toMatch(/^'=CMD/);
    expect(data.rows[1]?.[2]).toBe("ছাত্রী");
    expect(data.rows[1]?.[5]).toBe("01711000002");
    expect(data.rows[1]?.[10]).toBe("হ্যাঁ (৩৩% পাস)");

    // Summary sheet counts
    const summaryMap = new Map(data.summaryRows.map((r) => [r[0], r[1]]));
    expect(summaryMap.get("মোট শিক্ষার্থী")).toBe(2);
    expect(summaryMap.get("ছাত্র")).toBe(1);
    expect(summaryMap.get("ছাত্রী")).toBe(1);
    expect(summaryMap.get("বিশেষ চাহিদাসম্পন্ন (৩৩% পাস)")).toBe(1);
    expect(summaryMap.get("অভিভাবকের মোবাইল সংরক্ষিত")).toBe(1);
    expect(summaryMap.get("মোবাইল নম্বর অনুপস্থিত")).toBe(1);
  });
});

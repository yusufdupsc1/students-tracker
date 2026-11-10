import { describe, expect, it } from "vitest";
import {
  buildMonthlyAttendanceSheetData,
  getDaysInMonth,
} from "./monthlyAttendanceExport";
import type { AttendanceRecord, ClassConfig, School, Student } from "../types";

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
};

const CLASS_1: ClassConfig = { id: 1, name: "প্রথম", subjects: [] };

const STUDENTS: Student[] = [
  { id: "1_1", classId: 1, roll: 1, name: "আরিফ", marks: {} },
  { id: "1_2", classId: 1, roll: 2, name: "=HYPERLINK()", marks: {} },
];

const RECORDS: AttendanceRecord[] = [
  {
    id: "r1",
    studentId: "1_1",
    classId: 1,
    date: "2026-12-01",
    status: "present",
    updatedAt: "2026-12-01T09:00:00Z",
  },
  {
    id: "r2",
    studentId: "1_1",
    classId: 1,
    date: "2026-12-02",
    status: "present",
    updatedAt: "2026-12-02T09:00:00Z",
  },
  {
    id: "r3",
    studentId: "1_2",
    classId: 1,
    date: "2026-12-01",
    status: "absent",
    updatedAt: "2026-12-01T09:00:00Z",
  },
  {
    id: "r4",
    studentId: "1_2",
    classId: 1,
    date: "2026-12-02",
    status: "leave",
    updatedAt: "2026-12-02T09:00:00Z",
  },
];

describe("monthlyAttendanceExport", () => {
  it("computes accurate day counts including leap years", () => {
    expect(getDaysInMonth("2024-02")).toBe(29);
    expect(getDaysInMonth("2026-02")).toBe(28);
    expect(getDaysInMonth("2026-04")).toBe(30);
    expect(getDaysInMonth("2026-12")).toBe(31);
  });

  it("builds Day 1-31 grid with Bengali status codes, <85% alert, and formula-injection guard", () => {
    const data = buildMonthlyAttendanceSheetData({
      school: SCHOOL,
      classConfig: CLASS_1,
      students: STUDENTS,
      attendanceRecords: RECORDS,
      yearMonth: "2026-12",
    });

    expect(data.fileName).toBe("attendance-class-1-2026-12.xlsx");
    expect(data.rows).toHaveLength(2);

    const r0 = data.rows[0]!;
    const r1 = data.rows[1]!;

    // Student 1: Day 1 = উ (present), Day 2 = বি (late), 100% attendance
    expect(r0[1]).toBe("আরিফ");
    expect(r0[2]).toBe("উ");
    expect(r0[3]).toBe("উ");
    expect(r0[r0.length - 2]).toBe(100);
    expect(r0[r0.length - 1]).toBe("স্বাভাবিক");

    // Student 2: formula sanitized, Day 1 = অ (absent), Day 2 = ছ (leave), 0% attendance (<85%)
    expect(r1[1]).toBe("'=HYPERLINK()");
    expect(r1[2]).toBe("অ");
    expect(r1[3]).toBe("ছ");
    expect(r1[r1.length - 2]).toBe(0);
    expect(r1[r1.length - 1]).toBe("উপস্থিতি < ৮৫%");

    const lowAtt = data.summaryRows.find(
      (r) => r[0] === "৮৫%-এর কম উপস্থিতি (জন)",
    );
    expect(lowAtt?.[1]).toBe(1);
  });
});

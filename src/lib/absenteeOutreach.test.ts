import { describe, expect, it } from "vitest";
import {
  buildAbsenteeNoticeMessage,
  computeConsecutiveAbsentDays,
  findAbsenteesForDate,
} from "./absenteeOutreach";
import type { AttendanceRecord, ClassConfig, Student } from "../types";

const CLASSES: ClassConfig[] = [
  { id: 1, name: "প্রথম", subjects: [] },
  { id: 2, name: "দ্বিতীয়", subjects: [] },
];

const STUDENTS: Student[] = [
  { id: "1_1", classId: 1, roll: 1, name: "আরিফ", marks: {} },
  { id: "1_2", classId: 1, roll: 2, name: "মেঘনা", marks: {} },
  { id: "2_1", classId: 2, roll: 1, name: "রাফি", marks: {} },
];

const RECORDS: AttendanceRecord[] = [
  {
    id: "r1",
    studentId: "1_1",
    classId: 1,
    date: "2026-12-23",
    status: "absent",
    updatedAt: "2026-12-25T09:00:00Z",
  },
  {
    id: "r2",
    studentId: "1_1",
    classId: 1,
    date: "2026-12-24",
    status: "absent",
    updatedAt: "2026-12-25T09:00:00Z",
  },
  {
    id: "r3",
    studentId: "1_1",
    classId: 1,
    date: "2026-12-25",
    status: "absent",
    updatedAt: "2026-12-25T09:00:00Z",
  },
  {
    id: "r4",
    studentId: "1_2",
    classId: 1,
    date: "2026-12-24",
    status: "present",
    updatedAt: "2026-12-25T09:00:00Z",
  },
  {
    id: "r5",
    studentId: "1_2",
    classId: 1,
    date: "2026-12-25",
    status: "absent",
    updatedAt: "2026-12-25T09:00:00Z",
  },
  {
    id: "r6",
    studentId: "2_1",
    classId: 2,
    date: "2026-12-25",
    status: "present",
    updatedAt: "2026-12-25T09:00:00Z",
  },
];

describe("absenteeOutreach", () => {
  it("computes consecutive absent days up to targetDate", () => {
    const arif = RECORDS.filter((r) => r.studentId === "1_1");
    expect(computeConsecutiveAbsentDays(arif, "2026-12-25")).toBe(3);

    const meghna = RECORDS.filter((r) => r.studentId === "1_2");
    expect(computeConsecutiveAbsentDays(meghna, "2026-12-25")).toBe(1);
  });

  it("finds today absentees sorted by highest consecutive absent streak first", () => {
    const list = findAbsenteesForDate({
      students: STUDENTS,
      classes: CLASSES,
      attendanceRecords: RECORDS,
      targetDate: "2026-12-25",
    });

    expect(list).toHaveLength(2);
    expect(list[0]?.student.id).toBe("1_1");
    expect(list[0]?.consecutiveAbsentDays).toBe(3);
    expect(list[1]?.student.id).toBe("1_2");
    expect(list[1]?.consecutiveAbsentDays).toBe(1);
  });

  it("builds a polite Bengali absentee notice including multi-day streak warning", () => {
    const msg = buildAbsenteeNoticeMessage({
      student: STUDENTS[0]!,
      className: "প্রথম",
      schoolName: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
      date: "2026-12-25",
      consecutiveAbsentDays: 3,
    });
    expect(msg).toContain("বেজখণ্ড সঃ প্রাঃ বিদ্যালয়");
    expect(msg).toContain("আরিফ");
    expect(msg).toContain("টানা ৩ দিন");
  });
});

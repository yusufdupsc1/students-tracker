import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ClassTabulationSheet } from "./ClassTabulationSheet";
import {
  MonthlyAttendanceRegister,
  STIPEND_MIN_ATTENDANCE_PERCENT,
} from "./MonthlyAttendanceRegister";
import type {
  AttendanceRecord,
  ClassConfig,
  GradingScaleRow,
  School,
  Student,
} from "../../types";

const SCHOOL: School = {
  id: "school",
  name: "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়",
  village: "বেজখণ্ড",
  postOffice: "মাতরাই",
  upazila: "কালাই",
  district: "জয়পুরহাট",
  academicYear: "2026",
  headTeacherName: "প্রধান শিক্ষক মহোদয়",
};

const CLASS_CONFIG: ClassConfig = {
  schoolId: "school",
  id: 1,
  name: "প্রথম শ্রেণি",
  subjects: [
    { id: "bn", name: "বাংলা", fullMarks: 50 },
    { id: "en", name: "English", fullMarks: 50 },
  ],
};

const SCALE: GradingScaleRow[] = [
  { schoolId: "school", minPercent: 0, gpa: 0, grade: "F", remark: "অনুত্তীর্ণ" },
  {
    schoolId: "school",
    minPercent: 40,
    gpa: 2,
    grade: "C",
    remark: "সন্তোষজনক",
  },
  {
    schoolId: "school",
    minPercent: 80,
    gpa: 5,
    grade: "A+",
    remark: "অসাধারণ",
  },
];

const STUDENTS: Student[] = [
  {
    schoolId: "school",
    id: "1_1",
    classId: 1,
    roll: 1,
    name: "মেঘনা",
    marks: { বাংলা: 46, English: 44 },
    termMarks: { term1: { বাংলা: 46, English: 44 } },
  },
  {
    schoolId: "school",
    id: "1_2",
    classId: 1,
    roll: 2,
    name: "রওজা",
    marks: { বাংলা: 15, English: 10 },
    termMarks: { term1: { বাংলা: 15, English: 10 } },
  },
];

const ATTENDANCE: AttendanceRecord[] = [
  // মেঘনা: 4 present, 1 absent => 80% (stipend eligible)
  {
    id: "a1",
    schoolId: "school",
    classId: 1,
    studentId: "1_1",
    date: "2026-12-01",
    status: "present",
    updatedAt: "2026-12-01T09:00:00Z",
  },
  {
    id: "a2",
    schoolId: "school",
    classId: 1,
    studentId: "1_1",
    date: "2026-12-02",
    status: "present",
    updatedAt: "2026-12-01T09:00:00Z",
  },
  {
    id: "a3",
    schoolId: "school",
    classId: 1,
    studentId: "1_1",
    date: "2026-12-03",
    status: "present",
    updatedAt: "2026-12-01T09:00:00Z",
  },
  {
    id: "a4",
    schoolId: "school",
    classId: 1,
    studentId: "1_1",
    date: "2026-12-04",
    status: "present",
    updatedAt: "2026-12-01T09:00:00Z",
  },
  {
    id: "a5",
    schoolId: "school",
    classId: 1,
    studentId: "1_1",
    date: "2026-12-05",
    status: "absent",
    updatedAt: "2026-12-01T09:00:00Z",
  },
  // রওজা: 2 present, 3 absent => 40% (stipend at-risk)
  {
    id: "b1",
    schoolId: "school",
    classId: 1,
    studentId: "1_2",
    date: "2026-12-01",
    status: "present",
    updatedAt: "2026-12-01T09:00:00Z",
  },
  {
    id: "b2",
    schoolId: "school",
    classId: 1,
    studentId: "1_2",
    date: "2026-12-02",
    status: "present",
    updatedAt: "2026-12-01T09:00:00Z",
  },
  {
    id: "b3",
    schoolId: "school",
    classId: 1,
    studentId: "1_2",
    date: "2026-12-03",
    status: "absent",
    updatedAt: "2026-12-01T09:00:00Z",
  },
  {
    id: "b4",
    schoolId: "school",
    classId: 1,
    studentId: "1_2",
    date: "2026-12-04",
    status: "absent",
    updatedAt: "2026-12-01T09:00:00Z",
  },
  {
    id: "b5",
    schoolId: "school",
    classId: 1,
    studentId: "1_2",
    date: "2026-12-05",
    status: "absent",
    updatedAt: "2026-12-01T09:00:00Z",
  },
];

describe("ClassTabulationSheet & MonthlyAttendanceRegister", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders ClassTabulationSheet with school header, subject marks, ranks, and pass/fail badges", () => {
    render(
      <ClassTabulationSheet
        school={SCHOOL}
        classConfig={CLASS_CONFIG}
        students={STUDENTS}
        scale={SCALE}
        attendanceRecords={ATTENDANCE}
        ranks={{ "1_1": 1 }}
        term="term1"
      />,
    );

    expect(screen.getByText("ট্যাবুলেশন শিট")).toBeTruthy();
    expect(screen.getByText("মেঘনা")).toBeTruthy();
    expect(screen.getByText("রওজা")).toBeTruthy();
    expect(screen.getByText("উত্তীর্ণ")).toBeTruthy();
    expect(screen.getByText("অনুত্তীর্ণ")).toBeTruthy();
    expect(screen.getByText("সহকারী উপজেলা শিক্ষা অফিসার (ATEO)")).toBeTruthy();
  });

  it("renders MonthlyAttendanceRegister and filters by 80% stipend eligibility", () => {
    expect(STIPEND_MIN_ATTENDANCE_PERCENT).toBe(80);
    const onExport = vi.fn();

    render(
      <MonthlyAttendanceRegister
        school={SCHOOL}
        classes={[CLASS_CONFIG]}
        selectedClass={CLASS_CONFIG}
        onClassChange={vi.fn()}
        yearMonth="2026-12"
        onYearMonthChange={vi.fn()}
        students={STUDENTS}
        attendanceRecords={ATTENDANCE}
        exportingXlsx={false}
        onExportXlsx={onExport}
      />,
    );

    expect(screen.getByText("মেঘনা")).toBeTruthy();
    expect(screen.getByText("রওজা")).toBeTruthy();
    expect(screen.getByText("যোগ্য")).toBeTruthy();
    expect(screen.getByText("ঝুঁকি")).toBeTruthy();

    // Filter to at-risk (< 80%) only
    fireEvent.click(screen.getByRole("button", { name: /উপবৃত্তি ঝুঁকি/ }));
    expect(screen.queryByText("মেঘনা")).toBeNull();
    expect(screen.getByText("রওজা")).toBeTruthy();

    // Filter to eligible (>= 80%) only
    fireEvent.click(screen.getByRole("button", { name: /উপবৃত্তি যোগ্য/ }));
    expect(screen.getByText("মেঘনা")).toBeTruthy();
    expect(screen.queryByText("রওজা")).toBeNull();
  });
});

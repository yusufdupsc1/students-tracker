import { describe, expect, it } from "vitest";
import { resolveStudentDocumentContext } from "./studentDocuments";
import type {
  AttendanceRecord,
  ClassConfig,
  GradingScaleRow,
  School,
  Student,
} from "../types";

const SCHOOL: School = {
  id: "school",
  name: "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়",
  village: "বেজখণ্ড",
  postOffice: "মাতরাই",
  upazila: "কালাই",
  district: "জয়পুরহাট",
  academicYear: "2026",
  eiin: "910203",
  headTeacherName: "মোঃ ইউসুফ আলী",
  classTeacherName: "নাজমা আক্তার",
};

const CLASSES: ClassConfig[] = [
  {
    id: 3,
    name: "তৃতীয়",
    subjects: [
      { id: "s1", name: "বাংলা", fullMarks: 100 },
      { id: "s2", name: "গণিত", fullMarks: 100 },
    ],
  },
  { id: 4, name: "চতুর্থ", subjects: [] },
];

const SCALE: GradingScaleRow[] = [
  { minPercent: 80, gpa: 5, grade: "A+", remark: "অতি উত্তম" },
  { minPercent: 40, gpa: 2, grade: "C", remark: "সন্তোষজনক" },
  { minPercent: 0, gpa: 0, grade: "F", remark: "সহায়তা প্রয়োজন" },
];

describe("resolveStudentDocumentContext", () => {
  it("dynamically computes school metadata, attendance %, GPA, and next class", () => {
    const student: Student = {
      id: "3_1",
      classId: 3,
      roll: 1,
      name: "আরিফ",
      guardian: "করিম মিয়া",
      village: "বেজখণ্ড",
      religion: "Islam",
      gender: "male",
      marks: { বাংলা: 85, গণিত: 90 },
      termMarks: { term1: { বাংলা: 85, গণিত: 90 } },
    };
    const attendance: AttendanceRecord[] = [
      {
        id: "a1",
        date: "2026-03-01",
        classId: 3,
        studentId: "3_1",
        status: "present",
        updatedAt: "2026-03-01T00:00:00Z",
      },
      {
        id: "a2",
        date: "2026-03-02",
        classId: 3,
        studentId: "3_1",
        status: "present",
        updatedAt: "2026-03-01T00:00:00Z",
      },
      {
        id: "a3",
        date: "2026-03-03",
        classId: 3,
        studentId: "3_1",
        status: "absent",
        updatedAt: "2026-03-01T00:00:00Z",
      },
      {
        id: "a4",
        date: "2026-03-04",
        classId: 3,
        studentId: "3_1",
        status: "present",
        updatedAt: "2026-03-01T00:00:00Z",
      },
    ];

    const ctx = resolveStudentDocumentContext({
      student,
      school: SCHOOL,
      classes: CLASSES,
      scale: SCALE,
      attendanceRecords: attendance,
    });

    expect(ctx.schoolName).toBe("বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়");
    expect(ctx.className).toBe("তৃতীয়");
    expect(ctx.nextClassName).toBe("চতুর্থ");
    expect(ctx.religionBn).toBe("ইসলাম");
    expect(ctx.attendancePct).toBe(75);
    expect(ctx.academicGrade).toBe("A+");
    expect(ctx.academicGpa).toBe(5);
    expect(ctx.academicResult).toBe("Pass");
    expect(ctx.headTeacherName).toBe("মোঃ ইউসুফ আলী");
    expect(ctx.classTeacherName).toBe("নাজমা আক্তার");
  });
});

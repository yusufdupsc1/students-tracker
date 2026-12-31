import { describe, expect, it } from "vitest";
import {
  buildGuardianFollowupMessage,
  findAtRiskStudents,
} from "./atRiskStudents";
import type { ClassConfig, GradingScaleRow, Student } from "../types";

const CLASSES: ClassConfig[] = [
  {
    id: 3,
    name: "তৃতীয়",
    subjects: [
      { id: "bn", name: "বাংলা", fullMarks: 100 },
      { id: "math", name: "গণিত", fullMarks: 100 },
    ],
  },
];

const SCALE: GradingScaleRow[] = [
  { minPercent: 80, gpa: 5, grade: "A+", remark: "অতি উত্তম" },
  { minPercent: 40, gpa: 2, grade: "C", remark: "সন্তোষজনক" },
  { minPercent: 0, gpa: 0, grade: "F", remark: "সহায়তা প্রয়োজন" },
];

const STUDENTS: Student[] = [
  {
    id: "3_1",
    classId: 3,
    roll: 1,
    name: "সুস্থ শিক্ষার্থী",
    attendance: 95,
    marks: { বাংলা: 85, গণিত: 90 },
    termMarks: { term1: { বাংলা: 85, গণিত: 90 } },
  },
  {
    id: "3_2",
    classId: 3,
    roll: 2,
    name: "কম উপস্থিতি",
    attendance: 72,
    marks: { বাংলা: 60, গণিত: 65 },
    termMarks: { term1: { বাংলা: 60, গণিত: 65 } },
  },
  {
    id: "3_3",
    classId: 3,
    roll: 3,
    name: "উভয় ঝুঁকি",
    attendance: 60,
    marks: { বাংলা: 20, গণিত: 30 },
    termMarks: { term1: { বাংলা: 20, গণিত: 30 } },
  },
];

describe("atRiskStudents", () => {
  it("flags <85% attendance and academic failure, prioritizing dual-risk students first", () => {
    const flagged = findAtRiskStudents({
      students: STUDENTS,
      classes: CLASSES,
      scale: SCALE,
      attendanceRecords: [],
      term: "term1",
    });

    expect(flagged).toHaveLength(2);
    expect(flagged[0]?.student.id).toBe("3_3");
    expect(flagged[0]?.lowAttendance).toBe(true);
    expect(flagged[0]?.academicFail).toBe(true);

    expect(flagged[1]?.student.id).toBe("3_2");
    expect(flagged[1]?.lowAttendance).toBe(true);
    expect(flagged[1]?.academicFail).toBe(false);
  });

  it("builds a polite Bengali guardian follow-up WhatsApp message", () => {
    const msg = buildGuardianFollowupMessage({
      student: STUDENTS[2]!,
      className: "তৃতীয়",
      schoolName: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
      attendancePct: 60,
      academicFail: true,
    });
    expect(msg).toContain("বেজখণ্ড সঃ প্রাঃ বিদ্যালয়");
    expect(msg).toContain("উভয় ঝুঁকি");
    expect(msg).toContain("উপস্থিতি ৬০%");
    expect(msg).toContain("অতিরিক্ত সহায়তা প্রয়োজন");
  });

  it("groups live attendanceRecords, handles empty scale & tie-breakers, and falls back cleanly on outreach copy", () => {
    const extraStudents: Student[] = [
      {
        id: "3_10",
        classId: 99,
        roll: 10,
        name: "অজানা শ্রেণি",
        attendance: 20,
        marks: {},
      },
      {
        id: "3_11",
        classId: 3,
        roll: 11,
        name: "ফেল এ",
        marks: { বাংলা: 20, গণিত: 20 },
        termMarks: { term1: { বাংলা: 20, গণিত: 20 } },
      },
      {
        id: "3_12",
        classId: 3,
        roll: 12,
        name: "ফেল বি",
        marks: { বাংলা: 10, গণিত: 10 },
        termMarks: { term1: { বাংলা: 10, গণিত: 10 } },
      },
    ];
    const records = [
      {
        id: "r1",
        studentId: "3_11",
        classId: 3,
        date: "2026-03-01",
        status: "present" as const,
        updatedAt: "2026-03-01T00:00:00.000Z",
      },
      {
        id: "r2",
        studentId: "3_11",
        classId: 3,
        date: "2026-03-02",
        status: "present" as const,
        updatedAt: "2026-03-01T00:00:00.000Z",
      },
    ];
    const flagged = findAtRiskStudents({
      students: extraStudents,
      classes: CLASSES,
      scale: SCALE,
      attendanceRecords: records,
    });
    expect(flagged.map((f) => f.student.id)).toEqual(["3_12", "3_11"]);

    const emptyScaleFlagged = findAtRiskStudents({
      students: extraStudents,
      classes: CLASSES,
      scale: [],
      attendanceRecords: [],
    });
    expect(emptyScaleFlagged).toHaveLength(0);

    const fallbackMsg = buildGuardianFollowupMessage({
      student: extraStudents[1]!,
      className: "তৃতীয়",
      attendancePct: null,
      academicFail: false,
    });
    expect(fallbackMsg).toContain("সরকারি প্রাথমিক বিদ্যালয়");
    expect(fallbackMsg).toContain("নিয়মিত খোঁজখবর");
  });
});

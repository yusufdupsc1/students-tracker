import { describe, it, expect } from "vitest";
import {
  subjectRow,
  promotionLabel,
  getPhaseAvg,
  computeAllFlnPhaseAvgs,
  getOverallPhaseAvg,
  incompleteStudents,
} from "./reportCard";
import type {
  ClassConfig,
  FLNPhaseRecord,
  GradingScaleRow,
  Student,
} from "../types";

const SCALE: GradingScaleRow[] = [
  { schoolId: "school", minPercent: 0, gpa: 0, grade: "F", remark: "দুর্বল" },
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

describe("reportCard helpers", () => {
  it("formats dash placeholders when obtained mark is null", () => {
    expect(subjectRow("বাংলা", 100, null, SCALE)).toEqual({
      name: "বাংলা",
      full: 100,
      formativeFull: 50,
      summativeFull: 50,
      formativePct: 50,
      summativePct: 50,
      formativeOnly: false,
      formative: "—",
      summative: "—",
      obtained: "—",
      pct: "—",
      gpa: "—",
      grade: "—",
      status: "—",
      remark: "—",
    });
  });

  it("computes pct, gpa, grade, status, and remark for numeric marks", () => {
    const passRow = subjectRow("বাংলা", 50, 45, SCALE);
    expect(passRow).toEqual({
      name: "বাংলা",
      full: 50,
      formativeFull: 25,
      summativeFull: 25,
      formativePct: 50,
      summativePct: 50,
      formativeOnly: false,
      formative: "—",
      summative: "—",
      obtained: "45",
      pct: "90.00",
      gpa: "5.00",
      grade: "A+",
      status: "Pass",
      remark: "অসাধারণ",
    });

    const splitRow = subjectRow("বাংলা", 100, 88, SCALE, {
      classId: 4,
      split: { formative: 26, summative: 62 },
    });
    expect(splitRow.formative).toBe("26");
    expect(splitRow.summative).toBe("62");
    expect(splitRow.formativeFull).toBe(30);
    expect(splitRow.summativeFull).toBe(70);
    expect(splitRow.formativePct).toBe(30);
    expect(splitRow.summativePct).toBe(70);
    expect(splitRow.formativeOnly).toBe(false);

    const formativeOnlyRow = subjectRow("শিল্পকলা", 100, 92, SCALE, {
      classId: 3,
    });
    expect(formativeOnlyRow.formativeOnly).toBe(true);
    expect(formativeOnlyRow.formativeFull).toBe(100);
    expect(formativeOnlyRow.summativeFull).toBe(0);
    expect(formativeOnlyRow.formative).toBe("92");
    expect(formativeOnlyRow.summative).toBe("—");

    const failRow = subjectRow("গণিত", 100, 30, SCALE);
    expect(failRow.status).toBe("Fail");
    expect(failRow.grade).toBe("F");
  });

  it("maps result to Bengali/English promotion label", () => {
    expect(promotionLabel("Pass")).toBe("উত্তীর্ণ (Promoted)");
    expect(promotionLabel("Fail")).toBe("অনুত্তীর্ণ (Not Promoted)");
    expect(promotionLabel("Incomplete")).toBe("মুলতুবি (Pending)");
  });

  it("computes phase and overall FLN averages across subjects", () => {
    const student: Student = {
      schoolId: "school",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "আয়েশা",
      marks: {},
    };
    const flnRecords: FLNPhaseRecord[] = [
      {
        schoolId: "school",
        id: "1_1_baseline_bangla",
        studentId: "1_1",
        classId: 1,
        roll: 1,
        phase: "baseline",
        subject: "bangla",
        scores: { bn_1: 15 },
      },
    ];
    expect(getPhaseAvg(flnRecords, student, "bangla", "baseline")).toBeTypeOf(
      "number",
    );
    const avgs = computeAllFlnPhaseAvgs(flnRecords, student);
    expect(avgs.baseline.math).toBeNull();
    expect(getOverallPhaseAvg(avgs, "midline")).toBeNull();
    expect(getOverallPhaseAvg(avgs, "baseline")).toBe(avgs.baseline.bangla);
  });

  it("detects missing term marks and missing FLN subjects in preflight check", () => {
    const classConfig: ClassConfig = {
      schoolId: "school",
      id: 1,
      name: "প্রথম",
      subjects: [
        { id: "bn", name: "বাংলা", fullMarks: 50 },
        { id: "en", name: "English", fullMarks: 50 },
      ],
    };
    const students: Student[] = [
      {
        schoolId: "school",
        id: "1_1",
        classId: 1,
        roll: 1,
        name: "রাকিব",
        marks: { বাংলা: 40 },
        termMarks: { term1: { বাংলা: 40 } },
      },
    ];
    const missing = incompleteStudents(students, classConfig, "term1", []);
    expect(missing).toHaveLength(1);
    expect(missing[0]?.missing).toEqual([
      "English",
      "bangla FLN",
      "math FLN",
      "english FLN",
    ]);
  });
});

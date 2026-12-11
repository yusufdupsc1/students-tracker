import { describe, it, expect } from "vitest";
import { isUuid } from "../domain";
import { parseAndValidateStudentDraft } from "./studentDraft";
import type { ClassConfig, Student } from "../types";

const classes: ClassConfig[] = [
  {
    schoolId: "school-a",
    id: 1,
    name: "প্রথম",
    subjects: [{ id: "bangla", name: "বাংলা", fullMarks: 50 }],
  },
];

const existingStudents: Student[] = [
  {
    schoolId: "school-a",
    id: "1_1",
    classId: 1,
    roll: 1,
    name: "রহিম",
    marks: {},
  },
];

describe("parseAndValidateStudentDraft", () => {
  it("parses valid Bengali/English numerals, preserves null vs 0, and returns canonical ID", () => {
    const firstCls = classes[0];
    if (!firstCls) throw new Error("Expected fixture class");
    const res = parseAndValidateStudentDraft(
      {
        schoolId: "school-a",
        classId: 1,
        rollRaw: "২",
        name: " করিম ",
        attendanceRaw: "৯৫.৫",
        marksRaw: { বাংলা: "০" },
      },
      {
        activeSubjects: firstCls.subjects,
        classesInSchool: classes,
        existingStudentsInClass: existingStudents,
      },
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(isUuid(res.value.id)).toBe(true);
      expect(res.value.roll).toBe(2);
      expect(res.value.name).toBe("করিম");
      expect(res.value.attendance).toBe(95.5);
      expect(res.value.marks["বাংলা"]).toBe(0);
    }

    const blankMark = parseAndValidateStudentDraft(
      {
        schoolId: "school-a",
        classId: 1,
        rollRaw: "3",
        name: "সালমা",
        attendanceRaw: "",
        marksRaw: { বাংলা: "" },
      },
      {
        activeSubjects: firstCls.subjects,
        classesInSchool: classes,
        existingStudentsInClass: existingStudents,
      },
    );
    expect(blankMark.ok).toBe(true);
    if (blankMark.ok) {
      expect(blankMark.value.marks["বাংলা"]).toBeNull();
      expect(blankMark.value.attendance).toBeUndefined();
    }
  });

  it("rejects class outside school, duplicate roll, out-of-range attendance/marks, and invalid roll/name", () => {
    const firstCls = classes[0];
    if (!firstCls) throw new Error("Expected fixture class");
    expect(
      parseAndValidateStudentDraft(
        {
          schoolId: "school-b",
          classId: 1,
          rollRaw: "2",
          name: "X",
          attendanceRaw: "",
          marksRaw: {},
        },
        { activeSubjects: firstCls.subjects, classesInSchool: classes },
      ).ok,
    ).toBe(false);

    expect(
      parseAndValidateStudentDraft(
        {
          schoolId: "school-a",
          classId: 1,
          rollRaw: "1",
          name: "X",
          attendanceRaw: "",
          marksRaw: {},
        },
        {
          activeSubjects: firstCls.subjects,
          classesInSchool: classes,
          existingStudentsInClass: existingStudents,
        },
      ).ok,
    ).toBe(false);

    expect(
      parseAndValidateStudentDraft(
        {
          schoolId: "school-a",
          classId: 1,
          rollRaw: "0",
          name: "X",
          attendanceRaw: "",
          marksRaw: {},
        },
        { activeSubjects: firstCls.subjects },
      ).ok,
    ).toBe(false);

    const defaultSubjects = firstCls.subjects;
    expect(
      parseAndValidateStudentDraft(
        {
          schoolId: "school-a",
          classId: 1,
          rollRaw: "5",
          name: "   ",
          attendanceRaw: "",
          marksRaw: {},
        },
        { activeSubjects: defaultSubjects },
      ).ok,
    ).toBe(false);

    expect(
      parseAndValidateStudentDraft(
        {
          schoolId: "school-a",
          classId: 1,
          rollRaw: "5",
          name: "X",
          attendanceRaw: "105",
          marksRaw: {},
        },
        { activeSubjects: defaultSubjects },
      ).ok,
    ).toBe(false);

    expect(
      parseAndValidateStudentDraft(
        {
          schoolId: "   ",
          classId: 1,
          rollRaw: "5",
          name: "X",
          attendanceRaw: "",
          marksRaw: {},
        },
        { activeSubjects: defaultSubjects },
      ).ok,
    ).toBe(false);

    expect(
      parseAndValidateStudentDraft(
        {
          schoolId: "school-a",
          classId: 99,
          rollRaw: "5",
          name: "X",
          attendanceRaw: "",
          marksRaw: {},
        },
        { activeSubjects: defaultSubjects },
      ).ok,
    ).toBe(false);

    expect(
      parseAndValidateStudentDraft(
        {
          schoolId: "school-a",
          classId: 1,
          rollRaw: "5",
          name: "X",
          attendanceRaw: "",
          marksRaw: { বাংলা: "55" },
        },
        { activeSubjects: defaultSubjects },
      ).ok,
    ).toBe(false);
  });
});

import { describe, it, expect, beforeEach } from "vitest";
import { isUuid } from "../domain";
import { db } from "../db/schema";
import {
  saveFlnPhaseBatch,
  saveFlnRubricScores,
  saveStudentTermMarks,
  validateMarkInput,
} from "./marksEntry";
import type { ClassConfig, Student } from "../types";

const CLASS_1: ClassConfig = {
  schoolId: "school",
  id: 1,
  name: "প্রথম",
  subjects: [
    { id: "bn", name: "বাংলা", fullMarks: 50 },
    { id: "en", name: "English", fullMarks: 50 },
    { id: "mt", name: "গণিত", fullMarks: 50 },
    { id: "inactive", name: "চারু", fullMarks: 0 },
  ],
};

const STUDENT_1: Student = {
  schoolId: "school",
  id: "1_1",
  classId: 1,
  roll: 1,
  name: "মেঘনা",
  marks: {},
  termMarks: { term1: {}, term2: {}, term3: {} },
};

describe("marksEntry (T1 & T3)", () => {
  beforeEach(async () => {
    await db.students.clear();
    await db.flnPhases.clear();
    await db.students.put(STUDENT_1);
  });

  it("T1: saves term1 marks into db.students (both marks and termMarks.term1) and updates on repeat save", async () => {
    await saveStudentTermMarks({
      studentId: "1_1",
      classConfig: CLASS_1,
      term: "term1",
      rawMarks: { বাংলা: "৪২", English: "38", গণিত: "45" },
      requireAtLeastOne: true,
    });

    let stored = await db.students.get("1_1");
    expect(stored?.marks).toEqual({ বাংলা: 42, English: 38, গণিত: 45 });
    expect(stored?.termMarks?.term1).toEqual({
      বাংলা: 42,
      English: 38,
      গণিত: 45,
    });

    // Update a single subject without losing existing marks
    await saveStudentTermMarks({
      studentId: "1_1",
      classConfig: CLASS_1,
      term: "term1",
      rawMarks: { বাংলা: "48" },
    });
    stored = await db.students.get("1_1");
    expect(stored?.marks["বাংলা"]).toBe(48);
    expect(stored?.marks["English"]).toBe(38);
  });

  it("T1: saves term2 marks without overwriting term1 marks and creates/updates flnPhases record", async () => {
    await saveStudentTermMarks({
      studentId: "1_1",
      classConfig: CLASS_1,
      term: "term1",
      rawMarks: { বাংলা: "40" },
    });
    await saveStudentTermMarks({
      studentId: "1_1",
      classConfig: CLASS_1,
      term: "term2",
      rawMarks: { বাংলা: "47", ignoredSubject: "10" },
    });

    const stored = await db.students.get("1_1");
    expect(stored?.marks["বাংলা"]).toBe(40);
    expect(stored?.termMarks?.term2?.["বাংলা"]).toBe(47);

    const rec = await saveFlnRubricScores({
      student: STUDENT_1,
      phase: "baseline",
      subject: "bangla",
      rawScores: { bn_1: "৮", bn_2: "9" },
      requireAtLeastOne: true,
    });
    expect(isUuid(rec.id)).toBe(true);
    expect(rec.scores["bn_1"]).toBe(8);
    expect(rec.scores["bn_2"]).toBe(9);

    // Update existing FLN rubric record merges scores and preserves same UUID
    await saveFlnRubricScores({
      student: STUDENT_1,
      phase: "baseline",
      subject: "bangla",
      rawScores: { bn_1: "10", bn_2: "" },
    });
    const updatedRec = await db.flnPhases
      .where("[schoolId+studentId+phase+subject]")
      .equals(["school", "1_1", "baseline", "bangla"])
      .first();
    expect(updatedRec?.id).toBe(rec.id);
    expect(updatedRec?.scores["bn_1"]).toBe(10);
    expect(updatedRec?.scores["bn_2"]).toBeNull();
  });

  it("T3: rejects empty, negative, non-numeric, and over-max inputs with Bengali errors", async () => {
    expect(validateMarkInput("", 50, false).isError).toBe(true);
    expect(validateMarkInput("-5", 50, false).isError).toBe(true);
    expect(validateMarkInput("55", 50, false).isError).toBe(true);
    expect(validateMarkInput("abc", 50, false).isError).toBe(true);
    expect(validateMarkInput("৪৫", 50, false).isError).toBe(false);
    expect(validateMarkInput("", 50, true).isError).toBe(false);

    await expect(
      saveStudentTermMarks({
        studentId: "1_1",
        classConfig: CLASS_1,
        term: "term1",
        rawMarks: { বাংলা: "", English: "", গণিত: "" },
        requireAtLeastOne: true,
      }),
    ).rejects.toThrow(/মান আবশ্যক/);

    await expect(
      saveStudentTermMarks({
        studentId: "1_1",
        classConfig: CLASS_1,
        term: "term1",
        rawMarks: { বাংলা: "-২" },
      }),
    ).rejects.toThrow(/কম হতে পারবে না/);

    await expect(
      saveStudentTermMarks({
        studentId: "1_1",
        classConfig: CLASS_1,
        term: "term1",
        rawMarks: { বাংলা: "৬০" },
      }),
    ).rejects.toThrow(/বেশি হতে পারবে না/);

    await expect(
      saveStudentTermMarks({
        studentId: "missing",
        classConfig: CLASS_1,
        term: "term1",
        rawMarks: { বাংলা: "30" },
      }),
    ).rejects.toThrow(/শিক্ষার্থী পাওয়া যায়নি/);

    await expect(
      saveFlnRubricScores({
        student: STUDENT_1,
        phase: "baseline",
        subject: "bangla",
        rawScores: {},
        requireAtLeastOne: true,
      }),
    ).rejects.toThrow(/মান আবশ্যক/);

    await expect(
      saveFlnRubricScores({
        student: STUDENT_1,
        phase: "baseline",
        subject: "bangla",
        rawScores: { bn_1: "99" },
      }),
    ).rejects.toThrow(/বেশি হতে পারবে না/);

    await expect(
      saveFlnRubricScores({
        student: STUDENT_1,
        phase: "baseline",
        subject: "bangla",
        rawScores: { bn_1: "-1" },
      }),
    ).rejects.toThrow(/কম হতে পারবে না/);
  });

  it("handles clearing an individual mark to null when another mark is provided", async () => {
    await saveStudentTermMarks({
      studentId: "1_1",
      classConfig: CLASS_1,
      term: "term1",
      rawMarks: { বাংলা: "40", English: "35" },
    });
    await saveStudentTermMarks({
      studentId: "1_1",
      classConfig: CLASS_1,
      term: "term1",
      rawMarks: { বাংলা: "45", English: "" },
      requireAtLeastOne: true,
    });
    const stored = await db.students.get("1_1");
    expect(stored?.marks["বাংলা"]).toBe(45);
    expect(stored?.marks["English"]).toBeNull();
  });

  it("saveFlnPhaseBatch rejects out-of-range or unknown FLN rubric scores via domain validator", async () => {
    const student: Student = {
      schoolId: "school",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "তানহা",
      marks: {},
    };
    await expect(
      saveFlnPhaseBatch({
        classId: 1,
        phase: "baseline",
        subject: "bangla",
        patches: [{ student, scoresPatch: { bn_6: 11 } }],
      }),
    ).rejects.toThrow();

    await expect(
      saveFlnPhaseBatch({
        classId: 1,
        phase: "baseline",
        subject: "math",
        patches: [{ student, scoresPatch: { bad_key: 1 } }],
      }),
    ).rejects.toThrow();
    expect(await db.flnPhases.count()).toBe(0);
  });

  it("enforces NCTB 2026 100-mark splits (Class 1-2 50/50, Class 3-5 30/70, Teacher-Guide-only 100% formative)", async () => {
    const class3: ClassConfig = {
      schoolId: "school",
      id: 3,
      name: "তৃতীয়",
      subjects: [
        { id: "bn", name: "বাংলা", fullMarks: 100 },
        { id: "art", name: "শিল্পকলা", fullMarks: 100 },
      ],
    };
    const stu3: Student = {
      schoolId: "school",
      id: "3_1",
      classId: 3,
      roll: 1,
      name: "রাইসা",
      marks: {},
      termMarks: { term1: {}, term2: {}, term3: {} },
    };
    await db.students.put(stu3);

    await saveStudentTermMarks({
      studentId: "3_1",
      classConfig: class3,
      term: "term1",
      rawMarks: { বাংলা: "92", শিল্পকলা: "88" },
      rawSplits: {
        বাংলা: { formative: "27", summative: "65" },
        শিল্পকলা: { formative: "88", summative: "50" },
      },
      requireAtLeastOne: true,
    });

    const stored = await db.students.get("3_1");
    expect(stored?.termMarks?.term1?.["বাংলা"]).toBe(92);
    expect(stored?.termMarks?.split?.term1?.["বাংলা"]).toEqual({
      formative: 27,
      summative: 65,
    });
    // শিল্পকলা is 100% formative (summative must be ignored/null)
    expect(stored?.termMarks?.split?.term1?.["শিল্পকলা"]).toEqual({
      formative: 88,
      summative: null,
    });
    expect(stored?.termMarks?.term1?.["শিল্পকলা"]).toBe(88);

    // Reject formative > 30 for Class 3 textbook subject
    await expect(
      saveStudentTermMarks({
        studentId: "3_1",
        classConfig: class3,
        term: "term1",
        rawMarks: {},
        rawSplits: { বাংলা: { formative: "35", summative: "50" } },
      }),
    ).rejects.toThrow(/বেশি হতে পারবে না/);
  });
});

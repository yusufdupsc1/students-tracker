import {
  generateUuidV7,
  parseClassId,
  parseSchoolId,
  validateMarkValue,
  validateRoll,
  validateRollUniqueInClass,
  validateStudentClassInSchool,
} from "../domain";
import type { ClassConfig, Student, SubjectSlot } from "../types";
import { parseLocalizedNumber } from "./numerals";
import { SCHOOL_ID } from "./schoolScope";

export interface StudentDraftInput {
  id?: string | undefined;
  schoolId?: string | undefined;
  classId: number;
  rollRaw: string;
  name: string;
  attendanceRaw: string;
  marksRaw: Record<string, string | undefined>;
}

export interface ParsedStudentDraft {
  id: string;
  schoolId: string;
  classId: number;
  roll: number;
  name: string;
  attendance?: number | undefined;
  marks: Record<string, number | null>;
}

export type StudentDraftResult =
  | {
      ok: true;
      value: ParsedStudentDraft;
    }
  | {
      ok: false;
      errorMessage: string;
      fieldErrors: Record<string, string>;
    };

/**
 * Shared validation for student add/edit modals (ClassRoster, Import).
 * Parses localized Bengali/English inputs and delegates all domain rules to src/domain/.
 */
export function parseAndValidateStudentDraft(
  input: StudentDraftInput,
  opts: {
    activeSubjects: readonly Pick<SubjectSlot, "name" | "fullMarks">[];
    classesInSchool?: readonly ClassConfig[];
    existingStudentsInClass?: readonly Student[];
  },
): StudentDraftResult {
  const schoolIdStr = input.schoolId || SCHOOL_ID;
  const schoolRes = parseSchoolId(schoolIdStr);
  if (!schoolRes.ok) {
    return {
      ok: false,
      errorMessage: schoolRes.error.messageBn,
      fieldErrors: { schoolId: schoolRes.error.messageBn },
    };
  }

  const classRes = parseClassId(input.classId);
  if (!classRes.ok) {
    return {
      ok: false,
      errorMessage: classRes.error.messageBn,
      fieldErrors: { classId: classRes.error.messageBn },
    };
  }

  if (opts.classesInSchool && opts.classesInSchool.length > 0) {
    const classScopeRes = validateStudentClassInSchool(
      { schoolId: schoolRes.value, classId: classRes.value },
      opts.classesInSchool,
    );
    if (!classScopeRes.ok) {
      return {
        ok: false,
        errorMessage: classScopeRes.error.messageBn,
        fieldErrors: { classId: classScopeRes.error.messageBn },
      };
    }
  }

  const parsedRoll = parseLocalizedNumber(input.rollRaw);
  const rollRes = validateRoll(parsedRoll);
  if (!rollRes.ok) {
    return {
      ok: false,
      errorMessage: "রোল সঠিক নয় (১ বা তার বেশি হতে হবে)",
      fieldErrors: { roll: "রোল সঠিক নয় (১ বা তার বেশি হতে হবে)" },
    };
  }

  const trimmedName = input.name.trim();
  if (!trimmedName) {
    return {
      ok: false,
      errorMessage: "নাম আবশ্যক",
      fieldErrors: { name: "নাম আবশ্যক" },
    };
  }

  const attTrimmed = input.attendanceRaw.trim();
  let attendance: number | undefined;
  if (attTrimmed !== "") {
    const parsedAtt = parseLocalizedNumber(attTrimmed);
    const attRes = validateMarkValue(parsedAtt, 100, "উপস্থিতি");
    if (!attRes.ok || attRes.value === null) {
      return {
        ok: false,
        errorMessage: "উপস্থিতি ০–১০০ এর মধ্যে হতে হবে",
        fieldErrors: { attendance: "উপস্থিতি ০–১০০ এর মধ্যে হতে হবে" },
      };
    }
    attendance = attRes.value;
  }

  const marks: Record<string, number | null> = {};
  for (const subj of opts.activeSubjects) {
    const raw = (input.marksRaw[subj.name] ?? "").trim();
    if (raw === "") {
      marks[subj.name] = null;
      continue;
    }
    const parsedMark = parseLocalizedNumber(raw);
    if (parsedMark === null) {
      return {
        ok: false,
        errorMessage: `${subj.name}: সঠিক সংখ্যা দিন`,
        fieldErrors: { [subj.name]: "সঠিক সংখ্যা দিন" },
      };
    }
    const markRes = validateMarkValue(parsedMark, subj.fullMarks, subj.name);
    if (!markRes.ok) {
      return {
        ok: false,
        errorMessage: markRes.error.messageBn,
        fieldErrors: { [subj.name]: markRes.error.messageBn },
      };
    }
    marks[subj.name] = markRes.value;
  }

  const stableId =
    typeof input.id === "string" && input.id.trim() !== ""
      ? input.id.trim()
      : generateUuidV7();
  if (opts.existingStudentsInClass) {
    const uniqueRes = validateRollUniqueInClass(
      {
        id: stableId,
        schoolId: schoolRes.value,
        classId: classRes.value,
        roll: rollRes.value,
      },
      opts.existingStudentsInClass,
    );
    if (!uniqueRes.ok) {
      return {
        ok: false,
        errorMessage: uniqueRes.error.messageBn,
        fieldErrors: { roll: uniqueRes.error.messageBn },
      };
    }
  }

  return {
    ok: true,
    value: {
      id: stableId,
      schoolId: schoolRes.value,
      classId: classRes.value,
      roll: rollRes.value,
      name: trimmedName,
      attendance,
      marks,
    },
  };
}

import { describe, it, expect } from "vitest";
import fc from "fast-check";
import {
  InvariantError,
  assertInvariant,
  formatIsoDateLocal,
  isErr,
  isOk,
  makeAttendanceRecordId,
  makeCanonicalStudentId,
  makeFlnPhaseRecordId,
  parseClassId,
  parseIsoDate,
  parseSchoolId,
  parseStudentId,
  parseSubjectId,
  parseUserId,
  unwrapResult,
  validateAttendanceRecord,
  validateAttendanceUniqueness,
  validateClassConfig,
  validateClassSubjects,
  validateFlnPhaseRecord,
  validateFlnScores,
  validateGradingScale,
  validateGradingScaleRow,
  validateMarkValue,
  validateMtrRecord,
  validateRoll,
  validateRollUniqueInClass,
  validateSchoolId,
  validateSchoolRecord,
  validateStudentClassInSchool,
  validateStudentMarks,
  validateStudentRecord,
  validateTermWeights,
  validateUserRecord,
  FLN_SKILLS_BANGLA,
  FLN_SKILLS_MATH,
  FLN_SKILLS_ENGLISH,
} from "./index";

describe("src/domain error model & branded IDs", () => {
  it("distinguishes Result errors (user/boundary) from assertInvariant (programmer errors)", () => {
    const res = validateMarkValue(-5, 100);
    expect(isErr(res)).toBe(true);
    if (!res.ok) {
      expect(res.error.code).toBe("INVALID_MARK");
    }

    expect(() => assertInvariant(true, "should not throw")).not.toThrow();
    expect(() => assertInvariant(false, "broken internal assumption")).toThrow(
      InvariantError,
    );

    expect(() => unwrapResult(res, "hook")).toThrow(InvariantError);
  });

  it("validates branded IDs and rejects empty / whitespace / polluted keys", () => {
    expect(isOk(parseSchoolId("school"))).toBe(true);
    expect(isErr(parseSchoolId(""))).toBe(true);
    expect(isErr(parseSchoolId("  school  "))).toBe(true);
    expect(isErr(parseSchoolId("__proto__"))).toBe(true);
    expect(isErr(parseSchoolId(undefined))).toBe(true);

    expect(isOk(parseClassId(1))).toBe(true);
    expect(isOk(parseClassId(5))).toBe(true);
    expect(isErr(parseClassId(0))).toBe(true);
    expect(isErr(parseClassId(13))).toBe(true);
    expect(isErr(parseClassId(1.5))).toBe(true);

    expect(isOk(parseStudentId("1_1"))).toBe(true);
    expect(isErr(parseStudentId("   "))).toBe(true);

    expect(isOk(parseSubjectId("bangla"))).toBe(true);
    expect(isErr(parseSubjectId(""))).toBe(true);

    expect(isOk(parseUserId("user-1"))).toBe(true);
    expect(isErr(parseUserId("constructor"))).toBe(true);
  });

  it("validates strict calendar ISO dates including leap years", () => {
    expect(isOk(parseIsoDate("2024-02-29"))).toBe(true);
    expect(isErr(parseIsoDate("2025-02-29"))).toBe(true);
    expect(isErr(parseIsoDate("2026-04-31"))).toBe(true);
    expect(isErr(parseIsoDate("2026-13-01"))).toBe(true);
    expect(isErr(parseIsoDate("29-11-2026"))).toBe(true);
  });
});

describe("domain invariants — example-based + fast-check property tests", () => {
  // ── INV-01: schoolId ──────────────────────────────────────────────────────
  it("INV-01: rejects missing, non-string, or blank schoolId", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(undefined),
          fc.constant(null),
          fc.constant(""),
          fc.constant("   "),
          fc.integer(),
          fc.constantFrom("__proto__", "constructor", "prototype"),
        ),
        (bad) => {
          const res = validateSchoolId(bad);
          expect(res.ok).toBe(false);
        },
      ),
    );
  });

  // ── INV-02: mark bounds, precision, null vs 0 ─────────────────────────────
  it("INV-02: distinguishes null ('not entered') from 0 and rejects invalid marks", () => {
    const blank = validateMarkValue(null, 100);
    const zero = validateMarkValue(0, 100);
    const decimal = validateMarkValue(42.25, 100);
    expect(blank).toEqual({ ok: true, value: null });
    expect(zero).toEqual({ ok: true, value: 0 });
    expect(zero).not.toEqual(blank);
    expect(decimal).toEqual({ ok: true, value: 42.25 });

    // >2 decimals rejected
    expect(isErr(validateMarkValue(42.125, 100))).toBe(true);

    fc.assert(
      fc.property(
        fc.integer({ min: 10, max: 200 }),
        fc.oneof(
          fc.double({ max: -0.001, noNaN: true }),
          fc.double({ min: 200.01, max: 10_000, noNaN: true }),
          fc.constant(Number.NaN),
          fc.constant(Number.POSITIVE_INFINITY),
          fc.constant(Number.NEGATIVE_INFINITY),
          fc.constant(undefined as unknown),
          fc.string(),
        ),
        (fullMarks, badMark) => {
          const res = validateMarkValue(badMark, fullMarks);
          expect(res.ok).toBe(false);
        },
      ),
    );

    const subjects = [{ id: "bangla", name: "বাংলা", fullMarks: 100 }];
    expect(
      isOk(validateStudentMarks({ বাংলা: null, bangla: 0 }, subjects)),
    ).toBe(true);
    expect(isErr(validateStudentMarks({ বাংলা: 101 }, subjects))).toBe(true);
    expect(
      isErr(
        validateStudentMarks({ অজানা: 10 }, subjects, {
          requireKnownSubjects: true,
        }),
      ),
    ).toBe(true);
  });

  // ── INV-03: roll unique within (schoolId, classId) ────────────────────────
  it("INV-03: enforces positive integer roll unique within (schoolId, classId)", () => {
    expect(isOk(validateRoll(1))).toBe(true);
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ max: 0 }),
          fc.integer({ min: 10_000 }),
          fc.constant(1.5),
          fc.constant(Number.NaN),
        ),
        (badRoll) => {
          expect(isErr(validateRoll(badRoll))).toBe(true);
        },
      ),
    );

    const existing = [
      { id: "1_1", schoolId: "school", classId: 1, roll: 1 },
      { id: "1_2", schoolId: "school", classId: 1, roll: 2 },
    ];
    // Duplicate in same school & class rejected
    expect(
      isErr(
        validateRollUniqueInClass(
          { id: "1_99", schoolId: "school", classId: 1, roll: 1 },
          existing,
        ),
      ),
    ).toBe(true);
    // Same student updating own record allowed
    expect(
      isOk(
        validateRollUniqueInClass(
          { id: "1_1", schoolId: "school", classId: 1, roll: 1 },
          existing,
        ),
      ),
    ).toBe(true);
    // Same roll in another class or school allowed
    expect(
      isOk(
        validateRollUniqueInClass(
          { id: "2_1", schoolId: "school", classId: 2, roll: 1 },
          existing,
        ),
      ),
    ).toBe(true);
    expect(
      isOk(
        validateRollUniqueInClass(
          { id: "1_1", schoolId: "other-school", classId: 1, roll: 1 },
          existing,
        ),
      ),
    ).toBe(true);
  });

  // ── INV-04: subject IDs unique and non-empty within class ─────────────────
  it("INV-04: requires unique non-empty subject IDs within class", () => {
    expect(
      isOk(
        validateClassSubjects([
          { id: "bangla", name: "বাংলা", fullMarks: 100 },
          { id: "math", name: "গণিত", fullMarks: 100 },
        ]),
      ),
    ).toBe(true);

    expect(
      isErr(
        validateClassSubjects([
          { id: "bangla", name: "বাংলা", fullMarks: 100 },
          { id: "bangla", name: "ইংরেজি", fullMarks: 100 },
        ]),
      ),
    ).toBe(true);

    expect(
      isErr(validateClassSubjects([{ id: "", name: "বাংলা", fullMarks: 100 }])),
    ).toBe(true);

    // Active subject with empty name rejected; inactive (fullMarks === 0) allowed
    expect(
      isErr(validateClassSubjects([{ id: "s1", name: "", fullMarks: 100 }])),
    ).toBe(true);
    expect(
      isOk(validateClassSubjects([{ id: "s1", name: "", fullMarks: 0 }])),
    ).toBe(true);

    fc.assert(
      fc.property(
        fc
          .string({ minLength: 1, maxLength: 10 })
          .filter(
            (s) =>
              s.trim() === s &&
              s.trim() !== "" &&
              !["__proto__", "constructor", "prototype"].includes(s),
          ),
        (dupId) => {
          const res = validateClassConfig({
            schoolId: "school",
            id: 1,
            name: "প্রথম",
            subjects: [
              { id: dupId, name: "A", fullMarks: 100 },
              { id: dupId, name: "B", fullMarks: 100 },
            ],
          });
          expect(res.ok).toBe(false);
        },
      ),
    );
  });

  // ── INV-05: student.classId exists in same school ─────────────────────────
  it("INV-05: verifies student.classId exists in the same school", () => {
    const classes = [
      { id: 1, schoolId: "school-a" },
      { id: 2, schoolId: "school-b" },
    ];
    expect(
      isOk(
        validateStudentClassInSchool(
          { schoolId: "school-a", classId: 1 },
          classes,
        ),
      ),
    ).toBe(true);
    // Class 2 belongs to school-b, NOT school-a
    expect(
      isErr(
        validateStudentClassInSchool(
          { schoolId: "school-a", classId: 2 },
          classes,
        ),
      ),
    ).toBe(true);
  });

  // ── INV-06: attendance record (date <= today, enum, 1 per (student, date))
  it("INV-06: rejects future dates, invalid status enums, and duplicate (student, date)", () => {
    const today = formatIsoDateLocal(new Date(2026, 10, 29));
    const parsedToday = parseIsoDate("2026-11-29");
    expect(parsedToday.ok).toBe(true);
    if (!parsedToday.ok) return;

    const valid = validateAttendanceRecord(
      {
        id: makeAttendanceRecordId("1_1", "2026-11-29"),
        schoolId: "school",
        studentId: "1_1",
        classId: 1,
        date: "2026-11-29",
        status: "present",
        updatedAt: "2026-11-29T00:00:00.000Z",
      },
      today,
    );
    expect(valid.ok).toBe(true);

    // Future date rejected
    const future = validateAttendanceRecord(
      {
        id: "1_1_2026-11-30",
        schoolId: "school",
        studentId: "1_1",
        classId: 1,
        date: "2026-11-30",
        status: "present",
        updatedAt: "2026-11-29T00:00:00.000Z",
      },
      parsedToday.value,
    );
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.error.code).toBe("FUTURE_DATE");

    // Non-canonical ID (trying to insert 2nd record for same student & date) rejected
    expect(
      isErr(
        validateAttendanceRecord(
          {
            id: "1_1_2026-11-29_dup",
            schoolId: "school",
            studentId: "1_1",
            classId: 1,
            date: "2026-11-29",
            status: "present",
            updatedAt: "2026-11-29T00:00:00.000Z",
          },
          parsedToday.value,
        ),
      ),
    ).toBe(true);

    expect(
      isErr(
        validateAttendanceUniqueness([
          { studentId: "1_1", date: "2026-11-29" },
          { studentId: "1_1", date: "2026-11-29" },
        ]),
      ),
    ).toBe(true);

    fc.assert(
      fc.property(
        fc.string().filter((s) => !["present", "absent", "leave"].includes(s)),
        (badStatus) => {
          const res = validateAttendanceRecord(
            {
              id: "1_1_2026-11-29",
              schoolId: "school",
              studentId: "1_1",
              classId: 1,
              date: "2026-11-29",
              status: badStatus,
              updatedAt: "2026-11-29T00:00:00.000Z",
            },
            parsedToday.value,
          );
          expect(res.ok).toBe(false);
        },
      ),
    );
  });

  // ── INV-07: grade scale contiguous, non-overlapping, covers 0..100 ────────
  it("INV-07: requires contiguous non-overlapping grade scale starting at 0", () => {
    expect(
      isOk(
        validateGradingScale([
          {
            schoolId: "school",
            minPercent: 80,
            gpa: 5,
            grade: "A+",
            remark: "A+",
          },
          {
            schoolId: "school",
            minPercent: 33,
            gpa: 1,
            grade: "D",
            remark: "D",
          },
          {
            schoolId: "school",
            minPercent: 0,
            gpa: 0,
            grade: "F",
            remark: "F",
          },
        ]),
      ),
    ).toBe(true);

    // Does not start at 0 -> uncovered [0, 33)
    expect(
      isErr(
        validateGradingScale([
          {
            schoolId: "school",
            minPercent: 33,
            gpa: 1,
            grade: "D",
            remark: "D",
          },
        ]),
      ),
    ).toBe(true);

    // Duplicate minPercent -> overlapping bands
    expect(
      isErr(
        validateGradingScale([
          {
            schoolId: "school",
            minPercent: 0,
            gpa: 0,
            grade: "F",
            remark: "F",
          },
          {
            schoolId: "school",
            minPercent: 50,
            gpa: 2,
            grade: "C",
            remark: "C",
          },
          {
            schoolId: "school",
            minPercent: 50,
            gpa: 3,
            grade: "B",
            remark: "B",
          },
        ]),
      ),
    ).toBe(true);

    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100 }), (start) => {
        const res = validateGradingScale([
          {
            schoolId: "school",
            minPercent: start,
            gpa: 1,
            grade: "D",
            remark: "x",
          },
        ]);
        expect(res.ok).toBe(false);
      }),
    );
  });

  // ── INV-08: term weights sum to 100 ───────────────────────────────────────
  it("INV-08: enforces termWeights sum === 100 and non-negative finite parts", () => {
    expect(isOk(validateTermWeights({ term1: 34, term2: 33, term3: 33 }))).toBe(
      true,
    );
    expect(
      isOk(validateTermWeights({ term1: 25.5, term2: 24.5, term3: 50 })),
    ).toBe(true);

    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 0, max: 100 }),
        (a, b, c) => {
          fc.pre(a + b + c !== 100);
          expect(
            isErr(validateTermWeights({ term1: a, term2: b, term3: c })),
          ).toBe(true);
        },
      ),
    );
  });

  // ── INV-09: FLN skill scores within rubric range ──────────────────────────
  it("INV-09: enforces known FLN skill keys and exact maxScore per rubric", () => {
    const validScores: Record<string, number | null> = {};
    for (const sk of FLN_SKILLS_BANGLA) validScores[sk.key] = sk.maxScore;
    expect(isOk(validateFlnScores("bangla", validScores))).toBe(true);

    // Reject unknown skill key
    expect(isErr(validateFlnScores("math", { bn_1: 1 }))).toBe(true);

    // Property test: any score exceeding maxScore or negative fails for every subject
    const allSkills = [
      ...FLN_SKILLS_BANGLA.map((s) => ({ subject: "bangla" as const, ...s })),
      ...FLN_SKILLS_MATH.map((s) => ({ subject: "math" as const, ...s })),
      ...FLN_SKILLS_ENGLISH.map((s) => ({ subject: "english" as const, ...s })),
    ];

    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: allSkills.length - 1 }),
        fc.oneof(
          fc.integer({ min: -100, max: -1 }),
          fc.integer({ min: 100, max: 500 }),
        ),
        (idx, badScore) => {
          const sk = allSkills[idx];
          if (!sk) return;
          const rec = {
            id: makeFlnPhaseRecordId(1, 1, "baseline", sk.subject),
            schoolId: "school",
            studentId: "1_1",
            classId: 1,
            roll: 1,
            phase: "baseline",
            subject: sk.subject,
            scores: { [sk.key]: badScore },
          };
          expect(isErr(validateFlnPhaseRecord(rec))).toBe(true);
        },
      ),
    );
  });

  // ── INV-10/11: Student, MTR, School, User rows ────────────────────────────
  it("validates full student, MTR, school, user, and gradingScaleRow entities", () => {
    const clsId = parseClassId(1);
    expect(clsId.ok).toBe(true);
    if (!clsId.ok) return;

    expect(
      isOk(
        validateStudentRecord({
          schoolId: "school",
          id: makeCanonicalStudentId(clsId.value, 1),
          classId: 1,
          roll: 1,
          name: "রহিম",
          attendance: 95.5,
          marks: { বাংলা: 88, গণিত: 0, ইংরেজি: null },
        }),
      ),
    ).toBe(true);

    expect(
      isOk(
        validateMtrRecord({
          schoolId: "school",
          id: "1_1",
          studentId: "1_1",
          classId: 1,
          roll: 1,
          banglaReading: "yes",
          mathFourRules: "no",
          englishReading: "unassessed",
          phase: "baseline",
        }),
      ),
    ).toBe(true);

    expect(
      isOk(
        validateSchoolRecord({
          id: "school",
          name: "বেজখন্ড সরকারি প্রাথমিক বিদ্যালয়",
          village: "বেজখন্ড",
          postOffice: "বেজখন্ড",
          upazila: "সদর",
          district: "কুমিল্লা",
          termWeights: { term1: 34, term2: 33, term3: 33 },
          atRiskCutoff: 40,
          onTrackCutoff: 70,
        }),
      ),
    ).toBe(true);

    expect(
      isOk(
        validateGradingScaleRow({
          schoolId: "school",
          minPercent: 80,
          gpa: 5,
          grade: "A+",
          remark: "অসাধারণ",
        }),
      ),
    ).toBe(true);

    expect(
      isOk(
        validateUserRecord({
          id: "u1",
          schoolId: "school",
          email: "teacher@school.local",
          fullName: "করিম",
          passwordHash: "pbkdf2$v2$100000$aa$bb",
          role: "teacher",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        }),
      ),
    ).toBe(true);
  });
});

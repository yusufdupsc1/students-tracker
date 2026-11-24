import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../auth/policy";
import { db } from "../db/schema";
import {
  buildRolloverPlan,
  DEFAULT_PROMOTION_POLICY,
  loadPromotionPolicy,
  savePromotionPolicy,
} from "../lib/promotionEngine";
import {
  executePromotionBatch,
  hasPromotionUndoSnapshot,
  loadGraduatedArchive,
  loadPromotionHistory,
  rollbackLastPromotionBatch,
  runAutonomousNewYearPromotionIfDue,
} from "./promotionService";
import type { ClassConfig, GradingScaleRow, School, Student } from "../types";

// Provide a minimal localStorage polyfill for Node environment
const memStorage = new Map<string, string>();
if (typeof globalThis.localStorage === "undefined") {
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      getItem: (k: string) => memStorage.get(k) ?? null,
      setItem: (k: string, v: string) => void memStorage.set(k, String(v)),
      removeItem: (k: string) => void memStorage.delete(k),
      clear: () => void memStorage.clear(),
    },
    writable: true,
  });
}

const ADMIN_ACTOR: Actor = {
  userId: "admin-promo-1" as Actor["userId"],
  role: "admin",
  approved: true,
  scope: {
    schoolId: "school" as Actor["scope"]["schoolId"],
    classIds: "all",
  },
};

const SCALE: GradingScaleRow[] = [
  {
    schoolId: "school",
    minPercent: 80,
    gpa: 5,
    grade: "A+",
    remark: "অসাধারণ",
  },
  {
    schoolId: "school",
    minPercent: 70,
    gpa: 4,
    grade: "A",
    remark: "অতি উত্তম",
  },
  { schoolId: "school", minPercent: 60, gpa: 3.5, grade: "A-", remark: "উত্তম" },
  { schoolId: "school", minPercent: 50, gpa: 3, grade: "B", remark: "ভালো" },
  {
    schoolId: "school",
    minPercent: 40,
    gpa: 2,
    grade: "C",
    remark: "সন্তোষজনক",
  },
  {
    schoolId: "school",
    minPercent: 0,
    gpa: 0,
    grade: "F",
    remark: "অগ্রগতি প্রয়োজন",
  },
];

const CLASSES: ClassConfig[] = [1, 2, 3, 4, 5].map((id) => ({
  id,
  schoolId: "school",
  name: `শ্রেণি ${id}`,
  subjects: [
    { id: "bn", name: "বাংলা", fullMarks: 50 },
    { id: "en", name: "English", fullMarks: 50 },
    { id: "ma", name: "গণিত", fullMarks: 50 },
  ],
}));

const SCHOOL: School = {
  id: "school",
  name: "বেজখন্ড সরকারি প্রাথমিক বিদ্যালয়",
  village: "বেজখন্ড",
  postOffice: "মাত্রাই",
  upazila: "কালাই",
  district: "জয়পুরহাট",
  academicYear: "2026",
  session: "2026-2027",
  version: 1,
};

function makeStudent(
  id: string,
  classId: number,
  roll: number,
  name: string,
  marks: Record<string, number>,
): Student {
  return {
    id,
    schoolId: "school",
    classId,
    roll,
    name,
    guardian: "অভিভাবক",
    marks,
    termMarks: { term1: marks, term2: marks, term3: marks },
    attendance: 92,
    version: 1,
  };
}

describe("Promotion Engine Service (Multi-Class DB, Roll Swap, Sync & Rollback)", () => {
  beforeEach(async () => {
    localStorage.clear();
    await db.open();
    await db.students.clear();
    await db.classes.clear();
    await db.gradingScale.clear();
    await db.school.clear();
    await db.attendance.clear();
    await db.syncOutbox.clear();

    await db.school.put(SCHOOL);
    await db.classes.bulkPut(CLASSES);
    await db.gradingScale.bulkPut(SCALE);
  });

  it("promotes students across all 5 classes without unique [schoolId+classId+roll] collision and orders outbox safely", async () => {
    const initialStudents: Student[] = [
      // Class 1: 2 passing students (roll 1 lower score, roll 2 higher score -> merit swaps rolls in Class 2!)
      makeStudent("stu-1-1", 1, 1, "আরিফ", {
        বাংলা: 30,
        English: 30,
        গণিত: 30,
      }),
      makeStudent("stu-1-2", 1, 2, "মেঘনা", {
        বাংলা: 48,
        English: 49,
        গণিত: 47,
      }),
      // Class 2: roll 1 passes -> Class 3; roll 2 fails -> retained in Class 2
      makeStudent("stu-2-1", 2, 1, "রাকিব", {
        বাংলা: 40,
        English: 42,
        গণিত: 44,
      }),
      makeStudent("stu-2-2", 2, 2, "সুমন", { বাংলা: 10, English: 12, গণিত: 15 }),
      // Class 3 -> Class 4
      makeStudent("stu-3-1", 3, 1, "সাদিয়া", {
        বাংলা: 45,
        English: 45,
        গণিত: 45,
      }),
      // Class 4 -> Class 5
      makeStudent("stu-4-1", 4, 1, "তানভীর", {
        বাংলা: 38,
        English: 39,
        গণিত: 40,
      }),
      // Class 5 -> Graduates (archived & deleted from active students)
      makeStudent("stu-5-1", 5, 1, "নুসরাত", {
        বাংলা: 46,
        English: 48,
        গণিত: 49,
      }),
    ];
    await db.students.bulkPut(initialStudents);

    const plan = buildRolloverPlan(
      initialStudents,
      CLASSES,
      SCALE,
      [],
      DEFAULT_PROMOTION_POLICY,
    );

    expect(plan.counts).toEqual({
      total: 7,
      promote: 5,
      graduate: 1,
      retain: 1,
      manualOverrides: 0,
    });

    const result = await executePromotionBatch({
      plan,
      advanceAcademicYear: true,
      targetAcademicYear: "2027",
      targetSession: "2027-2028",
      resetMarksForNewYear: true,
      autonomous: false,
      actor: ADMIN_ACTOR,
    });

    expect(result).toEqual({
      promoted: 5,
      graduated: 1,
      retained: 1,
      toAcademicYear: "2027",
    });

    // Verify DB state
    const afterStudents = await db.students.toArray();
    expect(afterStudents).toHaveLength(6);
    expect(afterStudents.find((s) => s.id === "stu-5-1")).toBeUndefined();

    // Class 2 should now have মেঘনা (roll 1), আরিফ (roll 2), সুমন (roll 3, retained)
    const class2 = afterStudents
      .filter((s) => s.classId === 2)
      .sort((a, b) => a.roll - b.roll);
    expect(class2.map((s) => [s.id, s.roll])).toEqual([
      ["stu-1-2", 1],
      ["stu-1-1", 2],
      ["stu-2-2", 3],
    ]);
    // Marks reset for new year
    expect(class2[0]?.marks).toEqual({});
    expect(class2[0]?.termMarks).toEqual({});

    // School advanced to 2027
    const afterSchool = await db.school.get("school");
    expect(afterSchool?.academicYear).toBe("2027");
    expect(afterSchool?.session).toBe("2027-2028");

    // Graduated archive & audit history recorded
    const graduates = loadGraduatedArchive();
    expect(graduates).toHaveLength(1);
    expect(graduates[0]?.name).toBe("নুসরাত");
    expect(loadPromotionHistory()).toHaveLength(1);
    expect(hasPromotionUndoSnapshot()).toBe(true);

    // Sync outbox: graduate delete comes FIRST, then descending previous classId upserts, then school
    const outbox = await db.syncOutbox.orderBy("createdAt").toArray();
    const studentOps = outbox.filter((o) => o.entity === "student");
    expect(studentOps[0]?.operation).toBe("delete");
    expect(studentOps[0]?.entityId).toBe("stu-5-1");
    expect(outbox.some((o) => o.entity === "school")).toBe(true);
  });

  it("rolls back the last promotion batch cleanly with monotonically incremented versions", async () => {
    const initialStudents: Student[] = [
      makeStudent("stu-1-1", 1, 1, "আরিফ", {
        বাংলা: 40,
        English: 40,
        গণিত: 40,
      }),
      makeStudent("stu-2-1", 2, 1, "রাকিব", {
        বাংলা: 42,
        English: 42,
        গণিত: 42,
      }),
      makeStudent("stu-5-1", 5, 1, "নুসরাত", {
        বাংলা: 48,
        English: 48,
        গণিত: 48,
      }),
    ];
    await db.students.bulkPut(initialStudents);

    const plan = buildRolloverPlan(
      initialStudents,
      CLASSES,
      SCALE,
      [],
      DEFAULT_PROMOTION_POLICY,
    );
    await executePromotionBatch({
      plan,
      advanceAcademicYear: true,
      targetAcademicYear: "2027",
      targetSession: "2027-2028",
      resetMarksForNewYear: true,
      actor: ADMIN_ACTOR,
    });

    await db.syncOutbox.clear();
    const ok = await rollbackLastPromotionBatch(ADMIN_ACTOR);
    expect(ok).toBe(true);
    expect(hasPromotionUndoSnapshot()).toBe(false);
    expect(loadGraduatedArchive()).toHaveLength(0);

    const restored = await db.students.toArray();
    expect(restored).toHaveLength(3);
    const arif = restored.find((s) => s.id === "stu-1-1");
    expect(arif?.classId).toBe(1);
    expect(arif?.roll).toBe(1);
    expect(arif?.marks?.["বাংলা"]).toBe(40);
    // Version bumped monotonically above post-promotion version (2 -> 3)
    expect((arif?.version ?? 0) >= 3).toBe(true);

    const restoredSchool = await db.school.get("school");
    expect(restoredSchool?.academicYear).toBe("2026");

    const rbOutbox = await db.syncOutbox.toArray();
    expect(rbOutbox.filter((o) => o.entity === "student")).toHaveLength(3);
    expect(rbOutbox.filter((o) => o.entity === "school")).toHaveLength(1);
  });

  it("runs autonomous new-year rollover once when school.academicYear is behind current year", async () => {
    await db.school.put({
      ...SCHOOL,
      academicYear: "2025",
      session: "2025-2026",
    });
    await db.students.bulkPut([
      makeStudent("stu-1-1", 1, 1, "আরিফ", {
        বাংলা: 45,
        English: 45,
        গণিত: 45,
      }),
    ]);
    savePromotionPolicy({
      ...DEFAULT_PROMOTION_POLICY,
      autoPromoteOnNewYear: true,
      lastAutoRunYear: undefined,
    });

    const first = await runAutonomousNewYearPromotionIfDue(ADMIN_ACTOR);
    expect(first).not.toBeNull();
    expect(first?.promoted).toBe(1);
    expect(loadPromotionPolicy().lastAutoRunYear).toBe(
      String(new Date().getFullYear()),
    );

    // Second invocation in same year is a no-op
    const second = await runAutonomousNewYearPromotionIfDue(ADMIN_ACTOR);
    expect(second).toBeNull();
  });
});

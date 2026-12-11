import { describe, it, expect, beforeEach } from "vitest";
import { db } from "../db/schema";
import { resetTestDb } from "../test/dbHelper";
import { parseClassId, parseSchoolId } from "../domain";
import { AuthzError } from "../auth/policy";
import { createScopedRepositories } from "./scopedRepo";
import { hashAuditState } from "./auditRepo";

const SCHOOL_A = (() => {
  const r = parseSchoolId("school-a");
  if (!r.ok) throw new Error("bad school");
  return r.value;
})();

const SCHOOL_B = (() => {
  const r = parseSchoolId("school-b");
  if (!r.ok) throw new Error("bad school");
  return r.value;
})();

const CLASS_1 = (() => {
  const r = parseClassId(1);
  if (!r.ok) throw new Error("bad class");
  return r.value;
})();

describe("Scoped repositories & audit hashing", () => {
  beforeEach(async () => {
    await resetTestDb();
    await db.classes.bulkPut([
      {
        schoolId: "school-a",
        id: 1,
        name: "প্রথম",
        subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
      },
      {
        schoolId: "school-a",
        id: 2,
        name: "দ্বিতীয়",
        subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
      },
      {
        schoolId: "school-b",
        id: 3,
        name: "তৃতীয়",
        subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
      },
    ]);
    await db.students.bulkPut([
      {
        schoolId: "school-a",
        id: "1_1",
        classId: 1,
        roll: 1,
        name: "School A C1",
        marks: {},
      },
      {
        schoolId: "school-a",
        id: "2_1",
        classId: 2,
        roll: 1,
        name: "School A C2",
        marks: {},
      },
      {
        schoolId: "school-b",
        id: "3_1",
        classId: 3,
        roll: 1,
        name: "School B C3",
        marks: {},
      },
    ]);
  });

  it("isolates reads by schoolId and filters teacher queries to assigned classIds", async () => {
    const teacherRepoA = createScopedRepositories({
      schoolId: SCHOOL_A,
      classIds: [CLASS_1],
    });

    const visibleStudents = await teacherRepoA.students.list();
    expect(visibleStudents.map((s) => s.id)).toEqual(["1_1"]);
    expect((await teacherRepoA.classes.list()).map((c) => c.id)).toEqual([1]);

    // Unassigned class 2 inside same school rejected on direct get / write
    await expect(teacherRepoA.students.get("2_1")).rejects.toThrow(AuthzError);
    await expect(
      teacherRepoA.students.put({
        schoolId: "school-a",
        id: "2_2",
        classId: 2,
        roll: 2,
        name: "Forbidden",
        marks: {},
      }),
    ).rejects.toThrow(AuthzError);

    // Cross-school record rejected
    await expect(teacherRepoA.students.get("3_1")).rejects.toThrow(AuthzError);
  });

  it("isolates school clear without wiping peer schools", async () => {
    const adminRepoA = createScopedRepositories({
      schoolId: SCHOOL_A,
      classIds: "all",
    });
    const adminRepoB = createScopedRepositories({
      schoolId: SCHOOL_B,
      classIds: "all",
    });

    await adminRepoA.clearAllSchoolDomainData();
    expect(await adminRepoA.students.list()).toHaveLength(0);
    expect((await adminRepoB.students.list()).map((s) => s.id)).toEqual([
      "3_1",
    ]);
  });

  it("produces canonical SHA-256 audit hashes regardless of key ordering and redacts passwordHash", () => {
    const h1 = hashAuditState({ b: 2, a: 1, passwordHash: "secret1" });
    const h2 = hashAuditState({ a: 1, b: 2, passwordHash: "secret2" });
    expect(h1).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(h1).toBe(h2);
  });
});

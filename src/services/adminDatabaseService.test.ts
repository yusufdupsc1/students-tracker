import { describe, it, expect, beforeEach } from "vitest";
import { AuthzError, type Actor } from "../auth/policy";
import {
  parseClassId,
  parseSchoolId,
  parseUserId,
  unwrapResult,
} from "../domain";
import { db } from "../db/schema";
import { signUpLocal, clearStoredSession } from "../lib/localAuth";
import {
  adminBulkDeleteRecords,
  adminClearStudentTermMarks,
  adminUpdateStudentFields,
} from "./adminDatabaseService";

if (typeof globalThis.localStorage === "undefined") {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
    },
    configurable: true,
  });
}

const ADMIN_ACTOR: Actor = {
  userId: unwrapResult(parseUserId("admin-1")),
  role: "admin",
  approved: true,
  scope: { schoolId: unwrapResult(parseSchoolId("school")), classIds: "all" },
};

const TEACHER_ACTOR: Actor = {
  userId: unwrapResult(parseUserId("teacher-1")),
  role: "teacher",
  approved: true,
  scope: {
    schoolId: unwrapResult(parseSchoolId("school")),
    classIds: [unwrapResult(parseClassId(1)), unwrapResult(parseClassId(2))],
  },
};

const OTHER_SCHOOL_ADMIN: Actor = {
  userId: unwrapResult(parseUserId("admin-other")),
  role: "admin",
  approved: true,
  scope: {
    schoolId: unwrapResult(parseSchoolId("sch-other1")),
    classIds: "all",
  },
};

describe("adminDatabaseService & multi-school signup", () => {
  beforeEach(async () => {
    clearStoredSession();
    await db.students.clear();
    await db.attendance.clear();
    await db.flnPhases.clear();
    await db.mtrRecords.clear();
    await db.auditLogs.clear();
    await db.syncOutbox.clear();
    await db.users.clear();
    await db.school.clear();
  });

  it("blocks non-admin actors with AuthzError FORBIDDEN across all mutations", async () => {
    await expect(
      adminUpdateStudentFields(TEACHER_ACTOR, "st-1", { name: "পরিবর্তিত" }),
    ).rejects.toThrow(AuthzError);
    await expect(
      adminClearStudentTermMarks(TEACHER_ACTOR, ["st-1"], "term1"),
    ).rejects.toThrow(AuthzError);
    await expect(
      adminBulkDeleteRecords(TEACHER_ACTOR, "students", ["st-1"]),
    ).rejects.toThrow(AuthzError);
  });

  it("allows admin to manually edit student fields and records audit log + outbox", async () => {
    await db.students.put({
      id: "st-1",
      schoolId: "school",
      classId: 5,
      roll: 1,
      name: "আরিফ হাসান",
      guardianPhone: "01711000001",
      marks: { bangla: 80 },
      version: 1,
    });

    const updated = await adminUpdateStudentFields(ADMIN_ACTOR, "st-1", {
      name: "আরিফ হোসেন",
      roll: 3,
      guardianPhone: "01711999999",
    });

    expect(updated.name).toBe("আরিফ হোসেন");
    expect(updated.roll).toBe(3);
    expect(updated.guardianPhone).toBe("01711999999");
    expect(updated.version).toBe(2);

    const audits = await db.auditLogs.toArray();
    expect(audits).toHaveLength(1);
    expect(audits[0]?.action).toBe("update");

    const outbox = await db.syncOutbox.toArray();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.entity).toBe("student");
  });

  it("selectively resets term marks (single term vs all terms) with audit trail", async () => {
    await db.students.put({
      id: "st-2",
      schoolId: "school",
      classId: 4,
      roll: 2,
      name: "তানিয়া আক্তার",
      marks: { bangla: 85, math: 90 },
      termMarks: {
        term1: { bangla: 85, math: 90 },
        term2: { bangla: 78, math: 82 },
        term3: { bangla: 88, math: 91 },
      },
      version: 1,
    });

    const clearedT2 = await adminClearStudentTermMarks(
      ADMIN_ACTOR,
      ["st-2"],
      "term2",
    );
    expect(clearedT2.updatedCount).toBe(1);

    const afterT2 = await db.students.get("st-2");
    expect(afterT2?.termMarks?.term1).toEqual({ bangla: 85, math: 90 });
    expect(afterT2?.termMarks?.term2).toEqual({});
    expect(afterT2?.termMarks?.term3).toEqual({ bangla: 88, math: 91 });

    const clearedAll = await adminClearStudentTermMarks(
      ADMIN_ACTOR,
      ["st-2"],
      "all",
    );
    expect(clearedAll.updatedCount).toBe(1);

    const afterAll = await db.students.get("st-2");
    expect(afterAll?.marks).toEqual({});
    expect(afterAll?.termMarks?.term1).toEqual({});
    expect(afterAll?.termMarks?.term3).toEqual({});

    const audits = await db.auditLogs.toArray();
    expect(audits).toHaveLength(2);
    expect(audits[0]?.action).toBe("update");
  });

  it("selectively bulk-deletes only matching school rows and preserves other schools", async () => {
    await db.students.bulkPut([
      {
        id: "st-a",
        schoolId: "school",
        classId: 1,
        roll: 1,
        name: "রাফি",
        marks: {},
      },
      {
        id: "st-b",
        schoolId: "school",
        classId: 1,
        roll: 2,
        name: "সাদিয়া",
        marks: {},
      },
      {
        id: "st-foreign",
        schoolId: "sch-other1",
        classId: 1,
        roll: 1,
        name: "অন্য স্কুলের শিক্ষার্থী",
        marks: {},
      },
    ]);

    const deleted = await adminBulkDeleteRecords(ADMIN_ACTOR, "students", [
      "st-a",
      "st-foreign",
    ]);
    expect(deleted.deletedCount).toBe(1);

    expect(await db.students.get("st-a")).toBeUndefined();
    expect(await db.students.get("st-b")).toBeDefined();
    expect(await db.students.get("st-foreign")).toBeDefined();

    // Cross-school admin cannot edit primary school student
    await expect(
      adminUpdateStudentFields(OTHER_SCHOOL_ADMIN, "st-b", { name: "হ্যাক" }),
    ).rejects.toThrow();
  });

  it("supports creating an isolated new school and joining it by school code", async () => {
    // Seed primary school admin first so isFirstRunSetup() is false
    await signUpLocal(
      "primary@school.edu.bd",
      "secret123",
      "মূল অ্যাডমিন",
      "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়",
    );

    // Create a brand new school
    const created = await signUpLocal(
      "head@matrai.edu.bd",
      "secret123",
      "মটরা প্রধান শিক্ষক",
      "মটরা সরকারি প্রাথমিক বিদ্যালয়",
      undefined,
      { mode: "create_school", upazila: "কালাই", district: "জয়পুরহাট" },
    );

    expect(created.pendingApproval).toBe(false);
    expect(created.profile.role).toBe("admin");
    expect(created.profile.approved).toBe(true);
    expect(created.profile.school_id).toMatch(/^sch-[a-z0-9]{6}$/);
    expect(created.profile.school.upazila).toBe("কালাই");
    expect(created.profile.school.district).toBe("জয়পুরহাট");

    const newCode = created.profile.school_id;

    // Teacher joins the new school using its school code
    const joined = await signUpLocal(
      "teacher@matrai.edu.bd",
      "secret123",
      "সহকারী শিক্ষক",
      "",
      undefined,
      { mode: "join_school", schoolCode: newCode },
    );

    expect(joined.pendingApproval).toBe(true);
    expect(joined.profile.role).toBe("teacher");
    expect(joined.profile.approved).toBe(false);
    expect(joined.profile.school_id).toBe(newCode);
    expect(joined.profile.school.name).toBe("মটরা সরকারি প্রাথমিক বিদ্যালয়");

    // Invalid school code fails closed
    await expect(
      signUpLocal(
        "bad@matrai.edu.bd",
        "secret123",
        "ভুল কোড শিক্ষক",
        "",
        undefined,
        { mode: "join_school", schoolCode: "sch-doesnotexist" },
      ),
    ).rejects.toThrow("এই স্কুল কোডটি পাওয়া যায়নি");
  });
});

import { describe, it, expect, beforeEach } from "vitest";
import { db } from "../db/schema";
import { resetTestDb } from "../test/dbHelper";
import {
  AuthzError,
  deriveActorFromVerifiedUser,
  type Actor,
} from "../auth/policy";
import { signUpLocal } from "../lib/localAuth";
import {
  applyBackupAuthorized,
  approveUserAuthorized,
  authorizeExportAction,
  deleteStudentAuthorized,
  exportBackupAuthorized,
  listAuditLogsAuthorized,
  listStudentsAuthorized,
  runFactoryResetAuthorized,
  saveClassAttendanceAuthorized,
  saveClassesAuthorized,
  saveFlnPhaseBatchAuthorized,
  saveGradingScaleAuthorized,
  saveMtrBatchAuthorized,
  saveSchoolProfileAuthorized,
  saveStudentAuthorized,
  saveStudentTermMarksAuthorized,
  updateUserRoleAndScopeAuthorized,
} from "./index";

function mustActor(
  input: Parameters<typeof deriveActorFromVerifiedUser>[0],
): Actor {
  const actor = deriveActorFromVerifiedUser(input);
  if (!actor) throw new Error("Expected valid actor");
  return actor;
}

describe("Service-layer RBAC, scope, signup hardening, and audit logs", () => {
  let adminA: Actor;
  let headA: Actor;
  let teacherA1: Actor;
  let viewerA: Actor;
  let adminB: Actor;

  beforeEach(async () => {
    await resetTestDb();

    adminA = mustActor({
      id: "admin-a",
      role: "admin",
      approved: true,
      schoolId: "school-a",
    });
    headA = mustActor({
      id: "head-a",
      role: "head_teacher",
      approved: true,
      schoolId: "school-a",
    });
    teacherA1 = mustActor({
      id: "teacher-a1",
      role: "teacher",
      approved: true,
      schoolId: "school-a",
      assignedClassIds: [1],
    });
    viewerA = mustActor({
      id: "viewer-a",
      role: "viewer",
      approved: true,
      schoolId: "school-a",
    });
    adminB = mustActor({
      id: "admin-b",
      role: "admin",
      approved: true,
      schoolId: "school-b",
    });

    await db.school.bulkPut([
      {
        id: "school-a",
        name: "School A",
        village: "",
        postOffice: "",
        upazila: "",
        district: "",
      },
      {
        id: "school-b",
        name: "School B",
        village: "",
        postOffice: "",
        upazila: "",
        district: "",
      },
    ]);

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
        name: "Rahim A1",
        marks: { বাংলা: 40 },
      },
      {
        schoolId: "school-a",
        id: "2_1",
        classId: 2,
        roll: 1,
        name: "Karim A2",
        marks: { বাংলা: 35 },
      },
      {
        schoolId: "school-b",
        id: "3_1",
        classId: 3,
        roll: 1,
        name: "Salma B3",
        marks: { বাংলা: 42 },
      },
    ]);
  });

  it("denies viewer across all privileged write/admin/backup/reset services with AuthzError", async () => {
    await expect(
      saveStudentAuthorized(viewerA, {
        schoolId: "school-a",
        id: "1_2",
        classId: 1,
        roll: 2,
        name: "Blocked",
        marks: {},
      }),
    ).rejects.toThrow(AuthzError);

    await expect(deleteStudentAuthorized(viewerA, "1_1")).rejects.toThrow(
      AuthzError,
    );
    await expect(
      saveStudentTermMarksAuthorized(viewerA, {
        studentId: "1_1",
        classConfig: {
          schoolId: "school-a",
          id: 1,
          name: "প্রথম",
          subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
        },
        term: "term1",
        rawMarks: { বাংলা: "49" },
      }),
    ).rejects.toThrow(AuthzError);
    await expect(
      saveClassAttendanceAuthorized(viewerA, {
        classId: 1,
        date: "2026-11-29",
        statuses: { "1_1": "present" },
      }),
    ).rejects.toThrow(AuthzError);
    await expect(
      saveFlnPhaseBatchAuthorized(viewerA, {
        classId: 1,
        phase: "baseline",
        subject: "bangla",
        patches: [],
      }),
    ).rejects.toThrow(AuthzError);
    await expect(saveMtrBatchAuthorized(viewerA, 1, [])).rejects.toThrow(
      AuthzError,
    );
    await expect(
      saveSchoolProfileAuthorized(viewerA, {
        id: "school-a",
        name: "Hacked",
        village: "",
        postOffice: "",
        upazila: "",
        district: "",
      }),
    ).rejects.toThrow(AuthzError);
    await expect(exportBackupAuthorized(viewerA)).rejects.toThrow(AuthzError);
    await expect(runFactoryResetAuthorized(viewerA)).rejects.toThrow(
      AuthzError,
    );

    // Original mark stayed 40 — nothing mutated
    expect((await db.students.get("1_1"))?.marks["বাংলা"]).toBe(40);
  });

  it("blocks teacher on unassigned class 2 while allowing assigned class 1 + logging audit hash", async () => {
    // Reading student list returns ONLY assigned class 1
    const list = await listStudentsAuthorized(teacherA1);
    expect(list.map((s) => s.id)).toEqual(["1_1"]);

    // Teacher blocked from writing or deleting in unassigned class 2
    await expect(
      saveStudentAuthorized(teacherA1, {
        schoolId: "school-a",
        id: "2_2",
        classId: 2,
        roll: 2,
        name: "Unassigned",
        marks: {},
      }),
    ).rejects.toThrow(AuthzError);

    await expect(
      saveClassAttendanceAuthorized(teacherA1, {
        classId: 2,
        date: "2026-11-29",
        statuses: { "2_1": "present" },
      }),
    ).rejects.toThrow(AuthzError);

    await expect(deleteStudentAuthorized(teacherA1, "1_1")).rejects.toThrow(
      AuthzError,
    );

    // Teacher allowed on assigned class 1 -> updates mark + writes auditLog with before/after hash
    await saveStudentTermMarksAuthorized(teacherA1, {
      studentId: "1_1",
      classConfig: {
        schoolId: "school-a",
        id: 1,
        name: "প্রথম",
        subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
      },
      term: "term1",
      rawMarks: { বাংলা: "48" },
    });

    const logs = await listAuditLogsAuthorized(headA);
    expect(logs.length).toBe(1);
    const log = logs[0];
    if (!log) throw new Error("Expected audit log");
    expect(log.actorId).toBe("teacher-a1");
    expect(log.actorRole).toBe("teacher");
    expect(log.resourceType).toBe("marks");
    expect(log.action).toBe("update");
    expect(log.beforeHash).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(log.afterHash).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(log.beforeHash).not.toBe(log.afterHash);
  });

  it("allows head_teacher academic deletes & settings updates but denies users:manage, backup:restore, settings:reset", async () => {
    await expect(approveUserAuthorized(headA, "u-any")).rejects.toThrow(
      AuthzError,
    );
    await expect(applyBackupAuthorized(headA, "{}")).rejects.toThrow(
      AuthzError,
    );
    await expect(runFactoryResetAuthorized(headA)).rejects.toThrow(AuthzError);

    await saveGradingScaleAuthorized(headA, [
      { schoolId: "school-a", minPercent: 0, gpa: 0, grade: "F", remark: "F" },
      { schoolId: "school-a", minPercent: 40, gpa: 2, grade: "C", remark: "C" },
    ]);
    await authorizeExportAction(headA, "report_card", { classId: 1 });
    await deleteStudentAuthorized(headA, "2_1");
    expect(await db.students.get("2_1")).toBeUndefined();

    const logs = await listAuditLogsAuthorized(headA);
    expect(logs.map((l) => `${l.resourceType}:${l.action}`)).toEqual(
      expect.arrayContaining([
        "settings:update",
        "report_card:export",
        "student:delete",
      ]),
    );
  });

  it("blocks cross-school access by admin B into school A", async () => {
    const listA = await listStudentsAuthorized(adminA);
    expect(listA.map((s) => s.id)).toEqual(["1_1", "2_1"]);
    const listB = await listStudentsAuthorized(adminB);
    expect(listB.map((s) => s.id)).toEqual(["3_1"]);

    await expect(deleteStudentAuthorized(adminB, "1_1")).rejects.toThrow(
      AuthzError,
    );
    await expect(
      saveClassesAuthorized(adminB, [
        { schoolId: "school-a", id: 1, name: "Hijack", subjects: [] },
      ]),
    ).rejects.toThrow(AuthzError);
  });

  it("blocks privilege escalation via signup and enforces last-admin protection", async () => {
    // First-run creates approved admin
    const first = await signUpLocal(
      "admin1@school.local",
      "StrongPass#1",
      "First Admin",
      "Test School",
    );
    expect(first.profile.role).toBe("admin");
    expect(first.profile.approved).toBe(true);

    // Attempting to inject role/approved via untrusted overrides fails closed with AuthzError
    await expect(
      signUpLocal(
        "attacker@school.local",
        "StrongPass#1",
        "Attacker",
        "Test School",
        { role: "admin", approved: true },
      ),
    ).rejects.toThrow(AuthzError);

    // Normal subsequent signup creates unapproved teacher with NO assigned classes
    const second = await signUpLocal(
      "t2@school.local",
      "StrongPass#2",
      "Teacher Two",
      "Test School",
    );
    expect(second.pendingApproval).toBe(true);
    expect(second.profile.role).toBe("teacher");
    expect(second.profile.approved).toBe(false);
    expect(second.profile.assignedClassIds).toEqual([]);

    const schoolAdmin = mustActor({
      id: first.user.id,
      role: "admin",
      approved: true,
      schoolId: "school",
    });

    // Unapproved teacher cannot execute actions; admin approves & assigns class [1, 2]
    await approveUserAuthorized(schoolAdmin, second.user.id, {
      role: "teacher",
      assignedClassIds: [1, 2],
    });
    const approvedRow = await db.users.get(second.user.id);
    expect(approvedRow?.approved).toBe(true);
    expect(approvedRow?.assignedClassIds).toEqual([1, 2]);

    // Last admin cannot demote themselves or be demoted
    await expect(
      updateUserRoleAndScopeAuthorized(
        schoolAdmin,
        first.user.id,
        "teacher",
        [1],
      ),
    ).rejects.toThrow(/সর্বশেষ অ্যাডমিনের/);
  });
});

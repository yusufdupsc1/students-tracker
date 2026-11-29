import { beforeEach, describe, expect, it, vi } from "vitest";
import Dexie from "dexie";
import { db } from "../db/schema";
import { deriveActorFromVerifiedUser, type Actor } from "../auth/policy";
import {
  ConflictError,
  InvariantError,
  parseClassId,
  parseSchoolId,
} from "../domain";
import type { ValidatedImport } from "../lib/importXlsx";
import { validateImportResult } from "../lib/importSchema";
import { createScopedRepositories } from "../repositories/scopedRepo";
import { resetTestDb } from "../test/dbHelper";
import {
  changeStudentClass,
  changeStudentRoll,
  copyTermMarks,
  deleteStudent,
  importRoster,
  importRosterChunked,
  listImportJobs,
  saveClassMarksBatch,
  saveMarks,
  saveMtrBatch,
  saveSchoolProfile,
  saveStudent,
  takeAttendance,
  updateUserRoleAndScope,
} from "./index";

function mustActor(
  input: Parameters<typeof deriveActorFromVerifiedUser>[0],
): Actor {
  const actor = deriveActorFromVerifiedUser(input);
  if (!actor) throw new Error("Expected verified actor");
  return actor;
}

const CLASS_CONFIG_1 = {
  schoolId: "school-a",
  id: 1,
  name: "প্রথম",
  subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
};

describe("Service Unit-of-Work, OCC, Cascades, and Resumable Chunked Imports", () => {
  let adminA: Actor;

  beforeEach(async () => {
    vi.restoreAllMocks();
    await resetTestDb();
    adminA = mustActor({
      id: "admin-a",
      role: "admin",
      approved: true,
      schoolId: "school-a",
    });

    await db.school.put({
      id: "school-a",
      name: "School A",
      village: "V",
      postOffice: "P",
      upazila: "U",
      district: "D",
    });
    await db.classes.bulkPut([
      CLASS_CONFIG_1,
      {
        schoolId: "school-a",
        id: 2,
        name: "দ্বিতীয়",
        subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
      },
    ]);
    await db.gradingScale.bulkPut([
      { schoolId: "school-a", minPercent: 0, gpa: 0, grade: "F", remark: "F" },
      {
        schoolId: "school-a",
        minPercent: 40,
        gpa: 2,
        grade: "C",
        remark: "Pass",
      },
    ]);
    await db.students.bulkPut([
      {
        schoolId: "school-a",
        id: "1_1",
        classId: 1,
        roll: 1,
        name: "Rahim",
        marks: { বাংলা: 30 },
        termMarks: { term1: { বাংলা: 30 }, term2: {}, term3: {} },
      },
      {
        schoolId: "school-a",
        id: "1_2",
        classId: 1,
        roll: 2,
        name: "Karim",
        marks: { বাংলা: 40 },
        termMarks: { term1: { বাংলা: 40 }, term2: {}, term3: {} },
      },
    ]);
    await db.mtrRecords.put({
      schoolId: "school-a",
      id: "1_1_baseline",
      studentId: "1_1",
      classId: 1,
      roll: 1,
      phase: "baseline",
      banglaReading: "yes",
      mathFourRules: "yes",
      englishReading: "unassessed",
    });
    await db.flnPhases.put({
      schoolId: "school-a",
      id: "1_1_baseline_bangla",
      studentId: "1_1",
      classId: 1,
      roll: 1,
      phase: "baseline",
      subject: "bangla",
      scores: { bn_1: 3 },
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    await db.attendance.put({
      schoolId: "school-a",
      id: "1_1_2026-02-01",
      studentId: "1_1",
      classId: 1,
      date: "2026-02-01",
      status: "present",
      updatedAt: "2026-02-01T09:00:00.000Z",
    });
  });

  it("1a. rolls back marks write completely if audit log write throws inside UoW", async () => {
    const auditSpy = vi
      .spyOn(db.auditLogs, "add")
      .mockRejectedValueOnce(new Error("Simulated audit failure"));

    await expect(
      saveMarks(adminA, {
        studentId: "1_1",
        classConfig: CLASS_CONFIG_1,
        term: "term1",
        rawMarks: { বাংলা: "48" },
      }),
    ).rejects.toThrow(/Simulated audit failure/);

    auditSpy.mockRestore();
    const afterStudent = await db.students.get("1_1");
    expect(afterStudent?.marks?.বাংলা).toBe(30);
    expect(afterStudent?.version).toBe(1);
    expect(await db.auditLogs.count()).toBe(0);
  });

  it("1b. rolls back attendance + student % cascade completely if audit write fails", async () => {
    const auditSpy = vi
      .spyOn(db.auditLogs, "add")
      .mockRejectedValueOnce(new Error("Audit disk full"));

    await expect(
      takeAttendance(adminA, {
        classId: 1,
        date: "2026-02-02",
        statuses: { "1_1": "absent" },
      }),
    ).rejects.toThrow(/Audit disk full/);

    auditSpy.mockRestore();
    expect(await db.attendance.get("1_1_2026-02-02")).toBeUndefined();
    const s = await db.students.get("1_1");
    expect(s?.attendance).toBeUndefined();
    expect(s?.version).toBe(1);
  });

  it("1c. rolls back multi-row saveClassMarksBatch when Nth write fails (zero partial commits)", async () => {
    const realPut = db.students.put.bind(db.students);
    let callCount = 0;
    const putSpy = vi
      .spyOn(db.students, "put")
      .mockImplementation((...args) => {
        callCount += 1;
        if (callCount === 2) {
          return Dexie.Promise.reject(
            new Error("Simulated failure on 2nd student write"),
          );
        }
        return realPut(...args);
      });

    await expect(
      saveClassMarksBatch(adminA, {
        classConfig: CLASS_CONFIG_1,
        term: "term1",
        rows: [
          { studentId: "1_1", rawMarks: { বাংলা: "49" }, expectedVersion: 1 },
          { studentId: "1_2", rawMarks: { বাংলা: "47" }, expectedVersion: 1 },
        ],
      }),
    ).rejects.toThrow(/Simulated failure on 2nd student write/);

    putSpy.mockRestore();
    // 1st row MUST have rolled back to original mark 30 & version 1!
    expect((await db.students.get("1_1"))?.marks?.বাংলা).toBe(30);
    expect((await db.students.get("1_1"))?.version).toBe(1);
    expect((await db.students.get("1_2"))?.marks?.বাংলা).toBe(40);
    expect(await db.auditLogs.count()).toBe(0);
  });

  it("1d. rolls back copyTermMarks completely if failure occurs mid-batch", async () => {
    const realPut = db.students.put.bind(db.students);
    let writes = 0;
    const putSpy = vi
      .spyOn(db.students, "put")
      .mockImplementation((...args) => {
        writes += 1;
        if (writes === 2) {
          return Dexie.Promise.reject(new Error("Copy aborted on 2nd row"));
        }
        return realPut(...args);
      });

    await expect(
      copyTermMarks(adminA, {
        classConfig: CLASS_CONFIG_1,
        fromTerm: "term1",
        toTerm: "term2",
        studentIds: ["1_1", "1_2"],
      }),
    ).rejects.toThrow(/Copy aborted/);

    putSpy.mockRestore();
    expect((await db.students.get("1_1"))?.termMarks?.term2).toEqual({});
    expect((await db.students.get("1_2"))?.termMarks?.term2).toEqual({});
  });

  it("1e. rolls back all tables on atomic importRoster if bulkPut throws mid-transaction", async () => {
    const payload = validateImportResult({
      school: {
        id: "school-a",
        name: "Replaced School",
        village: "X",
        postOffice: "Y",
        upazila: "Z",
        district: "W",
      },
      gradingScale: [
        { minPercent: 0, gpa: 0, grade: "F", remark: "F" },
        { minPercent: 50, gpa: 3, grade: "B", remark: "B" },
      ],
      classes: [
        {
          id: 1,
          name: "New C1",
          subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
        },
      ],
      students: [
        { id: "1_9", classId: 1, roll: 9, name: "New Student", marks: {} },
      ],
      issues: [],
    });

    const bulkPutSpy = vi
      .spyOn(db.students, "bulkPut")
      .mockRejectedValueOnce(new Error("Simulated disk quota error"));

    await expect(importRoster(adminA, payload)).rejects.toThrow(
      /Simulated disk quota error/,
    );

    bulkPutSpy.mockRestore();
    // Pre-import school and students must remain intact!
    expect((await db.school.get("school-a"))?.name).toBe("School A");
    expect((await db.students.get("1_1"))?.name).toBe("Rahim");
    expect(await db.students.get("1_9")).toBeUndefined();
  });

  it("2. bans read-modify-write and cascade repository helpers outside a readwrite Dexie transaction", async () => {
    const sId = parseSchoolId("school-a");
    const cId = parseClassId(1);
    if (!sId.ok || !cId.ok) throw new Error("bad id");
    const repo = createScopedRepositories({
      schoolId: sId.value,
      classIds: [cId.value],
    });
    const st = await db.students.get("1_1");

    await expect(repo.students.putWithOcc(st!, 1)).rejects.toThrow(
      InvariantError,
    );
    await expect(
      repo.students.cascadeDeleteWithRelations("1_1"),
    ).rejects.toThrow(InvariantError);
    await expect(
      repo.students.cascadeMigrateStudentId({
        previousId: "1_1",
        candidate: { ...st!, id: "1_9", roll: 9 },
      }),
    ).rejects.toThrow(InvariantError);
    await expect(repo.attendance.putBatchWithVersion([])).rejects.toThrow(
      InvariantError,
    );
  });

  it("3a. concurrent saves on the same marks row produce 1 success + 1 ConflictError (no silent overwrite)", async () => {
    const loaded = await db.students.get("1_1");
    expect(loaded?.version).toBe(1);

    const [r1, r2] = await Promise.allSettled([
      saveMarks(adminA, {
        studentId: "1_1",
        classConfig: CLASS_CONFIG_1,
        term: "term1",
        rawMarks: { বাংলা: "45" },
        expectedVersion: loaded!.version,
      }),
      saveMarks(adminA, {
        studentId: "1_1",
        classConfig: CLASS_CONFIG_1,
        term: "term1",
        rawMarks: { বাংলা: "12" },
        expectedVersion: loaded!.version,
      }),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === "fulfilled");
    const rejected = [r1, r2].filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const reason = (rejected[0] as PromiseRejectedResult).reason;
    expect(reason).toBeInstanceOf(ConflictError);
    expect(reason.expectedVersion).toBe(1);
    expect(reason.actualVersion).toBe(2);

    const finalRow = await db.students.get("1_1");
    expect(finalRow?.version).toBe(2);
    expect(finalRow?.marks?.বাংলা).toBe(45);
  });

  it("3b. concurrent saves via saveStudent, saveSchoolProfile, updateUserRoleAndScope, saveMtrBatch enforce OCC ConflictError", async () => {
    const loadedStudent = (await db.students.get("1_1"))!;
    const [s1, s2] = await Promise.allSettled([
      saveStudent(
        adminA,
        { ...loadedStudent, name: "Winner" },
        { previousId: "1_1", expectedVersion: loadedStudent.version },
      ),
      saveStudent(
        adminA,
        { ...loadedStudent, name: "Loser" },
        { previousId: "1_1", expectedVersion: loadedStudent.version },
      ),
    ]);
    expect([s1.status, s2.status].sort()).toEqual(["fulfilled", "rejected"]);
    expect((await db.students.get("1_1"))?.name).toBe("Winner");

    const loadedSchool = (await db.school.get("school-a"))!;
    await saveSchoolProfile(
      adminA,
      { ...loadedSchool, name: "School A v2" },
      { expectedVersion: loadedSchool.version },
    );
    await expect(
      saveSchoolProfile(
        adminA,
        { ...loadedSchool, name: "Stale School" },
        { expectedVersion: loadedSchool.version },
      ),
    ).rejects.toThrow(ConflictError);

    await db.users.put({
      id: "teacher-u1",
      email: "t1@school.local",
      fullName: "T1",
      passwordHash: "hash",
      role: "teacher",
      approved: true,
      assignedClassIds: [1],
      schoolId: "school-a",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    const u = (await db.users.get("teacher-u1"))!;
    await updateUserRoleAndScope(adminA, u.id, "teacher", [1, 2], {
      expectedVersion: u.version,
    });
    await expect(
      updateUserRoleAndScope(adminA, u.id, "head_teacher", "all", {
        expectedVersion: u.version,
      }),
    ).rejects.toThrow(ConflictError);

    await expect(
      saveMtrBatch(adminA, 1, [
        {
          schoolId: "school-a",
          id: "1_1_baseline",
          studentId: "1_1",
          classId: 1,
          roll: 1,
          phase: "baseline",
          banglaReading: "no",
          mathFourRules: "no",
          englishReading: "no",
          expectedVersion: 99,
        },
      ]),
    ).rejects.toThrow(ConflictError);
  });

  it("4. chunked durable import persists progress per chunk, survives mid-import failure, and resumes cleanly", async () => {
    const fiveStudents = [1, 2, 3, 4, 5].map((roll) => ({
      schoolId: "school-a",
      id: `1_${roll}`,
      classId: 1,
      roll,
      name: `Student ${roll}`,
      marks: { বাংলা: 30 + roll },
    }));
    const validated = {
      school: {
        id: "school-a",
        name: "School A",
        village: "V",
        postOffice: "P",
        upazila: "U",
        district: "D",
      },
      gradingScale: [
        {
          schoolId: "school-a",
          minPercent: 0,
          gpa: 0,
          grade: "F",
          remark: "F",
        },
        {
          schoolId: "school-a",
          minPercent: 40,
          gpa: 2,
          grade: "C",
          remark: "Pass",
        },
      ],
      classes: [CLASS_CONFIG_1],
      students: fiveStudents,
      issues: [],
      __validated: true,
    } as unknown as ValidatedImport;

    // Fail on chunk #2 (`bulkPut` call 2 when chunkSize = 2: chunks = [2, 2, 1])
    const realBulkPut = db.students.bulkPut.bind(db.students);
    let bulkCall = 0;
    const bulkSpy = vi
      .spyOn(db.students, "bulkPut")
      .mockImplementation((...args) => {
        bulkCall += 1;
        if (bulkCall === 2) {
          return Dexie.Promise.reject(
            new Error("Simulated chunk 2 interruption"),
          );
        }
        return realBulkPut(...args);
      });

    await expect(
      importRosterChunked(adminA, validated, {
        jobId: "job-chunk-test",
        chunkSize: 2,
      }),
    ).rejects.toThrow(/Simulated chunk 2 interruption/);

    bulkSpy.mockRestore();

    // Chunk 1 committed (2 rows), chunk 2 rolled back cleanly (0 partial rows from chunk 2)
    expect(await db.students.count()).toBe(2);
    const jobsAfterFail = await listImportJobs(adminA);
    expect(jobsAfterFail).toHaveLength(1);
    expect(jobsAfterFail[0]).toMatchObject({
      id: "job-chunk-test",
      status: "failed",
      processedCount: 2,
      nextChunkIndex: 1,
      totalItems: 5,
    });

    // Resume from checkpoint -> completes remaining 3 rows without duplicating or resetting chunk 0
    const resumedOutcome = await importRosterChunked(adminA, validated, {
      jobId: "job-chunk-test",
      chunkSize: 2,
    });
    expect(resumedOutcome.resumed).toBe(true);
    expect(resumedOutcome.committed).toBe(true);
    expect(resumedOutcome.job.status).toBe("completed");
    expect(resumedOutcome.job.processedCount).toBe(5);
    expect(await db.students.count()).toBe(5);
  });

  it("5a. cascade: roll change re-keys student + mtrRecords + flnPhases + attendance atomically", async () => {
    const updated = await changeStudentRoll(adminA, {
      studentId: "1_1",
      newRoll: 5,
      expectedVersion: 1,
    });

    expect(updated.id).toBe("1_5");
    expect(updated.roll).toBe(5);
    expect(updated.version).toBe(2);

    expect(await db.students.get("1_1")).toBeUndefined();
    expect(await db.mtrRecords.get("1_1_baseline")).toBeUndefined();
    expect(await db.flnPhases.get("1_1_baseline_bangla")).toBeUndefined();
    expect(await db.attendance.get("1_1_2026-02-01")).toBeUndefined();

    expect(await db.mtrRecords.get("1_5_baseline")).toMatchObject({
      studentId: "1_5",
      roll: 5,
      banglaReading: "yes",
    });
    expect(await db.flnPhases.get("1_5_baseline_bangla")).toMatchObject({
      studentId: "1_5",
      roll: 5,
    });
    expect(await db.attendance.get("1_5_2026-02-01")).toMatchObject({
      studentId: "1_5",
      status: "present",
    });
  });

  it("5b. cascade: class change moves student + cascades classId/id/roll across all child tables", async () => {
    const moved = await changeStudentClass(adminA, {
      studentId: "1_1",
      targetClassId: 2,
      targetRoll: 4,
      expectedVersion: 1,
    });

    expect(moved.id).toBe("2_4");
    expect(moved.classId).toBe(2);
    expect(moved.roll).toBe(4);

    expect(await db.students.get("1_1")).toBeUndefined();
    expect(await db.mtrRecords.get("2_4_baseline")).toMatchObject({
      studentId: "2_4",
      classId: 2,
      roll: 4,
    });
    expect(await db.flnPhases.get("2_4_baseline_bangla")).toMatchObject({
      studentId: "2_4",
      classId: 2,
      roll: 4,
    });
    expect(await db.attendance.get("2_4_2026-02-01")).toMatchObject({
      studentId: "2_4",
      classId: 2,
    });
  });

  it("5c. cascade: deleteStudent removes student + child mtrRecords, flnPhases, attendance and preserves peer students", async () => {
    const res = await deleteStudent(adminA, "1_1", {
      expectedVersion: 1,
      captureUndoSnapshot: true,
    });

    expect(res.deleted?.id).toBe("1_1");
    expect(res.snapshotId).toBeTypeOf("number");
    expect(res.cascades).toEqual({
      mtrCount: 1,
      flnCount: 1,
      attendanceCount: 1,
    });

    expect(await db.students.get("1_1")).toBeUndefined();
    expect(await db.mtrRecords.where("studentId").equals("1_1").count()).toBe(
      0,
    );
    expect(await db.flnPhases.where("studentId").equals("1_1").count()).toBe(0);
    expect(await db.attendance.where("studentId").equals("1_1").count()).toBe(
      0,
    );
    // Peer student unaffected
    expect(await db.students.get("1_2")).toBeDefined();
  });

  it("5d. cascade: takeAttendance recomputes cumulative student attendance % inside same UoW", async () => {
    await takeAttendance(adminA, {
      classId: 1,
      date: "2026-02-02",
      statuses: { "1_1": "absent" },
    });

    // 2026-02-01 present + 2026-02-02 absent => 50%
    const st = await db.students.get("1_1");
    expect(st?.attendance).toBe(50);
    expect(st?.version).toBe(2);
  });
});

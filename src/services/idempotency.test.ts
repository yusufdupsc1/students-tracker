import { beforeEach, describe, expect, it } from "vitest";
import fc from "fast-check";
import { db } from "../db/schema";
import { deriveActorFromVerifiedUser, type Actor } from "../auth/policy";
import { ConflictError, formatIsoDateLocal, generateUuidV7 } from "../domain";
import { validateImportResult } from "../lib/importSchema";
import { getFLSkills } from "../lib/flnSkills";
import { parseAndValidateStudentDraft } from "../lib/studentDraft";
import { SCHOOL_ID } from "../lib/schoolScope";
import { pruneExpiredProcessedOps } from "../repositories/idempotencyRepo";
import { resetTestDb } from "../test/dbHelper";
import type { ClassConfig, GradingScaleRow, Student } from "../types";
import {
  approveUser,
  changeStudentClass,
  changeStudentRoll,
  copyFlnPhaseScores,
  copyTermMarks,
  deleteStudent,
  deleteUser,
  fillAbsentFlnAsBlank,
  fillAbsentMarksAsBlank,
  importRoster,
  importRosterChunked,
  loadDemoData,
  rejectUser,
  restoreBackup,
  restoreSnapshotById,
  saveClasses,
  saveClassMarksBatch,
  saveFlnPhaseBatch,
  saveFlnRubric,
  saveGradingScale,
  saveMarks,
  saveMtrBatch,
  saveSchoolProfile,
  saveStudent,
  takeAttendance,
  updateStudentAttendancePct,
  updateUserRoleAndScope,
} from "./index";

const UUID_V7_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function mustActor(
  input: Parameters<typeof deriveActorFromVerifiedUser>[0],
): Actor {
  const actor = deriveActorFromVerifiedUser(input);
  if (!actor) throw new Error("Expected verified actor");
  return actor;
}

const DEFAULT_SCALE: GradingScaleRow[] = [
  { minPercent: 0, gpa: 0, grade: "F", remark: "অকৃতকার্য" },
  { minPercent: 33, gpa: 1, grade: "D", remark: "চলনসই" },
  { minPercent: 40, gpa: 2, grade: "C", remark: "সন্তোষজনক" },
  { minPercent: 50, gpa: 3, grade: "B", remark: "ভালো" },
  { minPercent: 60, gpa: 3.5, grade: "A-", remark: "উত্তম" },
  { minPercent: 70, gpa: 4, grade: "A", remark: "অতি উত্তম" },
  { minPercent: 80, gpa: 5, grade: "A+", remark: "অসাধারণ" },
];

async function snapshotAllTables() {
  const [
    school,
    gradingScale,
    classes,
    students,
    flnPhases,
    mtrRecords,
    attendance,
    users,
    snapshots,
    auditLogs,
    processedOps,
    syncOutbox,
    meta,
    importJobs,
  ] = await Promise.all([
    db.school.toArray(),
    db.gradingScale.toArray(),
    db.classes.toArray(),
    db.students.toArray(),
    db.flnPhases.toArray(),
    db.mtrRecords.toArray(),
    db.attendance.toArray(),
    db.users.toArray(),
    db.snapshots.toArray(),
    db.auditLogs.toArray(),
    db.processedOps.toArray(),
    db.syncOutbox.toArray(),
    db.meta.toArray(),
    db.importJobs.toArray(),
  ]);

  const byStr =
    <T>(k: (r: T) => string) =>
    (a: T, b: T) =>
      k(a).localeCompare(k(b));

  return {
    school: school.sort(byStr((r) => r.id)),
    gradingScale: gradingScale.sort((a, b) => a.minPercent - b.minPercent),
    classes: classes.sort((a, b) => a.id - b.id),
    students: students.sort(byStr((r) => r.id)),
    flnPhases: flnPhases.sort(byStr((r) => r.id)),
    mtrRecords: mtrRecords.sort(byStr((r) => r.id)),
    attendance: attendance.sort(byStr((r) => r.id)),
    users: users.sort(byStr((r) => r.id)),
    snapshots: snapshots.sort((a, b) => (a.id ?? 0) - (b.id ?? 0)),
    auditLogs: auditLogs.sort((a, b) => (a.id ?? 0) - (b.id ?? 0)),
    processedOps: processedOps.sort(byStr((r) => r.opId)),
    syncOutbox: syncOutbox.sort(byStr((r) => r.opId)),
    meta: meta.sort(byStr((r) => r.key)),
    importJobs: importJobs.sort(byStr((r) => r.id)),
  };
}

async function seedSchoolA(): Promise<{
  adminA: Actor;
  class1: ClassConfig;
  class2: ClassConfig;
  student1: Student;
  student2: Student;
}> {
  await resetTestDb();
  const adminA = mustActor({
    id: "admin-a",
    role: "admin",
    approved: true,
    schoolId: "school-a",
  });
  const class1: ClassConfig = {
    schoolId: "school-a",
    id: 1,
    name: "প্রথম",
    subjects: [
      { id: "bn", name: "বাংলা", fullMarks: 50 },
      { id: "math", name: "গণিত", fullMarks: 50 },
    ],
  };
  const class2: ClassConfig = {
    schoolId: "school-a",
    id: 2,
    name: "দ্বিতীয়",
    subjects: [
      { id: "bn", name: "বাংলা", fullMarks: 50 },
      { id: "math", name: "গণিত", fullMarks: 50 },
    ],
  };

  await db.school.put({
    id: "school-a",
    name: "School A",
    village: "V",
    postOffice: "P",
    upazila: "U",
    district: "D",
    termWeights: { term1: 20, term2: 30, term3: 50 },
  });
  await db.gradingScale.bulkPut(
    DEFAULT_SCALE.map((r) => ({ ...r, schoolId: "school-a" })),
  );
  await db.classes.bulkPut([class1, class2]);
  await db.users.bulkPut([
    {
      id: "admin-a",
      schoolId: "school-a",
      email: "admin@a.local",
      passwordHash: "hash-a",
      fullName: "Admin A",
      role: "admin",
      approved: true,
      assignedClassIds: "all",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "pending-u",
      schoolId: "school-a",
      email: "pending@a.local",
      passwordHash: "hash-p",
      fullName: "Pending Teacher",
      role: "teacher",
      approved: false,
      assignedClassIds: [1],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "teacher-u",
      schoolId: "school-a",
      email: "teacher@a.local",
      passwordHash: "hash-t",
      fullName: "Teacher U",
      role: "teacher",
      approved: true,
      assignedClassIds: [1],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  ]);

  const s1Id = generateUuidV7();
  const s2Id = generateUuidV7();
  const student1: Student = {
    schoolId: "school-a",
    id: s1Id,
    classId: 1,
    roll: 1,
    name: "আয়েশা",
    marks: { বাংলা: 40, গণিত: 45 },
    termMarks: {
      term1: { বাংলা: 40, গণিত: 45 },
      term2: {},
      term3: {},
    },
    version: 1,
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const student2: Student = {
    schoolId: "school-a",
    id: s2Id,
    classId: 1,
    roll: 2,
    name: "রহিম",
    marks: { বাংলা: 30 },
    termMarks: {
      term1: { বাংলা: 30, গণিত: null },
      term2: {},
      term3: {},
    },
    version: 1,
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  await db.students.bulkPut([student1, student2]);

  return { adminA, class1, class2, student1, student2 };
}

describe("Idempotency & stable identity bug reproductions", () => {
  let adminA: Actor;
  let adminB: Actor;

  beforeEach(async () => {
    await resetTestDb();
    adminA = mustActor({
      id: "admin-a",
      role: "admin",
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
        village: "V",
        postOffice: "P",
        upazila: "U",
        district: "D",
      },
      {
        id: "school-b",
        name: "School B",
        village: "V",
        postOffice: "P",
        upazila: "U",
        district: "D",
      },
    ]);
    await db.classes.bulkPut([
      {
        schoolId: "school-a",
        id: 1,
        name: "প্রথম",
        subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
      },
    ]);
  });

  it("BUG 1: client-side student creation generates UUIDv7 PKs (not colliding composite classId_roll PKs)", async () => {
    const draft = parseAndValidateStudentDraft(
      {
        schoolId: "school-a",
        classId: 1,
        rollRaw: "1",
        name: "আয়েশা",
        attendanceRaw: "",
        marksRaw: { বাংলা: "40" },
      },
      { activeSubjects: [{ name: "বাংলা", fullMarks: 50 }] },
    );
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;

    expect(draft.value.id).toMatch(UUID_V7_RE);

    // Multi-tenant offline creates in school-a and school-b with classId=1, roll=1 must not collide
    const sA = await saveStudent(adminA, {
      schoolId: "school-a",
      id: draft.value.id,
      classId: 1,
      roll: 1,
      name: "School A Roll 1",
      marks: { বাংলা: 40 },
    });
    const draftB = parseAndValidateStudentDraft(
      {
        schoolId: "school-b",
        classId: 1,
        rollRaw: "1",
        name: "ফাতিমা",
        attendanceRaw: "",
        marksRaw: { বাংলা: "42" },
      },
      { activeSubjects: [{ name: "বাংলা", fullMarks: 50 }] },
    );
    expect(draftB.ok).toBe(true);
    if (!draftB.ok) return;

    const sB = await saveStudent(adminB, {
      schoolId: "school-b",
      id: draftB.value.id,
      classId: 1,
      roll: 1,
      name: "School B Roll 1",
      marks: { বাংলা: 42 },
    });
    expect(sA.id).not.toBe(sB.id);
    expect(await db.students.count()).toBe(2);
  });

  it("BUG 2: re-importing identical content hash is a no-op with clear message (no extra snapshots/audit writes)", async () => {
    const validated = validateImportResult({
      school: {
        id: "school-a",
        name: "School A",
        village: "V",
        postOffice: "P",
        upazila: "U",
        district: "D",
      },
      gradingScale: [
        { minPercent: 0, gpa: 0, grade: "F", remark: "F" },
        { minPercent: 40, gpa: 2, grade: "C", remark: "C" },
      ],
      classes: [
        {
          id: 1,
          name: "প্রথম",
          subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
        },
      ],
      students: [
        {
          schoolId: "school-a",
          classId: 1,
          roll: 1,
          name: "Rahim",
          marks: { বাংলা: 45 },
        },
      ],
      issues: [],
    });

    const first = await importRoster(adminA, validated);
    expect(first.committed).toBe(true);
    const snapCountAfterFirst = await db.snapshots.count();
    const auditCountAfterFirst = await db.auditLogs.count();

    const second = await importRoster(adminA, validated);
    expect(second.committed).toBe(false);
    expect((second as { alreadyImported?: boolean }).alreadyImported).toBe(
      true,
    );
    expect(await db.snapshots.count()).toBe(snapCountAfterFirst);
    expect(await db.auditLogs.count()).toBe(auditCountAfterFirst);
  });
});

async function expectServiceOpIdempotent<R>(
  runOnce: (opId: string) => Promise<R>,
  repeatCount: number,
  verifyState?: () => Promise<void>,
) {
  const opId = generateUuidV7();
  const firstResult = await runOnce(opId);
  const firstSnapshot = await snapshotAllTables();

  for (let i = 1; i < repeatCount; i++) {
    const replayResult = await runOnce(opId);
    expect(replayResult).toEqual(firstResult);
    expect(await snapshotAllTables()).toEqual(firstSnapshot);
  }

  if (verifyState) {
    await verifyState();
  }
}

describe("Idempotency property suite: apply(op) x N == apply(op) x 1", () => {
  it("property: saveStudent, changeStudentRoll, changeStudentClass, updateStudentAttendancePct, deleteStudent", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 4 }),
        fc.integer({ min: 10, max: 40 }),
        fc.integer({ min: 0, max: 50 }),
        fc.integer({ min: 0, max: 100 }),
        async (n, newRoll, markVal, attendancePct) => {
          const { adminA, student1, student2 } = await seedSchoolA();
          const createdId = generateUuidV7();

          // 1. saveStudent (create)
          await expectServiceOpIdempotent(
            (opId) =>
              saveStudent(
                adminA,
                {
                  schoolId: "school-a",
                  id: createdId,
                  classId: 1,
                  roll: newRoll,
                  name: `শিক্ষার্থী ${newRoll}`,
                  marks: { বাংলা: markVal, গণিত: markVal },
                },
                { opId },
              ),
            n,
          );

          // 2. changeStudentRoll preserves UUIDv7
          await expectServiceOpIdempotent(
            (opId) =>
              changeStudentRoll(adminA, {
                studentId: student1.id,
                newRoll: newRoll + 50,
                opId,
              }),
            n,
            async () => {
              const s = await db.students.get(student1.id);
              expect(s?.id).toBe(student1.id);
              expect(s?.roll).toBe(newRoll + 50);
            },
          );

          // 3. changeStudentClass preserves UUIDv7
          await expectServiceOpIdempotent(
            (opId) =>
              changeStudentClass(adminA, {
                studentId: student2.id,
                targetClassId: 2,
                targetRoll: 1,
                opId,
              }),
            n,
            async () => {
              const s = await db.students.get(student2.id);
              expect(s?.id).toBe(student2.id);
              expect(s?.classId).toBe(2);
            },
          );

          // 4. updateStudentAttendancePct
          await expectServiceOpIdempotent(
            (opId) =>
              updateStudentAttendancePct(adminA, student1.id, attendancePct, {
                opId,
              }),
            n,
          );

          // 5. deleteStudent
          await expectServiceOpIdempotent(
            (opId) =>
              deleteStudent(adminA, createdId, {
                captureUndoSnapshot: true,
                opId,
              }),
            n,
          );
        },
      ),
      { numRuns: 5 },
    );
  }, 20_000);

  it("property: marks, FLN rubric, FLN batch, MTR batch, copy/fill, and daily attendance", async () => {
    const today = formatIsoDateLocal(new Date());
    const banglaSkills = getFLSkills("bangla");
    const [firstSkill, secondSkill] = banglaSkills;
    if (!firstSkill || !secondSkill) {
      throw new Error("Expected at least two bangla FLN skills");
    }
    const firstSkillKey = firstSkill.key;
    const secondSkillKey = secondSkill.key;
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 4 }),
        fc.integer({ min: 0, max: 50 }),
        fc.integer({ min: 0, max: 3 }),
        fc.constantFrom<"present" | "absent" | "leave">(
          "present",
          "absent",
          "leave",
        ),
        fc.constantFrom<"yes" | "no" | "unassessed">("yes", "no", "unassessed"),
        async (n, markVal, flnScore, attStatus, mtrStatus) => {
          const { adminA, class1, student1, student2 } = await seedSchoolA();

          await expectServiceOpIdempotent(
            (opId) =>
              saveMarks(adminA, {
                studentId: student1.id,
                classConfig: class1,
                term: "term1",
                rawMarks: { বাংলা: String(markVal), গণিত: String(markVal) },
                opId,
              }),
            n,
          );

          await expectServiceOpIdempotent(
            (opId) =>
              saveClassMarksBatch(adminA, {
                classConfig: class1,
                term: "term1",
                rows: [
                  {
                    studentId: student2.id,
                    rawMarks: { বাংলা: String(markVal) },
                  },
                ],
                opId,
              }),
            n,
          );

          await expectServiceOpIdempotent(
            (opId) =>
              copyTermMarks(adminA, {
                classConfig: class1,
                fromTerm: "term1",
                toTerm: "term2",
                studentIds: [student1.id, student2.id],
                captureUndoSnapshot: true,
                opId,
              }),
            n,
          );

          await expectServiceOpIdempotent(
            (opId) =>
              fillAbsentMarksAsBlank(adminA, {
                classConfig: class1,
                term: "term3",
                studentIds: [student1.id],
                captureUndoSnapshot: true,
                opId,
              }),
            n,
          );

          await expectServiceOpIdempotent(
            (opId) =>
              saveFlnRubric(adminA, {
                student: student1,
                phase: "baseline",
                subject: "bangla",
                rawScores: { [firstSkillKey]: String(flnScore) },
                opId,
              }),
            n,
          );

          await expectServiceOpIdempotent(
            (opId) =>
              saveFlnPhaseBatch(adminA, {
                classId: 1,
                phase: "midline",
                subject: "bangla",
                patches: [
                  {
                    student: student2,
                    scoresPatch: { [firstSkillKey]: flnScore },
                  },
                ],
                opId,
              }),
            n,
          );

          await expectServiceOpIdempotent(
            (opId) =>
              copyFlnPhaseScores(adminA, {
                classId: 1,
                fromPhase: "baseline",
                toPhase: "endline",
                subject: "bangla",
                students: [student1],
                opId,
              }),
            n,
          );

          await expectServiceOpIdempotent(
            (opId) =>
              fillAbsentFlnAsBlank(adminA, {
                classId: 1,
                phase: "midline",
                subject: "bangla",
                students: [student1, student2],
                subtaskKeys: [secondSkillKey],
                opId,
              }),
            n,
          );

          const mtrId = generateUuidV7();
          const mtrUpdatedAt = new Date().toISOString();
          await expectServiceOpIdempotent(
            (opId) =>
              saveMtrBatch(
                adminA,
                1,
                [
                  {
                    id: mtrId,
                    schoolId: "school-a",
                    studentId: student1.id,
                    classId: 1,
                    roll: student1.roll,
                    phase: "baseline",
                    banglaReading: mtrStatus,
                    mathFourRules: mtrStatus,
                    englishReading: mtrStatus,
                    updatedAt: mtrUpdatedAt,
                  },
                ],
                { opId },
              ),
            n,
          );

          await expectServiceOpIdempotent(
            (opId) =>
              takeAttendance(adminA, {
                classId: 1,
                date: today,
                statuses: {
                  [student1.id]: attStatus,
                  [student2.id]: attStatus,
                },
                opId,
              }),
            n,
          );
        },
      ),
      { numRuns: 4 },
    );
  }, 20_000);

  it("property: settings, users, snapshots, backup, and import services", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 4 }),
        fc.string({ minLength: 3, maxLength: 18 }),
        async (n, rawName) => {
          const { adminA, class1 } = await seedSchoolA();
          const schoolName = rawName.replace(/[<>]/g, "").trim() || "School X";

          await expectServiceOpIdempotent(
            (opId) =>
              saveSchoolProfile(
                adminA,
                {
                  id: "school-a",
                  name: schoolName,
                  village: "V",
                  postOffice: "P",
                  upazila: "U",
                  district: "D",
                  termWeights: { term1: 20, term2: 30, term3: 50 },
                },
                { opId },
              ),
            n,
          );

          await expectServiceOpIdempotent(
            (opId) => saveGradingScale(adminA, DEFAULT_SCALE, { opId }),
            n,
          );

          await expectServiceOpIdempotent(
            (opId) => saveClasses(adminA, [class1], { opId }),
            n,
          );

          await expectServiceOpIdempotent(
            (opId) => approveUser(adminA, "pending-u", { opId }),
            n,
          );

          await expectServiceOpIdempotent(
            (opId) =>
              updateUserRoleAndScope(
                adminA,
                "teacher-u",
                "head_teacher",
                "all",
                { opId },
              ),
            n,
          );

          await expectServiceOpIdempotent(
            (opId) => rejectUser(adminA, "pending-u", { opId }),
            n,
          );

          await expectServiceOpIdempotent(
            (opId) => deleteUser(adminA, "teacher-u", { opId }),
            n,
          );

          const snapId = await db.snapshots.add({
            schoolId: "school-a",
            createdAt: new Date().toISOString(),
            reason: "pre-backup-snap",
            json: JSON.stringify({
              version: 2,
              exportedAt: new Date().toISOString(),
              schoolId: "school-a",
              school: {
                id: "school-a",
                name: schoolName,
                village: "V",
                postOffice: "P",
                upazila: "U",
                district: "D",
              },
              gradingScale: DEFAULT_SCALE,
              classes: [class1],
              students: [],
              mtrRecords: [],
              flnPhases: [],
              attendance: [],
            }),
          });

          await expectServiceOpIdempotent(
            (opId) => restoreSnapshotById(adminA, snapId, { opId }),
            n,
          );

          const backupJson = JSON.stringify({
            version: 2,
            exportedAt: new Date().toISOString(),
            schoolId: "school-a",
            school: {
              id: "school-a",
              name: `${schoolName} Restored`,
              village: "V",
              postOffice: "P",
              upazila: "U",
              district: "D",
            },
            gradingScale: DEFAULT_SCALE,
            classes: [class1],
            students: [],
            mtrRecords: [],
            flnPhases: [],
            attendance: [],
          });

          await expectServiceOpIdempotent(
            (opId) =>
              restoreBackup(adminA, backupJson, {
                captureUndoSnapshot: true,
                opId,
              }),
            n,
          );

          const validatedImport = validateImportResult({
            school: {
              id: "school-a",
              name: schoolName,
              village: "V",
              postOffice: "P",
              upazila: "U",
              district: "D",
            },
            gradingScale: DEFAULT_SCALE,
            classes: [class1],
            students: [
              {
                schoolId: "school-a",
                classId: 1,
                roll: 1,
                name: "ইমপোর্ট শিক্ষার্থী",
                marks: { বাংলা: 44, গণিত: 41 },
              },
            ],
            issues: [],
          });

          await expectServiceOpIdempotent(
            (opId) => importRoster(adminA, validatedImport, { opId }),
            n,
          );

          const validatedChunkImport = validateImportResult({
            school: {
              id: "school-a",
              name: `${schoolName} Chunked`,
              village: "V",
              postOffice: "P",
              upazila: "U",
              district: "D",
            },
            gradingScale: DEFAULT_SCALE,
            classes: [class1],
            students: [
              {
                schoolId: "school-a",
                classId: 1,
                roll: 1,
                name: "চাঙ্কড ১",
                marks: { বাংলা: 42 },
              },
              {
                schoolId: "school-a",
                classId: 1,
                roll: 2,
                name: "চাঙ্কড ২",
                marks: { বাংলা: 38 },
              },
            ],
            issues: [],
          });

          await expectServiceOpIdempotent(
            (opId) =>
              importRosterChunked(adminA, validatedChunkImport, {
                chunkSize: 1,
                opId,
              }),
            n,
          );

          // Test loadDemoData idempotently on DEFAULT SCHOOL_ID
          const demoAdmin = mustActor({
            id: "admin-default",
            role: "admin",
            approved: true,
            schoolId: SCHOOL_ID,
          });
          await expectServiceOpIdempotent(
            (opId) => loadDemoData(demoAdmin, { replace: true, opId }),
            n,
          );
        },
      ),
      { numRuns: 3 },
    );
  }, 25_000);
});

describe("Full outbox replay, import file hashing, conflict & TTL", () => {
  it("full offline outbox replay in-order and reverse-order is a strict no-op", async () => {
    const { adminA, class1, student1 } = await seedSchoolA();
    const today = formatIsoDateLocal(new Date());
    const newId = generateUuidV7();
    const banglaSkills = getFLSkills("bangla");

    const mtrOutboxId = generateUuidV7();
    const mtrOutboxTs = new Date().toISOString();
    const outbox: Array<() => Promise<unknown>> = [
      () =>
        saveStudent(
          adminA,
          {
            schoolId: "school-a",
            id: newId,
            classId: 1,
            roll: 5,
            name: "আউটবক্স শিক্ষার্থী",
            marks: { বাংলা: 38, গণিত: 44 },
          },
          { opId: "01950000-0000-7000-8000-000000000001" },
        ),
      () =>
        saveMarks(adminA, {
          studentId: student1.id,
          classConfig: class1,
          term: "term2",
          rawMarks: { বাংলা: "48", গণিত: "49" },
          opId: "01950000-0000-7000-8000-000000000002",
        }),
      () =>
        takeAttendance(adminA, {
          classId: 1,
          date: today,
          statuses: { [student1.id]: "present", [newId]: "leave" },
          opId: "01950000-0000-7000-8000-000000000003",
        }),
      () => {
        const [firstSkill, secondSkill] = banglaSkills;
        if (!firstSkill || !secondSkill) {
          throw new Error("Expected at least two bangla FLN skills");
        }
        return saveFlnRubric(adminA, {
          student: student1,
          phase: "baseline",
          subject: "bangla",
          rawScores: { [firstSkill.key]: "2", [secondSkill.key]: "3" },
          opId: "01950000-0000-7000-8000-000000000004",
        });
      },
      () =>
        saveMtrBatch(
          adminA,
          1,
          [
            {
              id: mtrOutboxId,
              schoolId: "school-a",
              studentId: student1.id,
              classId: 1,
              roll: student1.roll,
              phase: "baseline",
              banglaReading: "yes",
              mathFourRules: "no",
              englishReading: "unassessed",
              updatedAt: mtrOutboxTs,
            },
          ],
          { opId: "01950000-0000-7000-8000-000000000005" },
        ),
      () =>
        saveSchoolProfile(
          adminA,
          {
            id: "school-a",
            name: "School A Outbox Synced",
            village: "V",
            postOffice: "P",
            upazila: "U",
            district: "D",
            termWeights: { term1: 20, term2: 30, term3: 50 },
          },
          { opId: "01950000-0000-7000-8000-000000000006" },
        ),
    ];

    for (const step of outbox) {
      await step();
    }
    const baseline = await snapshotAllTables();

    // Forward replay
    for (const step of outbox) {
      await step();
    }
    expect(await snapshotAllTables()).toEqual(baseline);

    // Out-of-order (reverse) replay
    for (const step of [...outbox].reverse()) {
      await step();
    }
    expect(await snapshotAllTables()).toEqual(baseline);
  });

  it("re-importing same file with newly parsed UUIDs is a no-op; changed file updates preserving UUIDv7s", async () => {
    const { adminA, class1 } = await seedSchoolA();
    const today = formatIsoDateLocal(new Date());

    const parsePayload = (mark: number) =>
      validateImportResult({
        school: {
          id: "school-a",
          name: "School A",
          village: "V",
          postOffice: "P",
          upazila: "U",
          district: "D",
        },
        gradingScale: DEFAULT_SCALE,
        classes: [class1],
        students: [
          {
            schoolId: "school-a",
            classId: 1,
            roll: 1,
            name: "আয়েশা",
            marks: { বাংলা: mark, গণিত: 40 },
          },
        ],
        issues: [],
      });

    // First import
    const first = await importRoster(adminA, parsePayload(45));
    expect(first.committed).toBe(true);
    const importedStudent = (await db.students.toArray()).find(
      (s) => s.roll === 1,
    );
    expect(importedStudent?.id).toMatch(UUID_V7_RE);
    const stableId = importedStudent!.id;

    // Attach attendance & FLN tied to that stable student UUIDv7
    await takeAttendance(adminA, {
      classId: 1,
      date: today,
      statuses: { [stableId]: "present" },
    });

    // Re-import exact same file (new volatile UUIDs on parsePayload) with a different opId
    const second = await importRoster(adminA, parsePayload(45));
    expect(second.committed).toBe(false);
    expect(second.alreadyImported).toBe(true);
    expect(second.message).toBeTruthy();

    // Changed file -> produces diff & preserves existing stable UUIDv7 PK
    const changed = parsePayload(49);
    const dryChanged = await importRoster(adminA, changed, { dryRun: true });
    expect(dryChanged.alreadyImported).toBe(false);
    expect(dryChanged.diff.updated.length).toBe(1);

    const third = await importRoster(adminA, changed);
    expect(third.committed).toBe(true);
    expect(third.alreadyImported).toBe(false);
    const afterUpdate = await db.students.get(stableId);
    expect(afterUpdate?.id).toBe(stableId);
    expect(afterUpdate?.marks["বাংলা"]).toBe(49);
  });

  it("rejects mismatched payload reuse for same opId with ConflictError and prunes expired processedOps", async () => {
    const { adminA, student1 } = await seedSchoolA();
    const sharedOpId = generateUuidV7();

    await saveStudent(
      adminA,
      { ...student1, name: "প্রথম নাম" },
      { opId: sharedOpId },
    );

    await expect(
      saveStudent(
        adminA,
        { ...student1, name: "অন্য পেলোড" },
        { opId: sharedOpId },
      ),
    ).rejects.toThrow(ConflictError);

    const expiredOpId = generateUuidV7();
    await db.processedOps.put({
      opId: expiredOpId,
      schoolId: "school-a",
      actorId: adminA.userId,
      operation: "saveStudent",
      payloadHash: "deadbeef",
      resultJson: "null",
      createdAt: new Date(Date.now() - 10_000).toISOString(),
      expiresAt: Date.now() - 1_000,
    });

    const pruned = await pruneExpiredProcessedOps(Date.now());
    expect(pruned).toBe(1);
    expect(await db.processedOps.get(expiredOpId)).toBeUndefined();
  });
});

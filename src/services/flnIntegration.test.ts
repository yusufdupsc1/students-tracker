import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../auth/policy";
import { db } from "../db/schema";
import {
  FLN_SKILLS_BANGLA,
  FLN_SKILLS_ENGLISH,
  FLN_SKILLS_MATH,
  getFlnSkills,
} from "../domain/flnRubrics";
import { applyParsedBackup } from "../lib/backup";
import {
  computeStudentPhaseSubjectAvg,
  findFLNRecord,
} from "../lib/flnAnalytics";
import {
  copyFlnPhaseScores,
  fillAbsentFlnAsBlank,
  saveFlnPhaseBatch,
  saveFlnRubric,
} from "./marksService";
import type { Student } from "../types";

const ADMIN_ACTOR: Actor = {
  userId: "admin-fln-1" as Actor["userId"],
  role: "admin",
  approved: true,
  scope: {
    schoolId: "school" as Actor["scope"]["schoolId"],
    classIds: "all",
  },
};

const STUDENT_UUID: Student = {
  id: "0194b1c2-0000-7000-8000-000000000001",
  schoolId: "school",
  classId: 1,
  roll: 4,
  name: "তাসনিম",
  marks: {},
  version: 1,
};

describe("FLN End-to-End Integration (150-mark rubrics, UUIDv7 lookup, Sync Outbox & Legacy Safety)", () => {
  beforeEach(async () => {
    await db.open();
    await db.students.clear();
    await db.flnPhases.clear();
    await db.syncOutbox.clear();
    await db.auditLogs.clear();
    await db.processedOps.clear();
    await db.students.put(STUDENT_UUID);
  });

  it("enforces exact 150-mark rubric totals across Bangla, Math, and English", () => {
    const sum = (list: readonly { maxScore: number }[]) =>
      list.reduce((acc, s) => acc + s.maxScore, 0);

    expect(sum(FLN_SKILLS_BANGLA)).toBe(150);
    expect(FLN_SKILLS_BANGLA.map((s) => s.maxScore)).toEqual([
      50, 10, 10, 10, 10, 10, 10, 10, 10, 20,
    ]);

    expect(sum(FLN_SKILLS_MATH)).toBe(150);
    expect(FLN_SKILLS_MATH.map((s) => s.maxScore)).toEqual([
      10, 10, 10, 20, 20, 10, 10, 20, 20, 20,
    ]);

    expect(sum(FLN_SKILLS_ENGLISH)).toBe(150);
    expect(FLN_SKILLS_ENGLISH.map((s) => s.maxScore)).toEqual([
      52, 8, 10, 10, 10, 10, 20, 10, 10, 10,
    ]);
  });

  it("saves UUIDv7 FLN batch & rubric records at exact max boundaries, resolves them via findFLNRecord, and enqueues syncOutbox", async () => {
    // 1. Bangla max boundary via batch save
    const bnMaxScores: Record<string, number> = {};
    for (const sk of getFlnSkills("bangla")) bnMaxScores[sk.key] = sk.maxScore;

    const savedBnIds = await saveFlnPhaseBatch(ADMIN_ACTOR, {
      classId: 1,
      phase: "baseline",
      subject: "bangla",
      patches: [{ student: STUDENT_UUID, scoresPatch: bnMaxScores }],
    });
    expect(savedBnIds).toEqual([STUDENT_UUID.id]);

    // 2. English max boundary via modal rubric save
    const enRaw: Record<string, string> = {};
    for (const sk of getFlnSkills("english")) {
      enRaw[sk.key] = String(sk.maxScore);
    }
    const savedEnRec = await saveFlnRubric(ADMIN_ACTOR, {
      student: STUDENT_UUID,
      phase: "baseline",
      subject: "english",
      rawScores: enRaw,
      requireAtLeastOne: true,
    });
    expect(savedEnRec.scores.eng_1).toBe(52);
    expect(savedEnRec.scores.eng_2).toBe(8);
    expect(savedEnRec.scores.eng_7).toBe(20);

    // 3. Math max boundary via batch save
    const maMaxScores: Record<string, number> = {};
    for (const sk of getFlnSkills("math")) maMaxScores[sk.key] = sk.maxScore;
    await saveFlnPhaseBatch(ADMIN_ACTOR, {
      classId: 1,
      phase: "baseline",
      subject: "math",
      patches: [{ student: STUDENT_UUID, scoresPatch: maMaxScores }],
    });

    // Verify findFLNRecord resolves all 3 UUIDv7 records cleanly
    const allFln = await db.flnPhases.toArray();
    expect(allFln).toHaveLength(3);
    for (const subj of ["bangla", "math", "english"] as const) {
      const rec = findFLNRecord(allFln, STUDENT_UUID, subj, "baseline");
      expect(rec).toBeDefined();
      const stat = computeStudentPhaseSubjectAvg(
        allFln,
        STUDENT_UUID,
        subj,
        "baseline",
      );
      expect(stat.avgPct).toBeCloseTo(100, 5);
      expect(stat.enteredCount).toBe(10);
    }

    // Verify all 3 mutations were enqueued in syncOutbox
    const outbox = await db.syncOutbox
      .where("schoolId")
      .equals("school")
      .toArray();
    const flnOutbox = outbox.filter((o) => o.entity === "fln");
    expect(flnOutbox).toHaveLength(3);
  });

  it("rejects out-of-range FLN scores above each field's updated maxScore", async () => {
    await expect(
      saveFlnPhaseBatch(ADMIN_ACTOR, {
        classId: 1,
        phase: "baseline",
        subject: "bangla",
        patches: [{ student: STUDENT_UUID, scoresPatch: { bn_1: 51 } }],
      }),
    ).rejects.toThrow();

    await expect(
      saveFlnPhaseBatch(ADMIN_ACTOR, {
        classId: 1,
        phase: "baseline",
        subject: "math",
        patches: [{ student: STUDENT_UUID, scoresPatch: { math_1: 11 } }],
      }),
    ).rejects.toThrow();

    await expect(
      saveFlnPhaseBatch(ADMIN_ACTOR, {
        classId: 1,
        phase: "baseline",
        subject: "english",
        patches: [{ student: STUDENT_UUID, scoresPatch: { eng_2: 9 } }],
      }),
    ).rejects.toThrow();
  });

  it("copies phase scores, fills absent as blank, and restores legacy backups safely without failing validation", async () => {
    // Seed a baseline record
    await saveFlnPhaseBatch(ADMIN_ACTOR, {
      classId: 1,
      phase: "baseline",
      subject: "math",
      patches: [
        { student: STUDENT_UUID, scoresPatch: { math_4: 20, math_1: 10 } },
      ],
    });
    await db.syncOutbox.clear();

    // Copy baseline -> midline
    const copyRes = await copyFlnPhaseScores(ADMIN_ACTOR, {
      classId: 1,
      fromPhase: "baseline",
      toPhase: "midline",
      subject: "math",
      students: [STUDENT_UUID],
    });
    expect(copyRes.updatedCount).toBe(1);

    // Fill absent as blank on midline
    const fillRes = await fillAbsentFlnAsBlank(ADMIN_ACTOR, {
      classId: 1,
      phase: "midline",
      subject: "math",
      students: [STUDENT_UUID],
      subtaskKeys: getFlnSkills("math").map((s) => s.key),
    });
    expect(fillRes.updatedCount).toBe(1);

    // Both copy and fill enqueued syncOutbox
    const flnOutbox = (await db.syncOutbox.toArray()).filter(
      (o) => o.entity === "fln",
    );
    expect(flnOutbox).toHaveLength(2);

    // Restore a backup containing legacy pre-v2.9 out-of-range FLN scores (e.g., eng_2: 20, math_1: 15)
    await applyParsedBackup({
      school: {
        id: "school",
        name: "বেজখন্ড সরকারি প্রাথমিক বিদ্যালয়",
        village: "বেজখন্ড",
        postOffice: "মাত্রাই",
        upazila: "কালাই",
        district: "জয়পুরহাট",
      },
      gradingScale: [
        { minPercent: 40, gpa: 2, grade: "C", remark: "সন্তোষজনক" },
      ],
      classes: [
        {
          id: 1,
          name: "প্রথম",
          subjects: [{ id: "bn", name: "বাংলা", fullMarks: 50 }],
        },
      ],
      students: [STUDENT_UUID],
      mtrRecords: [],
      flnPhases: [
        {
          id: "1_4_baseline_english",
          schoolId: "school",
          studentId: STUDENT_UUID.id,
          classId: 1,
          roll: 4,
          phase: "baseline",
          subject: "english",
          scores: { eng_1: 60, eng_2: 20, eng_7: 25 },
        },
      ],
      attendance: [],
    });

    const restoredFln = await db.flnPhases.get("1_4_baseline_english");
    expect(restoredFln?.scores).toEqual({ eng_1: 52, eng_2: 8, eng_7: 20 });
  });
});

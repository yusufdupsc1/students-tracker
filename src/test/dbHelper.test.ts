import { describe, it, expect, beforeEach } from "vitest";
import { db } from "../db/schema";
import {
  freshTestDb,
  resetTestDb,
  makeSchool,
  makeSubject,
  makeClass,
  makeStudent,
  makeAttendance,
  makeFlnPhase,
  makeMtrRecord,
  seedMinimalDb,
} from "./dbHelper";

describe("dbHelper", () => {
  beforeEach(async () => {
    await freshTestDb();
  });

  it("freshTestDb provides an empty database across all Dexie tables", async () => {
    await db.students.put(makeStudent({ roll: 1, name: "Leaked" }));
    await db.attendance.put(makeAttendance({ studentId: "1_1" }));
    localStorage.setItem("test-key", "leaked");

    await freshTestDb();

    const counts = await Promise.all(db.tables.map((t) => t.count()));
    expect(counts.every((c) => c === 0)).toBe(true);
    expect(localStorage.getItem("test-key")).toBeNull();
  });

  it("resetTestDb clears all tables and resets factory counters", async () => {
    await seedMinimalDb();
    await db.students.put(makeStudent());
    expect(await db.students.count()).toBe(1);

    await resetTestDb();

    const counts = await Promise.all(db.tables.map((t) => t.count()));
    expect(counts.every((c) => c === 0)).toBe(true);
    expect(makeStudent().roll).toBe(1);
  });

  it("factories build valid schema records that persist cleanly in Dexie", async () => {
    const school = makeSchool({ name: "টেস্ট স্কুল" });
    const subj = makeSubject({ id: "science", name: "বিজ্ঞান", fullMarks: 70 });
    const cls = makeClass({ id: 3, name: "তৃতীয়", subjects: [subj] });
    const student = makeStudent({
      classId: 3,
      roll: 4,
      marks: { বিজ্ঞান: 55 },
    });
    const att = makeAttendance({
      classId: 3,
      studentId: student.id,
      date: "2026-04-01",
      status: "absent",
    });
    const fln = makeFlnPhase({
      classId: 3,
      roll: 4,
      phase: "midline",
      subject: "math",
      scores: { math_1: 3 },
    });
    const mtr = makeMtrRecord({
      classId: 3,
      roll: 4,
      banglaReading: "yes",
    });

    await db.school.put(school);
    await db.classes.put(cls);
    await db.students.put(student);
    await db.attendance.put(att);
    await db.flnPhases.put(fln);
    await db.mtrRecords.put(mtr);

    expect((await db.school.get(school.id))?.name).toBe("টেস্ট স্কুল");
    expect((await db.classes.get(3))?.subjects[0]).toEqual(subj);
    expect((await db.students.get("3_4"))?.marks["বিজ্ঞান"]).toBe(55);
    expect((await db.attendance.get("3_4_2026-04-01"))?.status).toBe("absent");
    expect((await db.flnPhases.get("3_4_midline_math"))?.scores.math_1).toBe(3);
    expect((await db.mtrRecords.get("3_4"))?.banglaReading).toBe("yes");
  });
});

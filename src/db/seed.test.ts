import { describe, it, expect, beforeEach } from "vitest";
import { db } from "./schema";
import {
  DEFAULT_CLASSES,
  ensureSchoolCoreDefaults,
  seedDatabase,
} from "./seed";
import { freshTestDb, makeClass, makeStudent } from "../test/dbHelper";

describe("seedDatabase", () => {
  beforeEach(async () => {
    await freshTestDb();
  }, 15000);

  it("seeds the full dataset on an empty DB with non-empty unique subject IDs", async () => {
    const seeded = await seedDatabase();
    expect(seeded).toBe(true);
    expect(await db.classes.count()).toBe(5);
    const c1 = await db.classes.get(1);
    const c3 = await db.classes.get(3);
    const c4 = await db.classes.get(4);
    const c5 = await db.classes.get(5);
    expect(c1?.subjects).toHaveLength(3);
    expect(c3?.subjects).toHaveLength(6);
    expect(c4?.subjects).toHaveLength(6);
    expect(c5?.subjects).toHaveLength(6);

    // Every subject (including Bengali names) must have a non-empty unique ID
    for (const cls of DEFAULT_CLASSES) {
      const ids = cls.subjects.map((s) => s.id);
      expect(ids.every((id) => id.trim().length > 0)).toBe(true);
      expect(new Set(ids).size).toBe(ids.length);
      expect(cls.subjects.every((sub) => sub.fullMarks === 100)).toBe(true);
    }

    expect(await db.students.count()).toBe(0);
    expect(await db.gradingScale.count()).toBe(7);
    expect(await db.users.count()).toBe(0);
  }, 15000);

  it("reload with 1 student and 3 classes keeps all user data (never clears on boot)", async () => {
    await db.school.put({
      id: "school",
      name: "My Real School",
      village: "",
      postOffice: "",
      upazila: "",
      district: "",
    });
    await db.classes.bulkPut([
      makeClass({ id: 1, name: "প্রথম" }),
      makeClass({ id: 2, name: "দ্বিতীয়" }),
      makeClass({ id: 3, name: "তৃতীয়" }),
    ]);
    await db.students.put(
      makeStudent({
        classId: 1,
        roll: 1,
        name: "শিক্ষার্থী ১",
        marks: { বাংলা: 45 },
      }),
    );

    const seeded = await seedDatabase();
    expect(seeded).toBe(false);
    expect(await db.classes.count()).toBe(3);
    expect(await db.students.count()).toBe(1);
    expect((await db.students.get("1_1"))?.name).toBe("শিক্ষার্থী ১");
    expect((await db.school.get("school"))?.name).toBe("My Real School");
  }, 15000);

  it("does not reseed when 1 class and 1 student exist (no isCorrupted wipe)", async () => {
    await db.classes.put(makeClass({ id: 5, name: "পঞ্চম" }));
    await db.students.put(makeStudent({ classId: 5, roll: 1, name: "Lonely" }));

    const seeded = await seedDatabase();
    expect(seeded).toBe(false);
    expect(await db.classes.count()).toBe(1);
    expect(await db.students.count()).toBe(1);
    expect((await db.students.get("5_1"))?.name).toBe("Lonely");
  }, 15000);

  it("does not reseed a healthy database", async () => {
    expect(await seedDatabase()).toBe(true);
    expect(await seedDatabase()).toBe(false);
    expect(await db.students.count()).toBe(0);
  }, 15000);

  it("preserves a healthy 5-class database even when only 1 student exists", async () => {
    expect(await seedDatabase()).toBe(true);
    await db.students.put({
      schoolId: "school",
      id: "1_1",
      classId: 1,
      roll: 1,
      name: "একক শিক্ষার্থী",
      marks: {},
    });

    expect(await seedDatabase()).toBe(false);
    expect(await db.students.count()).toBe(1);
    expect((await db.students.get("1_1"))?.name).toBe("একক শিক্ষার্থী");
  }, 15000);

  it("self-heals missing classes and gradingScale when users already exist (fresh desktop cloud login)", async () => {
    await db.users.put({
      id: "u-desktop-1",
      email: "teacher@example.com",
      fullName: "Desk Teacher",
      role: "teacher",
      schoolId: "school",
      passwordHash: "hash",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      approved: true,
    });

    expect(await db.classes.count()).toBe(0);
    expect(await db.gradingScale.count()).toBe(0);

    const seeded = await seedDatabase();
    expect(seeded).toBe(false);
    expect(await db.classes.count()).toBe(5);
    expect(await db.gradingScale.count()).toBe(7);
    expect(await db.users.count()).toBe(1);
  }, 15000);

  it("ensureSchoolCoreDefaults re-scopes classes and gradingScale for another schoolId without losing configs", async () => {
    await seedDatabase();
    expect(
      await db.classes.where("schoolId").equals("sch-8gqfam").count(),
    ).toBe(0);

    const repaired = await ensureSchoolCoreDefaults("sch-8gqfam");
    expect(repaired).toBe(true);
    expect(
      await db.classes.where("schoolId").equals("sch-8gqfam").count(),
    ).toBe(5);
    expect(
      await db.gradingScale.where("schoolId").equals("sch-8gqfam").count(),
    ).toBe(7);

    // Calling again is a no-op
    expect(await ensureSchoolCoreDefaults("sch-8gqfam")).toBe(false);
  }, 15000);
});

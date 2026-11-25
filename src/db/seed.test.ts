import { describe, it, expect, beforeEach } from "vitest";
import { db } from "./schema";
import { seedDatabase } from "./seed";

async function clearDomain() {
  await db.school.clear();
  await db.gradingScale.clear();
  await db.classes.clear();
  await db.students.clear();
  await db.mtrRecords.clear();
  await db.flnPhases.clear();
  await db.users.clear();
}

describe("seedDatabase", () => {
  beforeEach(async () => {
    await clearDomain();
  }, 15000);

  it("seeds the full dataset on an empty DB (no primary-key collapse)", async () => {
    // Regression test for the P0 schema bug where `schoolId` was listed FIRST
    // (i.e. as the primary key) in Dexie versions 3-4, so every table
    // collapsed to a single row and the whole app showed 1 class / 1 student.
    const seeded = await seedDatabase();
    expect(seeded).toBe(true);
    expect(await db.classes.count()).toBe(5);
    const c3 = await db.classes.get(3);
    const c4 = await db.classes.get(4);
    const c5 = await db.classes.get(5);
    expect(c3?.subjects).toHaveLength(6);
    expect(c4?.subjects).toHaveLength(6);
    expect(c5?.subjects).toHaveLength(6);
    expect(await db.students.count()).toBe(0);
    expect(await db.gradingScale.count()).toBe(7);
    expect(await db.users.count()).toBe(1);
    expect((await db.users.where("email").equals("admin").first())?.role).toBe(
      "admin",
    );
  }, 15000);

  it("heals a collapsed pre-v5 database and preserves the school name", async () => {
    // Simulate the debris left by the buggy schema: one surviving row.
    await db.school.put({
      id: "school",
      name: "My Real School",
      village: "",
      postOffice: "",
      upazila: "",
      district: "",
    });
    await db.classes.put({
      schoolId: "school",
      id: 5,
      name: "পঞ্চম",
      subjects: [],
    });
    await db.students.put({
      schoolId: "school",
      id: "lonely",
      classId: 5,
      roll: 1,
      name: "Lonely",
      marks: {},
    });

    const seeded = await seedDatabase();
    expect(seeded).toBe(true);
    expect(await db.classes.count()).toBe(5);
    const c3 = await db.classes.get(3);
    const c4 = await db.classes.get(4);
    const c5 = await db.classes.get(5);
    expect(c3?.subjects).toHaveLength(6);
    expect(c4?.subjects).toHaveLength(6);
    expect(c5?.subjects).toHaveLength(6);
    expect(await db.students.count()).toBe(0);
    // The teacher's school name must survive the heal, not be reset to default.
    expect((await db.school.get("school"))?.name).toBe("My Real School");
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
});

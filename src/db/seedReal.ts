import { db } from "./schema";
import { stampSchoolId } from "../lib/schoolScope";
import type {
  School,
  GradingScaleRow,
  ClassConfig,
  Student,
  FLNPhaseRecord,
} from "../types";

interface RealSeed {
  school: School;
  gradingScale: GradingScaleRow[];
  classes: ClassConfig[];
  students: Student[];
  flnPhases?: FLNPhaseRecord[];
}

/**
 * Seed the database from the baked-in real spreadsheet data (generated at build
 * time by scripts/seed-from-xlsx.mjs from Result_Card_Bejkhonda_v9_A4.xlsx).
 * The JSON is dynamically imported so it stays out of the initial bundle and is
 * only fetched on first run when the DB is empty.
 * Caller is responsible for the "only when empty" guard.
 */
export async function seedRealData(): Promise<boolean> {
  const seed = (await import("../data/seed.json"))
    .default as unknown as RealSeed;
  if (!seed?.classes?.length) return false;
  await db.transaction(
    "rw",
    db.school,
    db.gradingScale,
    db.classes,
    db.students,
    db.flnPhases,
    async () => {
      await db.school.put(seed.school);
      await db.gradingScale.bulkPut(stampSchoolId(seed.gradingScale));
      await db.classes.bulkPut(stampSchoolId(seed.classes));
      await db.students.bulkPut(stampSchoolId(seed.students));
      if (seed.flnPhases?.length) {
        await db.flnPhases.bulkPut(stampSchoolId(seed.flnPhases));
      }
    },
  );
  return true;
}

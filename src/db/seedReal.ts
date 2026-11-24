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
 * time by scripts/seed-from-xlsx.mjs). The JSON is dynamically imported so it
 * stays out of the initial bundle and is only fetched on first run when the DB
 * is empty. Caller is responsible for the "only when empty" guard.
 */
export async function seedRealData(): Promise<boolean> {
  const mod = await import("../data/seed.json");
  const seed = (mod.default || mod) as unknown as RealSeed;
  if (!seed?.classes?.length) return false;

  // Deduplicate and filter valid students and flnPhases
  const validStudents = (seed.students || []).filter(
    (s) => s && s.id && s.roll > 0,
  );
  const seenPhases = new Set<string>();
  const validPhases: FLNPhaseRecord[] = [];
  for (const p of seed.flnPhases || []) {
    if (p && p.id && !seenPhases.has(p.id) && p.roll > 0) {
      seenPhases.add(p.id);
      validPhases.push(p);
    }
  }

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
      await db.students.bulkPut(stampSchoolId(validStudents));
      if (validPhases.length) {
        await db.flnPhases.bulkPut(stampSchoolId(validPhases));
      }
    },
  );
  return true;
}

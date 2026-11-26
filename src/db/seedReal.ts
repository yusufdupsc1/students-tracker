import { db } from "./schema";
import { stampSchoolId } from "../lib/schoolScope";
import { getFLSkills, type FLNSubject } from "../lib/flnSkills";
import type {
  School,
  GradingScaleRow,
  ClassConfig,
  Student,
  FLNPhaseRecord,
} from "../types";

interface DemoSeed {
  school: School;
  gradingScale: GradingScaleRow[];
  classes: ClassConfig[];
  students: Student[];
  flnPhases?: FLNPhaseRecord[];
}

function sanitizeFlnScores(
  subject: FLNSubject,
  scores: Record<string, number | null>,
): Record<string, number | null> {
  const validKeys = new Set(getFLSkills(subject).map((s) => s.key));
  const cleaned: Record<string, number | null> = {};
  for (const [k, v] of Object.entries(scores)) {
    if (validKeys.has(k)) {
      cleaned[k] = v;
    }
  }
  return cleaned;
}

/**
 * Seed synthetic demo data (fake Bengali names, fake villages, 10-skill FLN)
 * into IndexedDB ONLY on explicit user action (e.g. Import page demo button).
 * Real school data must always be loaded via teacher .xlsx / .enc.json import.
 *
 * Refuses to overwrite existing student records unless `{ replace: true }`.
 */
export async function seedDemoData(options?: {
  replace?: boolean;
}): Promise<boolean> {
  if (!options?.replace) {
    const existingCount = await db.students.count();
    if (existingCount > 0) {
      return false;
    }
  }

  const mod = await import("../data/seed.json");
  const seed = (mod.default || mod) as unknown as DemoSeed;
  if (!seed?.classes?.length) return false;

  const validStudents = (seed.students || []).filter(
    (s) => s && s.id && s.roll > 0 && s.classId >= 1 && s.classId <= 5,
  );
  const seenPhases = new Set<string>();
  const validPhases: FLNPhaseRecord[] = [];
  for (const p of seed.flnPhases || []) {
    if (!p || !p.id || seenPhases.has(p.id) || p.roll <= 0) continue;
    const sanitizedScores = sanitizeFlnScores(p.subject, p.scores || {});
    if (Object.keys(sanitizedScores).length === 0) continue;
    seenPhases.add(p.id);
    validPhases.push({ ...p, scores: sanitizedScores });
  }

  await db.transaction(
    "rw",
    db.school,
    db.gradingScale,
    db.classes,
    db.students,
    db.flnPhases,
    async () => {
      if (options?.replace) {
        await db.students.clear();
        await db.flnPhases.clear();
      }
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

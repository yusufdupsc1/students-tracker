import { logger } from "./logger";
/**
 * School scope — single source of truth for the local lite-mode tenant id.
 *
 * The app is single-school-per-device: every row in the domain tables carries
 * `schoolId: 'school'`, and every page queries with
 * `where('schoolId').equals(schoolId)`. If ANY write path forgets to stamp the
 * id, the row becomes invisible to the whole app (this was a live P0 bug:
 * seed/import/manual/MTR writes all missed it, leaving Dashboard/Roster/
 * Report/Search stuck on "loading" forever).
 *
 * Rules:
 * 1. Stamp via `stampSchoolId()` on every bulk write (seed/import/restore).
 * 2. Set `schoolId: SCHOOL_ID` on every single-row write.
 * 3. `normalizeSchoolId()` runs once at startup to heal rows written by older
 *    versions that missed the stamp.
 */

import { db } from "../db/schema";

export const SCHOOL_ID = "school";

/** Add the local school id to rows that don't have one (mutates nothing, returns new array). */
export function stampSchoolId<T extends { schoolId?: string | undefined }>(
  rows: T[] | undefined | null,
): T[] {
  if (!rows) return [];
  return rows.map((r) => (r.schoolId ? r : { ...r, schoolId: SCHOOL_ID }));
}

/**
 * One-time healing migration for databases written before stamping was
 * enforced. Fills `schoolId` on any row missing it. Safe to run on every
 * startup (no-op when everything is already stamped).
 */
export async function normalizeSchoolId(): Promise<number> {
  let fixed = 0;
  await db.transaction(
    "rw",
    [
      db.gradingScale,
      db.classes,
      db.students,
      db.mtrRecords,
      db.flnPhases,
      db.attendance,
    ],
    async () => {
      // Grading scale is keyed by minPercent; the rest are keyed by id.
      const missingScale = await db.gradingScale
        .filter((r) => !r.schoolId)
        .toArray();
      for (const row of missingScale) {
        await db.gradingScale.update(row.minPercent, { schoolId: SCHOOL_ID });
        fixed++;
      }
      const missingClasses = await db.classes
        .filter((r) => !r.schoolId)
        .toArray();
      for (const row of missingClasses) {
        await db.classes.update(row.id, { schoolId: SCHOOL_ID });
        fixed++;
      }
      const missingStudents = await db.students
        .filter((r) => !r.schoolId)
        .toArray();
      for (const row of missingStudents) {
        await db.students.update(row.id, { schoolId: SCHOOL_ID });
        fixed++;
      }
      const missingMtr = await db.mtrRecords
        .filter((r) => !r.schoolId)
        .toArray();
      for (const row of missingMtr) {
        await db.mtrRecords.update(row.id, { schoolId: SCHOOL_ID });
        fixed++;
      }
      const missingFln = await db.flnPhases
        .filter((r) => !r.schoolId)
        .toArray();
      for (const row of missingFln) {
        await db.flnPhases.update(row.id, { schoolId: SCHOOL_ID });
        fixed++;
      }
      const missingAttendance = await db.attendance
        .filter((r) => !r.schoolId)
        .toArray();
      for (const row of missingAttendance) {
        await db.attendance.update(row.id, { schoolId: SCHOOL_ID });
        fixed++;
      }
    },
  );
  if (fixed > 0) logger.info("school_scope.healed", { count: fixed });
  return fixed;
}

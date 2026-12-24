import Dexie from "dexie";
import { db } from "./schema";
import { buildBackup, applyBackup } from "../lib/backup";
import { SCHOOL_ID } from "../lib/schoolScope";

const MAX_SNAPSHOTS = 5;

/**
 * Capture a full-data snapshot inside an existing rw transaction (or its own).
 * Returns the inserted snapshot id so callers can wire Undo without extra queries.
 */
export async function captureSnapshotInTx(
  reason: string,
  schoolId?: string,
): Promise<number | undefined> {
  const backup = await buildBackup(schoolId);
  const json = JSON.stringify(backup);
  if (json.length > 4_000_000) {
    console.warn(
      `[Snapshot] skipped — too large (${(json.length / 1024 / 1024).toFixed(2)}MB) for reason: ${reason}`,
    );
    return undefined;
  }
  const effectiveSchool = schoolId || backup.school?.id || SCHOOL_ID;
  const insertedId = await db.snapshots.add({
    schoolId: effectiveSchool,
    createdAt: new Date().toISOString(),
    reason,
    json,
  });
  const all = (await db.snapshots.orderBy("createdAt").toArray()).filter(
    (s) => s.schoolId === effectiveSchool,
  );
  if (all.length > MAX_SNAPSHOTS) {
    const excess = all.slice(0, all.length - MAX_SNAPSHOTS);
    await db.snapshots.bulkDelete(excess.map((s) => s.id!));
  }
  return insertedId;
}

/** Capture a full-data snapshot before a destructive op; keep only the last N. */
export async function captureSnapshot(
  reason: string,
  schoolId?: string,
): Promise<number | undefined> {
  if (Dexie.currentTransaction?.mode === "readwrite") {
    return captureSnapshotInTx(reason, schoolId);
  }
  return db.transaction(
    "rw",
    [
      db.school,
      db.gradingScale,
      db.classes,
      db.students,
      db.mtrRecords,
      db.flnPhases,
      db.attendance,
      db.snapshots,
    ],
    () => captureSnapshotInTx(reason, schoolId),
  );
}

export async function restoreSnapshot(id: number): Promise<void> {
  const snap = await db.snapshots.get(id);
  if (!snap) throw new Error("snapshot not found");
  await captureSnapshot("স্ন্যাপশট পুনরুদ্ধারের পূর্বে", snap.schoolId); // undo-of-undo
  await applyBackup(snap.json);
}

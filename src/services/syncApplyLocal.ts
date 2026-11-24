import { db } from "../db/schema";
import { sanitizeLegacyFlnScores, type SyncEntity } from "../domain";
import type {
  AttendanceRecord,
  FLNPhaseRecord,
  MTRRecord,
  School,
  Student,
} from "../types";

/**
 * Fast semantic equality guard to skip redundant Dexie `put()` calls when an
 * incoming remote sync/pull record is identical to local IndexedDB state,
 * preventing unnecessary `useLiveQuery` re-renders across UI views.
 */
export function areSyncedRecordsEqual(
  existing: object | undefined,
  merged: object,
): boolean {
  if (!existing) return false;
  try {
    return JSON.stringify(existing) === JSON.stringify(merged);
  } catch {
    return false;
  }
}

export interface ApplyRemoteEntityParams {
  readonly schoolId: string;
  readonly entity: SyncEntity;
  readonly entityId: string;
  readonly remoteRecord: Record<string, unknown>;
  readonly nowIso: string;
  /**
   * When provided during bulk pulls/wave commits, attendance rows defer
   * per-student percentage recomputation into this set so callers can run
   * `recomputeStudentAttendanceBatchInTx` once per unique student.
   */
  readonly deferAttendanceRecalc?: Set<string> | undefined;
}

/**
 * Recomputes cached `student.attendance` percentages once per unique student
 * inside an active Dexie transaction (eliminates O(N*M) scans on bulk pulls).
 */
export async function recomputeStudentAttendanceBatchInTx(
  schoolId: string,
  studentIds: Iterable<string>,
): Promise<void> {
  const uniqueIds = Array.from(new Set(studentIds)).filter(Boolean);
  if (uniqueIds.length === 0) return;
  for (const studentId of uniqueIds) {
    const studentLogs = (
      await db.attendance.where("studentId").equals(studentId).toArray()
    ).filter((r) => r.schoolId === schoolId);
    const st = await db.students.get(studentId);
    if (!st) continue;
    if (studentLogs.length === 0) {
      if (st.attendance !== undefined) {
        const cleared: Student = { ...st };
        delete (cleared as unknown as Record<string, unknown>).attendance;
        await db.students.put(cleared);
      }
      continue;
    }
    let present = 0;
    for (const log of studentLogs) {
      if (log.status === "present") present += 1;
    }
    const pct = Math.round((present / studentLogs.length) * 1000) / 10;
    if (st.attendance !== pct) {
      await db.students.put({ ...st, attendance: pct });
    }
  }
}

/**
 * Applies a normalized remote entity record into local IndexedDB inside an
 * active Dexie transaction, resolving compound-key collisions and skipping
 * no-op writes when local state already matches.
 */
export async function applyRemoteEntityLocallyInTx(
  params: ApplyRemoteEntityParams,
): Promise<void> {
  const {
    schoolId,
    entity,
    entityId,
    remoteRecord,
    nowIso,
    deferAttendanceRecalc,
  } = params;
  const serverVersion =
    typeof remoteRecord.version === "number" ? remoteRecord.version : 1;

  if (entity === "student" || entity === "marks") {
    const existing = await db.students.get(entityId);
    const rawClassId =
      remoteRecord.classId !== undefined
        ? Number(remoteRecord.classId)
        : existing?.classId;
    const rawRoll =
      remoteRecord.roll !== undefined
        ? Number(remoteRecord.roll)
        : existing?.roll;
    const rawAtt =
      remoteRecord.attendance !== undefined && remoteRecord.attendance !== null
        ? Number(remoteRecord.attendance)
        : entity === "marks"
          ? existing?.attendance
          : undefined;
    const merged: Student = {
      ...(existing ?? {}),
      ...(remoteRecord as Partial<Student>),
      id: entityId,
      schoolId,
      ...(Number.isFinite(rawClassId) ? { classId: rawClassId } : {}),
      ...(Number.isFinite(rawRoll) ? { roll: rawRoll } : {}),
      version: serverVersion,
      updatedAt:
        typeof remoteRecord.updatedAt === "string"
          ? remoteRecord.updatedAt
          : nowIso,
    } as Student;
    if (rawAtt !== undefined && Number.isFinite(rawAtt)) {
      merged.attendance = Math.round(rawAtt * 100) / 100;
    } else {
      delete (merged as unknown as Record<string, unknown>).attendance;
    }
    if (typeof merged.classId === "number" && typeof merged.roll === "number") {
      const colliding = await db.students
        .where("[schoolId+classId+roll]")
        .equals([schoolId, merged.classId, merged.roll])
        .first();
      if (colliding && colliding.id !== entityId) {
        await db.students.delete(colliding.id);
      }
    }
    if (areSyncedRecordsEqual(existing, merged)) {
      return;
    }
    await db.students.put(merged);
  } else if (entity === "attendance") {
    const existing = await db.attendance.get(entityId);
    const rawDate =
      typeof remoteRecord.date === "string"
        ? remoteRecord.date.slice(0, 10)
        : existing?.date;
    const rawClassId =
      remoteRecord.classId !== undefined
        ? Number(remoteRecord.classId)
        : existing?.classId;
    const merged: AttendanceRecord = {
      ...(existing ?? {}),
      ...(remoteRecord as Partial<AttendanceRecord>),
      id: entityId,
      schoolId,
      ...(rawDate ? { date: rawDate } : {}),
      ...(Number.isFinite(rawClassId) ? { classId: rawClassId } : {}),
      version: serverVersion,
      updatedAt:
        typeof remoteRecord.updatedAt === "string"
          ? remoteRecord.updatedAt
          : nowIso,
    } as AttendanceRecord;
    if (merged.studentId && merged.date) {
      const colliding = await db.attendance
        .where("[schoolId+studentId+date]")
        .equals([schoolId, merged.studentId, merged.date])
        .first();
      if (colliding && colliding.id !== entityId) {
        await db.attendance.delete(colliding.id);
      }
    }
    if (
      existing &&
      existing.version === merged.version &&
      existing.status === merged.status &&
      existing.date === merged.date &&
      existing.classId === merged.classId
    ) {
      return;
    }
    await db.attendance.put(merged);
    if (merged.studentId) {
      if (deferAttendanceRecalc) {
        deferAttendanceRecalc.add(merged.studentId);
      } else {
        await recomputeStudentAttendanceBatchInTx(schoolId, [merged.studentId]);
      }
    }
  } else if (entity === "fln") {
    const existing = await db.flnPhases.get(entityId);
    const rawClassId =
      remoteRecord.classId !== undefined
        ? Number(remoteRecord.classId)
        : existing?.classId;
    const rawRoll =
      remoteRecord.roll !== undefined
        ? Number(remoteRecord.roll)
        : existing?.roll;
    const resolvedSubject =
      (remoteRecord.subject as FLNPhaseRecord["subject"] | undefined) ??
      existing?.subject;
    const rawScores =
      (remoteRecord.scores as Record<string, number | null> | undefined) ??
      existing?.scores ??
      {};
    const sanitizedScores =
      resolvedSubject === "bangla" ||
      resolvedSubject === "math" ||
      resolvedSubject === "english"
        ? sanitizeLegacyFlnScores(resolvedSubject, rawScores)
        : rawScores;
    const merged: FLNPhaseRecord = {
      ...(existing ?? {}),
      ...(remoteRecord as Partial<FLNPhaseRecord>),
      id: entityId,
      schoolId,
      ...(Number.isFinite(rawClassId) ? { classId: rawClassId } : {}),
      ...(Number.isFinite(rawRoll) ? { roll: rawRoll } : {}),
      scores: sanitizedScores,
      version: serverVersion,
      updatedAt:
        typeof remoteRecord.updatedAt === "string"
          ? remoteRecord.updatedAt
          : nowIso,
    } as FLNPhaseRecord;
    if (merged.studentId && merged.phase && merged.subject) {
      const colliding = await db.flnPhases
        .where("[schoolId+studentId+phase+subject]")
        .equals([schoolId, merged.studentId, merged.phase, merged.subject])
        .first();
      if (colliding && colliding.id !== entityId) {
        await db.flnPhases.delete(colliding.id);
      }
    }
    if (areSyncedRecordsEqual(existing, merged)) {
      return;
    }
    await db.flnPhases.put(merged);
  } else if (entity === "mtr") {
    const existing = await db.mtrRecords.get(entityId);
    const merged: MTRRecord = {
      ...(existing ?? {}),
      ...(remoteRecord as Partial<MTRRecord>),
      id: entityId,
      schoolId,
      version: serverVersion,
      updatedAt:
        typeof remoteRecord.updatedAt === "string"
          ? remoteRecord.updatedAt
          : nowIso,
    } as MTRRecord;
    if (merged.studentId && merged.phase) {
      const colliding = await db.mtrRecords
        .where("[schoolId+studentId+phase]")
        .equals([schoolId, merged.studentId, merged.phase])
        .first();
      if (colliding && colliding.id !== entityId) {
        await db.mtrRecords.delete(colliding.id);
      }
    }
    if (areSyncedRecordsEqual(existing, merged)) {
      return;
    }
    await db.mtrRecords.put(merged);
  } else if (entity === "school") {
    const existing = await db.school.get(schoolId);
    const rawAtRisk =
      remoteRecord.atRiskCutoff !== undefined &&
      remoteRecord.atRiskCutoff !== null
        ? Number(remoteRecord.atRiskCutoff)
        : existing?.atRiskCutoff;
    const rawOnTrack =
      remoteRecord.onTrackCutoff !== undefined &&
      remoteRecord.onTrackCutoff !== null
        ? Number(remoteRecord.onTrackCutoff)
        : existing?.onTrackCutoff;
    const merged: School = {
      village: "",
      postOffice: "",
      upazila: "",
      district: "",
      ...(existing ?? {}),
      ...(remoteRecord as Partial<School>),
      id: schoolId,
      version: serverVersion,
      updatedAt:
        typeof remoteRecord.updatedAt === "string"
          ? remoteRecord.updatedAt
          : nowIso,
    } as School;
    if (rawAtRisk !== undefined && Number.isFinite(rawAtRisk)) {
      merged.atRiskCutoff = rawAtRisk;
    } else {
      delete (merged as unknown as Record<string, unknown>).atRiskCutoff;
    }
    if (rawOnTrack !== undefined && Number.isFinite(rawOnTrack)) {
      merged.onTrackCutoff = rawOnTrack;
    } else {
      delete (merged as unknown as Record<string, unknown>).onTrackCutoff;
    }
    if (areSyncedRecordsEqual(existing, merged)) {
      return;
    }
    await db.school.put(merged);
  }
}

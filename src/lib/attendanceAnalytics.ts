import type { AttendanceRecord, ClassConfig, Student } from "../types";
import { computeStudentAttendanceRate, getTodayIsoDate } from "./attendance";

export interface ClassAttendanceTrend {
  classId: number;
  className: string;
  totalStudents: number;
  recordedCount: number;
  avgPct: number | null;
  regularCount: number; // >= 90%
  moderateCount: number; // 75% - 89%
  atRiskCount: number; // < 75%
  deltaFromSchoolAvg: number | null;
  rank: number | null;
  isBest: boolean;
  todayPresentCount?: number;
  todayRecordedCount?: number;
}

export interface StudentAttendanceItem {
  id: string;
  name: string;
  classId: number;
  className: string;
  roll: number;
  attendance: number;
}

export interface AttendanceTrendSummary {
  totalStudents: number;
  recordedCount: number;
  overallAvgPct: number | null;
  bands: {
    regular: number;
    moderate: number;
    atRisk: number;
  };
  todaySummary: {
    date: string;
    present: number;
    absent: number;
    leave: number;
    recorded: number;
  };
  classTrends: ClassAttendanceTrend[];
  bestTrendingClass: ClassAttendanceTrend | null;
  topStudents: StudentAttendanceItem[];
  needsAttentionStudents: StudentAttendanceItem[];
}

const DEFAULT_CLASS_NAMES: Record<number, string> = {
  1: "প্রথম",
  2: "দ্বিতীয়",
  3: "তৃতীয়",
  4: "চতুর্থ",
  5: "পঞ্চম",
};

/**
 * Computes live attendance analytics and best-trending rankings across classes and students.
 */
export function computeAttendanceTrends(
  students: Student[] | undefined,
  classes: ClassConfig[] | undefined,
  attendanceRecords?: AttendanceRecord[],
): AttendanceTrendSummary {
  const list = students ?? [];
  const today = getTodayIsoDate();
  const classNameMap = new Map<number, string>();
  for (const c of classes ?? []) {
    classNameMap.set(c.id, c.name);
  }

  let overallSum = 0;
  let recordedCount = 0;
  let regular = 0;
  let moderate = 0;
  let atRisk = 0;
  let todayPresent = 0;
  let todayAbsent = 0;
  let todayLeave = 0;
  let todayRecorded = 0;

  const byClass = new Map<number, Student[]>();
  const studentPctMap = new Map<string, number>();
  const studentItems: StudentAttendanceItem[] = [];

  const recordsByStudent = new Map<string, AttendanceRecord[]>();
  for (const rec of attendanceRecords ?? []) {
    const arr = recordsByStudent.get(rec.studentId);
    if (arr) arr.push(rec);
    else recordsByStudent.set(rec.studentId, [rec]);
  }

  const todayByStudent = new Map<string, AttendanceRecord>();
  for (const rec of attendanceRecords ?? []) {
    if (rec.date === today) {
      todayByStudent.set(rec.studentId, rec);
    }
  }

  for (const s of list) {
    const arr = byClass.get(s.classId);
    if (arr) arr.push(s);
    else byClass.set(s.classId, [s]);

    const todayRec = todayByStudent.get(s.id);
    if (todayRec) {
      todayRecorded++;
      if (todayRec.status === "present") todayPresent++;
      else if (todayRec.status === "absent") todayAbsent++;
      else if (todayRec.status === "leave") todayLeave++;
    }

    const rate = computeStudentAttendanceRate(s, recordsByStudent.get(s.id));
    if (rate.pct != null) {
      studentPctMap.set(s.id, rate.pct);
      overallSum += rate.pct;
      recordedCount++;
      if (rate.pct >= 90) regular++;
      else if (rate.pct >= 75) moderate++;
      else atRisk++;

      studentItems.push({
        id: s.id,
        name: s.name,
        classId: s.classId,
        className:
          classNameMap.get(s.classId) ??
          DEFAULT_CLASS_NAMES[s.classId] ??
          `ক্লাস ${s.classId}`,
        roll: s.roll,
        attendance: rate.pct,
      });
    }
  }

  const overallAvgPct =
    recordedCount > 0 ? Number((overallSum / recordedCount).toFixed(1)) : null;

  const classIds = Array.from(
    new Set([
      ...(classes ?? []).map((c) => c.id),
      ...Array.from(byClass.keys()),
    ]),
  ).sort((a, b) => a - b);

  const rawTrends: ClassAttendanceTrend[] = classIds
    .map((cid): ClassAttendanceTrend | null => {
      const clsStudents = byClass.get(cid) ?? [];
      if (clsStudents.length === 0) return null;
      let sum = 0;
      let rec = 0;
      let reg = 0;
      let mod = 0;
      let risk = 0;
      let clsTodayPresent = 0;
      let clsTodayRecorded = 0;

      for (const s of clsStudents) {
        const tRec = todayByStudent.get(s.id);
        if (tRec) {
          clsTodayRecorded++;
          if (tRec.status === "present") clsTodayPresent++;
        }
        const pct = studentPctMap.get(s.id);
        if (pct != null) {
          sum += pct;
          rec++;
          if (pct >= 90) reg++;
          else if (pct >= 75) mod++;
          else risk++;
        }
      }

      const avgPct = rec > 0 ? Number((sum / rec).toFixed(1)) : null;
      const deltaFromSchoolAvg =
        avgPct != null && overallAvgPct != null
          ? Number((avgPct - overallAvgPct).toFixed(1))
          : null;

      return {
        classId: cid,
        className:
          classNameMap.get(cid) ?? DEFAULT_CLASS_NAMES[cid] ?? `ক্লাস ${cid}`,
        totalStudents: clsStudents.length,
        recordedCount: rec,
        avgPct,
        regularCount: reg,
        moderateCount: mod,
        atRiskCount: risk,
        deltaFromSchoolAvg,
        rank: null,
        isBest: false,
        todayPresentCount: clsTodayPresent,
        todayRecordedCount: clsTodayRecorded,
      };
    })
    .filter((x): x is ClassAttendanceTrend => x !== null);

  // Rank classes with recorded attendance descending
  const ranked = [...rawTrends]
    .filter((c) => c.avgPct != null)
    .sort((a, b) => {
      const diff = (b.avgPct ?? 0) - (a.avgPct ?? 0);
      if (diff !== 0) return diff;
      return b.regularCount - a.regularCount || a.classId - b.classId;
    });

  ranked.forEach((item, idx) => {
    item.rank = idx + 1;
    item.isBest = idx === 0;
  });

  const bestTrendingClass = ranked.length > 0 ? ranked[0] : null;

  const topStudents = [...studentItems]
    .sort(
      (a, b) =>
        b.attendance - a.attendance || a.classId - b.classId || a.roll - b.roll,
    )
    .slice(0, 5);

  const needsAttentionStudents = [...studentItems]
    .filter((s) => s.attendance < 75)
    .sort(
      (a, b) =>
        a.attendance - b.attendance || a.classId - b.classId || a.roll - b.roll,
    )
    .slice(0, 5);

  return {
    totalStudents: list.length,
    recordedCount,
    overallAvgPct,
    bands: { regular, moderate, atRisk },
    todaySummary: {
      date: today,
      present: todayPresent,
      absent: todayAbsent,
      leave: todayLeave,
      recorded: todayRecorded,
    },
    classTrends: rawTrends,
    bestTrendingClass,
    topStudents,
    needsAttentionStudents,
  };
}

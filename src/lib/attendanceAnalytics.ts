import type { ClassConfig, Student } from "../types";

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
): AttendanceTrendSummary {
  const list = students ?? [];
  const classNameMap = new Map<number, string>();
  for (const c of classes ?? []) {
    classNameMap.set(c.id, c.name);
  }

  let overallSum = 0;
  let recordedCount = 0;
  let regular = 0;
  let moderate = 0;
  let atRisk = 0;

  const byClass = new Map<number, Student[]>();
  const studentItems: StudentAttendanceItem[] = [];

  for (const s of list) {
    const arr = byClass.get(s.classId);
    if (arr) arr.push(s);
    else byClass.set(s.classId, [s]);

    if (
      s.attendance != null &&
      Number.isFinite(s.attendance) &&
      s.attendance >= 0 &&
      s.attendance <= 100
    ) {
      overallSum += s.attendance;
      recordedCount++;
      if (s.attendance >= 90) regular++;
      else if (s.attendance >= 75) moderate++;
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
        attendance: s.attendance,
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

      for (const s of clsStudents) {
        if (
          s.attendance != null &&
          Number.isFinite(s.attendance) &&
          s.attendance >= 0 &&
          s.attendance <= 100
        ) {
          sum += s.attendance;
          rec++;
          if (s.attendance >= 90) reg++;
          else if (s.attendance >= 75) mod++;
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
    classTrends: rawTrends,
    bestTrendingClass,
    topStudents,
    needsAttentionStudents,
  };
}

import { describe, it, expect } from "vitest";
import { computeAttendanceTrends } from "./attendanceAnalytics";
import { getTodayIsoDate } from "./attendance";
import type { AttendanceRecord, ClassConfig, Student } from "../types";

const CLASSES: ClassConfig[] = [
  { id: 1, name: "প্রথম", subjects: [] },
  { id: 2, name: "দ্বিতীয়", subjects: [] },
  { id: 3, name: "তৃতীয়", subjects: [] },
];

describe("attendanceAnalytics", () => {
  it("computes overall average, bands, best trending class, and leaderboards", () => {
    const students: Student[] = [
      {
        id: "1_1",
        classId: 1,
        roll: 1,
        name: "আয়েশা",
        marks: {},
        attendance: 96,
      },
      {
        id: "1_2",
        classId: 1,
        roll: 2,
        name: "রাকিব",
        marks: {},
        attendance: 88,
      },
      {
        id: "2_1",
        classId: 2,
        roll: 1,
        name: "সাদিয়া",
        marks: {},
        attendance: 98,
      },
      {
        id: "2_2",
        classId: 2,
        roll: 2,
        name: "তানভীর",
        marks: {},
        attendance: 94,
      },
      {
        id: "3_1",
        classId: 3,
        roll: 1,
        name: "নাবিল",
        marks: {},
        attendance: 70,
      },
    ];

    const summary = computeAttendanceTrends(students, CLASSES);

    expect(summary.totalStudents).toBe(5);
    expect(summary.recordedCount).toBe(5);
    expect(summary.overallAvgPct).toBe(89.2);
    expect(summary.bands).toEqual({ regular: 3, moderate: 1, atRisk: 1 });

    // Class 2 has avg 96.0% -> Best Trending!
    expect(summary.bestTrendingClass?.classId).toBe(2);
    expect(summary.bestTrendingClass?.avgPct).toBe(96);
    expect(summary.bestTrendingClass?.isBest).toBe(true);
    expect(summary.bestTrendingClass?.deltaFromSchoolAvg).toBe(6.8);

    expect(summary.topStudents[0]?.name).toBe("সাদিয়া");
    expect(summary.topStudents[0]?.attendance).toBe(98);

    expect(summary.needsAttentionStudents).toHaveLength(1);
    expect(summary.needsAttentionStudents[0]?.name).toBe("নাবিল");
  });

  it("handles empty or unrecorded attendance gracefully", () => {
    const students: Student[] = [
      { id: "1_1", classId: 1, roll: 1, name: "মেঘনা", marks: {} },
    ];
    const summary = computeAttendanceTrends(students, CLASSES);
    expect(summary.overallAvgPct).toBeNull();
    expect(summary.recordedCount).toBe(0);
    expect(summary.bestTrendingClass).toBeNull();
    expect(summary.topStudents).toHaveLength(0);
    expect(summary.needsAttentionStudents).toHaveLength(0);
  });

  it("ignores out-of-range attendance values", () => {
    const students: Student[] = [
      {
        id: "1_1",
        classId: 1,
        roll: 1,
        name: "S1",
        marks: {},
        attendance: 120,
      },
      { id: "1_2", classId: 1, roll: 2, name: "S2", marks: {}, attendance: -5 },
      { id: "1_3", classId: 1, roll: 3, name: "S3", marks: {}, attendance: 85 },
    ];
    const summary = computeAttendanceTrends(students, CLASSES);
    expect(summary.recordedCount).toBe(1);
    expect(summary.overallAvgPct).toBe(85);
  });

  it("derives live todaySummary and rates from daily AttendanceRecord logs", () => {
    const today = getTodayIsoDate();
    const students: Student[] = [
      { id: "1_1", classId: 1, roll: 1, name: "S1", marks: {}, attendance: 50 },
      { id: "1_2", classId: 1, roll: 2, name: "S2", marks: {}, attendance: 50 },
    ];
    const logs: AttendanceRecord[] = [
      {
        id: `1_1_${today}`,
        schoolId: "school",
        studentId: "1_1",
        classId: 1,
        date: today,
        status: "present",
        updatedAt: today,
      },
      {
        id: `1_2_${today}`,
        schoolId: "school",
        studentId: "1_2",
        classId: 1,
        date: today,
        status: "leave",
        updatedAt: today,
      },
    ];

    const summary = computeAttendanceTrends(students, CLASSES, logs);
    expect(summary.overallAvgPct).toBe(50);
    expect(summary.todaySummary).toEqual({
      date: today,
      present: 1,
      absent: 0,
      leave: 1,
      recorded: 2,
    });
    expect(summary.classTrends[0]?.todayPresentCount).toBe(1);
    expect(summary.classTrends[0]?.todayRecordedCount).toBe(2);
  });
});

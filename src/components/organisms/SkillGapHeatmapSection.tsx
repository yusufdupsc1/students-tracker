import { useMemo, useState } from "react";
import { useAttendanceRecords } from "../../hooks/useAttendanceData";
import {
  computeClassDailyAttendanceSummary,
  getTodayIsoDate,
} from "../../lib/attendance";
import {
  computeSkillGapMatrix,
  type SkillGapMatrixResult,
} from "../../lib/flnAnalytics";
import type { FLNPhase, FLNSubject } from "../../lib/flnSkills";
import type {
  AttendanceRecord,
  ClassConfig,
  FLNPhaseRecord,
  Student,
} from "../../types";
import { SkillGapFilterBar } from "./SkillGapFilterBar";
import { SkillGapRemedialList } from "./SkillGapRemedialList";
import { SkillGapTable } from "./SkillGapTable";

export interface SkillGapHeatmapSectionProps {
  students: Student[];
  flnRecords: FLNPhaseRecord[];
  classes: ClassConfig[];
  attendanceRecords?: AttendanceRecord[] | undefined;
  subject: FLNSubject;
  onSubjectChange?: ((s: FLNSubject) => void) | undefined;
  phase: FLNPhase;
  onPhaseChange?: ((p: FLNPhase) => void) | undefined;
  selectedSkillKeys?: string[] | undefined;
  showFullPageLink?: boolean | undefined;
}

/**
 * Live FLN skill-gap heatmap organism delegating attendance lookup to useAttendanceRecords.
 */
export function SkillGapHeatmapSection({
  students,
  flnRecords,
  classes,
  attendanceRecords: attendanceProp,
  subject,
  onSubjectChange,
  phase,
  onPhaseChange,
  selectedSkillKeys,
  showFullPageLink = true,
}: SkillGapHeatmapSectionProps) {
  const [cutoff, setCutoff] = useState(40);
  const liveAttendance = useAttendanceRecords(attendanceProp);
  const attendanceRecords = attendanceProp ?? liveAttendance;
  const todayDate = getTodayIsoDate();

  const classAttendanceById = useMemo(() => {
    const map = new Map<
      number,
      ReturnType<typeof computeClassDailyAttendanceSummary>
    >();
    for (const row of classes) {
      map.set(
        row.id,
        computeClassDailyAttendanceSummary(
          students.filter((s) => s.classId === row.id),
          attendanceRecords,
          todayDate,
        ),
      );
    }
    return map;
  }, [classes, students, attendanceRecords, todayDate]);

  const schoolAttendanceSummary = useMemo(
    () =>
      computeClassDailyAttendanceSummary(
        students,
        attendanceRecords,
        todayDate,
      ),
    [students, attendanceRecords, todayDate],
  );

  const matrix: SkillGapMatrixResult = useMemo(
    () =>
      computeSkillGapMatrix(
        students,
        flnRecords,
        subject,
        phase,
        cutoff,
        classes,
        selectedSkillKeys,
      ),
    [students, flnRecords, subject, phase, cutoff, classes, selectedSkillKeys],
  );

  return (
    <section
      aria-label="FLN স্কিল-গ্যাপ হিটম্যাপ"
      className="rounded-2xl xl:rounded-3xl border border-border bg-surface p-4 sm:p-5 xl:p-6 shadow-sm space-y-4 overflow-hidden"
    >
      <SkillGapFilterBar
        subject={subject}
        onSubjectChange={onSubjectChange}
        phase={phase}
        onPhaseChange={onPhaseChange}
        cutoff={cutoff}
        onCutoffChange={setCutoff}
        showFullPageLink={showFullPageLink}
        overallAttendancePct={schoolAttendanceSummary.cumulativePct}
        recordedToday={schoolAttendanceSummary.recorded}
        presentToday={schoolAttendanceSummary.present}
        totalToday={schoolAttendanceSummary.total}
        totalEvaluatedEntries={matrix.totalEvaluatedEntries}
      />

      <SkillGapTable
        matrix={matrix}
        classAttendanceById={classAttendanceById}
        overallAttendancePct={schoolAttendanceSummary.cumulativePct}
      />

      <SkillGapRemedialList matrix={matrix} />
    </section>
  );
}

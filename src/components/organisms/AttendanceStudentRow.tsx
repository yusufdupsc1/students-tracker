import { computeStudentAttendanceRate } from "../../lib/attendance";
import { toBn } from "../../lib/numerals";
import type { AttendanceRecord, AttendanceStatus, Student } from "../../types";
import { AttendanceStatusGroup } from "../molecules/AttendanceStatusGroup";

export interface AttendanceStudentRowProps {
  readonly student: Student;
  readonly studentRecords: AttendanceRecord[] | undefined;
  readonly status: AttendanceStatus | undefined;
  readonly onSelect: (next: AttendanceStatus) => void;
}

/**
 * Single student attendance row showing cumulative attendance rate and 3-way status control.
 */
export function AttendanceStudentRow({
  student,
  studentRecords,
  status,
  onSelect,
}: AttendanceStudentRowProps) {
  const rate = computeStudentAttendanceRate(student, studentRecords);

  return (
    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 px-3.5 py-3 bg-surface hover:bg-surface-raised transition-colors">
      <div className="min-w-0 flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-text-tertiary">
          রোল {toBn(student.roll)}
        </span>
        <span className="text-sm font-semibold text-text-primary">
          {student.name}
        </span>
        {rate.pct != null && (
          <span className="text-micro font-bold px-2 py-0.5 rounded-full bg-bg-secondary text-text-secondary tabular-nums">
            {toBn(rate.pct)}%
            {rate.totalDays > 0
              ? ` (${toBn(rate.presentDays)}/${toBn(rate.totalDays)} দিন)`
              : ""}
          </span>
        )}
      </div>
      <AttendanceStatusGroup
        status={status}
        studentName={student.name}
        onSelect={onSelect}
      />
    </div>
  );
}

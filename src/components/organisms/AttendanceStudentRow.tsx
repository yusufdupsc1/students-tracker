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

const ROW_STATUS_CLASSES: Record<AttendanceStatus, string> = {
  present:
    "border-l-emerald-600 dark:border-l-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20",
  absent:
    "border-l-rose-600 dark:border-l-rose-500 bg-rose-50/40 dark:bg-rose-950/20",
  leave:
    "border-l-amber-500 dark:border-l-amber-500 bg-amber-50/40 dark:bg-amber-950/20",
};

function getRateBadgeClass(pct: number): string {
  if (pct >= 85) {
    return "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/60";
  }
  if (pct >= 70) {
    return "bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/60";
  }
  return "bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border-rose-200/80 dark:border-rose-800/60";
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
  const statusAccent = status
    ? ROW_STATUS_CLASSES[status]
    : "border-l-transparent bg-white dark:bg-slate-900/90 hover:bg-slate-50/90 dark:hover:bg-slate-800/50";

  return (
    <div
      className={`flex flex-col md:flex-row md:items-center md:justify-between gap-3 px-3.5 py-3.5 sm:px-4 border-l-4 transition-colors duration-150 ${statusAccent}`}
    >
      <div className="min-w-0 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/80 text-xs font-bold text-slate-700 dark:text-slate-300 tabular-nums shrink-0">
          রোল {toBn(student.roll)}
        </span>
        <span className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 leading-relaxed break-words">
          {student.name}
        </span>
        <span
          className={`inline-flex items-center text-micro font-bold px-2.5 py-0.5 rounded-full border tabular-nums shrink-0 transition-colors duration-150 ${
            rate.pct != null
              ? getRateBadgeClass(rate.pct)
              : "bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-slate-200/80 dark:border-slate-700/70"
          }`}
        >
          {rate.pct != null
            ? `${toBn(rate.pct)}%${
                rate.totalDays > 0
                  ? ` (${toBn(rate.presentDays)}/${toBn(rate.totalDays)} দিন)`
                  : ""
              }`
            : "নতুন"}
        </span>
      </div>

      <div className="w-full md:w-auto md:shrink-0">
        <AttendanceStatusGroup
          status={status}
          studentName={student.name}
          onSelect={onSelect}
        />
      </div>
    </div>
  );
}

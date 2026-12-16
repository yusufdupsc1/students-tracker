import type { FormEvent } from "react";
import type { AttendanceTrendSummary } from "../../lib/attendanceAnalytics";
import { toBn } from "../../lib/numerals";
import type { AttendanceRecord, ClassConfig, Student } from "../../types";
import { TrophyIcon } from "../atoms";
import { AttendanceQuickUpdateForm } from "./AttendanceQuickUpdateForm";

export interface AttendanceTrendKpiRowProps {
  readonly summary: AttendanceTrendSummary;
  readonly classes: ClassConfig[];
  readonly classStudents: Student[];
  readonly attendanceRecords: AttendanceRecord[] | undefined;
  readonly allowQuickUpdate: boolean;
  readonly editClassId: number;
  readonly activeEditStudent: Student | undefined;
  readonly editPct: string;
  readonly saveNotice: string;
  readonly onClassChange: (classId: number) => void;
  readonly onStudentChange: (studentId: string) => void;
  readonly onPctChange: (pct: string) => void;
  readonly onSubmit: (e: FormEvent) => void;
}

/**
 * Top 3 KPI cards row (best trending class, distribution bands, and quick updater form).
 */
export function AttendanceTrendKpiRow({
  summary,
  classes,
  classStudents,
  attendanceRecords,
  allowQuickUpdate,
  editClassId,
  activeEditStudent,
  editPct,
  saveNotice,
  onClassChange,
  onStudentChange,
  onPctChange,
  onSubmit,
}: AttendanceTrendKpiRowProps) {
  const totalWithBands =
    summary.bands.regular + summary.bands.moderate + summary.bands.atRisk;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="rounded-2xl bg-gradient-to-br from-bd-green-900 via-bd-green-800 to-emerald-900 text-white p-5 shadow-md relative overflow-hidden">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-emerald-200 uppercase tracking-wider">
              সেরা ট্রেন্ডিং শ্রেণি (#১)
            </div>
            <div className="text-2xl font-heading font-extrabold mt-1">
              {summary.bestTrendingClass
                ? `${summary.bestTrendingClass.className} শ্রেণি`
                : "তথ্য নেই"}
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center text-gold shrink-0">
            <TrophyIcon size={20} />
          </div>
        </div>

        {summary.bestTrendingClass ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-3xl font-heading font-extrabold tabular-nums">
              {toBn(summary.bestTrendingClass.avgPct ?? 0)}%
            </span>
            {summary.bestTrendingClass.deltaFromSchoolAvg != null && (
              <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-xs font-bold text-emerald-100 tabular-nums">
                {summary.bestTrendingClass.deltaFromSchoolAvg >= 0 ? "+" : ""}
                {toBn(summary.bestTrendingClass.deltaFromSchoolAvg)}% গড়ের তুলনায়
              </span>
            )}
            <div className="w-full text-xs text-emerald-100/90 mt-1 tabular-nums">
              নিয়মিত (৯০%+): {toBn(summary.bestTrendingClass.regularCount)} জন •
              মোট {toBn(summary.bestTrendingClass.totalStudents)} জন
            </div>
          </div>
        ) : (
          <p className="mt-3 text-xs text-emerald-100/80 leading-relaxed">
            উপস্থিতি তথ্য যুক্ত হলে সেরা ট্রেন্ডিং শ্রেণি স্বয়ংক্রিয়ভাবে দেখা যাবে।
          </p>
        )}
      </div>

      <div className="rounded-2xl border border-border bg-surface-raised p-5 flex flex-col justify-between">
        <div>
          <div className="text-xs font-bold text-text-secondary uppercase tracking-wider">
            উপস্থিতির মানদণ্ড বিভাজন
          </div>
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-success-subtle border border-success/30 p-2.5 min-w-0">
              <div className="text-lg font-heading font-bold text-success tabular-nums">
                {toBn(summary.bands.regular)}
              </div>
              <div className="text-micro font-semibold text-success">
                নিয়মিত (৯০%+)
              </div>
            </div>
            <div className="rounded-xl bg-warning-subtle border border-warning/30 p-2.5">
              <div className="text-lg font-heading font-bold text-warning tabular-nums">
                {toBn(summary.bands.moderate)}
              </div>
              <div className="text-micro font-semibold text-warning">
                মাঝারি (৭৫-৮৯%)
              </div>
            </div>
            <div className="rounded-xl bg-danger-subtle border border-danger/30 p-2.5">
              <div className="text-lg font-heading font-bold text-danger tabular-nums">
                {toBn(summary.bands.atRisk)}
              </div>
              <div className="text-micro font-semibold text-danger">
                ঝুঁকিপূর্ণ (&lt;৭৫%)
              </div>
            </div>
          </div>
        </div>
        <div className="mt-3 h-2.5 w-full rounded-full bg-bg-tertiary overflow-hidden flex">
          {totalWithBands > 0 && (
            <>
              <div
                className="bg-emerald-600 h-full transition-all"
                style={{
                  width: `${(summary.bands.regular / totalWithBands) * 100}%`,
                }}
              />
              <div
                className="bg-amber-500 h-full transition-all"
                style={{
                  width: `${(summary.bands.moderate / totalWithBands) * 100}%`,
                }}
              />
              <div
                className="bg-rose-500 h-full transition-all"
                style={{
                  width: `${(summary.bands.atRisk / totalWithBands) * 100}%`,
                }}
              />
            </>
          )}
        </div>
      </div>

      {allowQuickUpdate && (
        <AttendanceQuickUpdateForm
          classes={classes}
          classStudents={classStudents}
          attendanceRecords={attendanceRecords}
          editClassId={editClassId}
          activeEditStudent={activeEditStudent}
          editPct={editPct}
          saveNotice={saveNotice}
          onClassChange={onClassChange}
          onStudentChange={onStudentChange}
          onPctChange={onPctChange}
          onSubmit={onSubmit}
        />
      )}
    </div>
  );
}

import type { FormEvent } from "react";
import { computeStudentAttendanceRate } from "../../lib/attendance";
import { toBn } from "../../lib/numerals";
import type { AttendanceRecord, ClassConfig, Student } from "../../types";
import { Button } from "../atoms";

export interface AttendanceQuickUpdateFormProps {
  readonly classes: ClassConfig[];
  readonly classStudents: Student[];
  readonly attendanceRecords: AttendanceRecord[] | undefined;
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
 * Inline quick attendance-rate update form card inside AttendanceTrendKpiRow.
 */
export function AttendanceQuickUpdateForm({
  classes,
  classStudents,
  attendanceRecords,
  editClassId,
  activeEditStudent,
  editPct,
  saveNotice,
  onClassChange,
  onStudentChange,
  onPctChange,
  onSubmit,
}: AttendanceQuickUpdateFormProps) {
  return (
    <form
      onSubmit={onSubmit}
      className="rounded-2xl border border-border bg-surface-raised p-5 flex flex-col justify-between space-y-2.5"
    >
      <div className="text-xs font-bold text-text-secondary uppercase tracking-wider">
        দ্রুত উপস্থিতি আপডেট
      </div>
      <div className="grid grid-cols-2 gap-2">
        <select
          aria-label="উপস্থিতি আপডেট শ্রেণি"
          value={editClassId}
          onChange={(e) => onClassChange(Number(e.target.value))}
          className="rounded-xl border border-border bg-surface px-2.5 py-1.5 min-h-[44px] text-xs font-medium text-text-primary"
        >
          {classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          type="number"
          min={0}
          max={100}
          step={0.1}
          value={editPct}
          onChange={(e) => onPctChange(e.target.value)}
          placeholder="উপস্থিতি %"
          aria-label="উপস্থিতির হার শতাংশ"
          className="rounded-xl border border-border bg-surface px-2.5 py-1.5 min-h-[44px] text-xs font-medium text-text-primary tabular-nums"
        />
      </div>
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <select
          aria-label="উপস্থিতি আপডেট শিক্ষার্থী"
          value={activeEditStudent?.id ?? ""}
          onChange={(e) => onStudentChange(e.target.value)}
          className="flex-1 min-w-0 rounded-xl border border-border bg-surface px-2.5 py-1.5 min-h-[44px] text-xs font-medium text-text-primary"
        >
          {classStudents.map((s) => {
            const sRecords = (attendanceRecords ?? []).filter(
              (r) => r.studentId === s.id,
            );
            const attRate = computeStudentAttendanceRate(s, sRecords);
            return (
              <option key={s.id} value={s.id}>
                রোল {toBn(s.roll)} — {s.name} (
                {attRate.pct != null ? `${toBn(attRate.pct)}%` : "—"})
              </option>
            );
          })}
        </select>
        <Button type="submit" size="sm" disabled={!activeEditStudent}>
          আপডেট
        </Button>
      </div>
      {saveNotice && (
        <p
          role="status"
          className="text-micro font-semibold text-success leading-relaxed"
        >
          {saveNotice}
        </p>
      )}
    </form>
  );
}

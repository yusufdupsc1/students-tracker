import { useMemo } from "react";
import { Link } from "react-router-dom";
import { getTodayIsoDate } from "../../lib/attendance";
import { toBn } from "../../lib/numerals";
import type {
  AttendanceRecord,
  ClassConfig,
  FLNPhaseRecord,
  MTRRecord,
  Student,
} from "../../types";

export interface AdminDataReadinessRadarProps {
  readonly classes: readonly ClassConfig[];
  readonly students: readonly Student[];
  readonly attendance: readonly AttendanceRecord[];
  readonly flnPhases: readonly FLNPhaseRecord[];
  readonly mtrRecords: readonly MTRRecord[];
}

/**
 * High-ROI School Data Intelligence & Readiness Radar for Admin Cockpit.
 * Surfaces real-time attendance, marks, guardian phone, and FLN/MTR coverage per class.
 */
export function AdminDataReadinessRadar({
  classes,
  students,
  attendance,
  flnPhases,
  mtrRecords,
}: AdminDataReadinessRadarProps) {
  const todayIso = getTodayIsoDate();

  const metrics = useMemo(() => {
    const totalStudents = students.length;
    const todayAttStudentIds = new Set(
      attendance.filter((a) => a.date === todayIso).map((a) => a.studentId),
    );
    const studentsWithMarks = students.filter(
      (s) => Object.keys(s.marks ?? {}).length > 0,
    ).length;
    const studentsWithPhone = students.filter((s) => {
      const phone = s.phone ?? s.guardianPhone ?? "";
      return phone.replace(/\D/g, "").length >= 10;
    }).length;

    const pct = (n: number, d: number) =>
      d > 0 ? Math.min(100, Math.round((n / d) * 100)) : 0;

    const perClass = classes
      .map((c) => {
        const clsStudents = students.filter((s) => s.classId === c.id);
        const total = clsStudents.length;
        const attDone = clsStudents.filter((s) =>
          todayAttStudentIds.has(s.id),
        ).length;
        const marksDone = clsStudents.filter(
          (s) => Object.keys(s.marks ?? {}).length > 0,
        ).length;
        const phoneDone = clsStudents.filter((s) => {
          const phone = s.phone ?? s.guardianPhone ?? "";
          return phone.replace(/\D/g, "").length >= 10;
        }).length;
        return {
          id: c.id,
          name: c.name,
          total,
          attPct: pct(attDone, total),
          marksPct: pct(marksDone, total),
          phonePct: pct(phoneDone, total),
        };
      })
      .filter((row) => row.total > 0);

    return {
      totalStudents,
      todayAttPct: pct(todayAttStudentIds.size, totalStudents),
      marksPct: pct(studentsWithMarks, totalStudents),
      phonePct: pct(studentsWithPhone, totalStudents),
      flnCount: flnPhases.length,
      mtrCount: mtrRecords.length,
      perClass,
    };
  }, [classes, students, attendance, flnPhases, mtrRecords, todayIso]);

  return (
    <section
      aria-label="স্কুল ডেটা প্রস্তুতি রাডার"
      className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base sm:text-lg font-heading font-extrabold text-slate-900 dark:text-slate-100">
            স্কুল ডেটা ইন্টেলিজেন্স ও প্রস্তুতি রাডার
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            আজকের হাজিরা, নম্বর এন্ট্রি, অভিভাবক যোগাযোগ এবং FLN/MTR কভারেজ এক নজরে
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Link
            to="/app/attendance"
            className="min-h-[36px] inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-slate-700 px-2.5 py-1 text-xs font-bold text-slate-800 dark:text-slate-200 transition-colors"
          >
            হাজিরা →
          </Link>
          <Link
            to="/app/entry"
            className="min-h-[36px] inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-slate-700 px-2.5 py-1 text-xs font-bold text-slate-800 dark:text-slate-200 transition-colors"
          >
            নম্বর এন্ট্রি →
          </Link>
          <Link
            to="/app/fln"
            className="min-h-[36px] inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-slate-700 px-2.5 py-1 text-xs font-bold text-slate-800 dark:text-slate-200 transition-colors"
          >
            FLN →
          </Link>
        </div>
      </div>

      {/* Top 4 School-wide Readiness Meters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>আজকের হাজিরা</span>
            <span className="font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {toBn(metrics.todayAttPct)}%
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all"
              style={{ width: `${metrics.todayAttPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>নম্বর এন্ট্রি</span>
            <span className="font-extrabold text-sky-700 dark:text-sky-400 tabular-nums">
              {toBn(metrics.marksPct)}%
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-sky-600 dark:bg-sky-500 transition-all"
              style={{ width: `${metrics.marksPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>অভিভাবক ফোন</span>
            <span className="font-extrabold text-indigo-700 dark:text-indigo-400 tabular-nums">
              {toBn(metrics.phonePct)}%
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-indigo-600 dark:bg-indigo-500 transition-all"
              style={{ width: `${metrics.phonePct}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3 flex flex-col justify-between">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            FLN ও MTR রেকর্ড
          </span>
          <p className="text-sm font-extrabold text-slate-900 dark:text-slate-100 tabular-nums mt-1">
            FLN {toBn(metrics.flnCount)} • MTR {toBn(metrics.mtrCount)}
          </p>
        </div>
      </div>

      {/* Per-Class Readiness Strip */}
      {metrics.perClass.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {metrics.perClass.map((row) => (
            <div
              key={row.id}
              className="rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3 bg-white dark:bg-slate-900/60 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                  {row.name}
                </span>
                <span className="text-micro font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                  {toBn(row.total)} জন
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center tabular-nums">
                <div className="flex flex-col items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 py-1.5 px-1">
                  <span className="text-micro font-semibold leading-tight">
                    হাজিরা
                  </span>
                  <span className="text-xs font-extrabold leading-tight mt-0.5">
                    {toBn(row.attPct)}%
                  </span>
                </div>
                <div className="flex flex-col items-center justify-center rounded-lg bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 py-1.5 px-1">
                  <span className="text-micro font-semibold leading-tight">
                    নম্বর
                  </span>
                  <span className="text-xs font-extrabold leading-tight mt-0.5">
                    {toBn(row.marksPct)}%
                  </span>
                </div>
                <div className="flex flex-col items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-300 py-1.5 px-1">
                  <span className="text-micro font-semibold leading-tight">
                    ফোন
                  </span>
                  <span className="text-xs font-extrabold leading-tight mt-0.5">
                    {toBn(row.phonePct)}%
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

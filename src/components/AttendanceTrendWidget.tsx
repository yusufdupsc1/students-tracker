import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { type Actor } from "../auth/policy";
import { useOptionalVerifiedActor } from "../hooks/useVerifiedActor";
import { updateStudentAttendancePctAuthorized } from "../services";
import { computeStudentAttendanceRate } from "../lib/attendance";
import { computeAttendanceTrends } from "../lib/attendanceAnalytics";
import { reportError } from "../lib/errorReporter";
import { toBn } from "../lib/numerals";
import type { AttendanceRecord, ClassConfig, Student } from "../types";
import {
  AlertCircleIcon,
  CalendarIcon,
  CheckCircleIcon,
  ProgressIcon,
  TrophyIcon,
} from "./Icons";

export interface AttendanceTrendWidgetProps {
  students: Student[];
  classes: ClassConfig[];
  attendanceRecords?: AttendanceRecord[];
  allowQuickUpdate?: boolean;
  actor?: Actor | null;
}

export function AttendanceTrendWidget({
  students,
  classes,
  attendanceRecords: attendanceProp,
  allowQuickUpdate = true,
  actor,
}: AttendanceTrendWidgetProps) {
  const verifiedActor = useOptionalVerifiedActor(actor);
  const liveAttendance = useLiveQuery(
    () =>
      attendanceProp
        ? Promise.resolve(attendanceProp)
        : db.attendance.toArray(),
    [attendanceProp],
  );
  const attendanceRecords = attendanceProp ?? liveAttendance;

  const summary = useMemo(
    () => computeAttendanceTrends(students, classes, attendanceRecords),
    [students, classes, attendanceRecords],
  );

  const [editClassId, setEditClassId] = useState<number>(
    () => classes[0]?.id ?? 1,
  );
  const [editStudentId, setEditStudentId] = useState<string>("");
  const [editPct, setEditPct] = useState<string>("");
  const [saveNotice, setSaveNotice] = useState<string>("");
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const firstClass = classes[0];
    if (firstClass && !classes.some((c) => c.id === editClassId)) {
      setEditClassId(firstClass.id);
    }
  }, [classes, editClassId]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const classStudents = useMemo(
    () =>
      students
        .filter((s) => s.classId === editClassId)
        .sort((a, b) => (a.roll || 0) - (b.roll || 0)),
    [students, editClassId],
  );

  const activeEditStudent = useMemo(
    () => classStudents.find((s) => s.id === editStudentId) ?? classStudents[0],
    [classStudents, editStudentId],
  );

  async function handleSaveAttendance(e: React.FormEvent) {
    e.preventDefault();
    if (!activeEditStudent) return;
    if (!verifiedActor) {
      setSaveNotice("উপস্থিতি হালনাগাদের জন্য লগইন প্রয়োজন");
      return;
    }
    const raw = editPct.trim();
    const num = Number(raw);
    if (!raw || !Number.isFinite(num)) {
      setSaveNotice("০ থেকে ১০০ এর মধ্যে সঠিক উপস্থিতি % দিন");
      return;
    }
    try {
      await updateStudentAttendancePctAuthorized(
        verifiedActor,
        activeEditStudent.id,
        num,
      );
      setSaveNotice(
        `${activeEditStudent.name}-এর উপস্থিতি ${toBn(num)}% সংরক্ষিত`,
      );
      setEditPct("");
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = setTimeout(() => setSaveNotice(""), 2500);
    } catch (err) {
      reportError(err, "AttendanceTrendWidget.quickUpdate");
      setSaveNotice("উপস্থিতি সংরক্ষণে সমস্যা হয়েছে");
    }
  }

  // SVG Trend Chart Geometry (responsive viewBox 0..600 x 0..170)
  const chartModel = useMemo(() => {
    const valid = summary.classTrends.filter((c) => c.avgPct != null);
    if (valid.length === 0) return null;

    const width = 600;
    const height = 160;
    const padX = 48;
    const padY = 24;
    const usableW = width - padX * 2;
    const usableH = height - padY * 2;
    const minVal = 50;
    const maxVal = 100;

    const toY = (val: number) => {
      const clamped = Math.min(maxVal, Math.max(minVal, val));
      const ratio = (clamped - minVal) / (maxVal - minVal);
      return height - padY - ratio * usableH;
    };

    const points = valid.map((c, idx) => {
      const x =
        valid.length === 1
          ? width / 2
          : padX + (idx / (valid.length - 1)) * usableW;
      const y = toY(c.avgPct ?? 0);
      return { ...c, x, y };
    });

    const linePath = points
      .map(
        (p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`,
      )
      .join(" ");

    const areaPath =
      points.length > 1
        ? `${linePath} L ${points[points.length - 1]!.x.toFixed(1)} ${(height - padY).toFixed(1)} L ${points[0]!.x.toFixed(1)} ${(height - padY).toFixed(1)} Z`
        : "";

    const avgY =
      summary.overallAvgPct != null ? toY(summary.overallAvgPct) : null;

    return { width, height, padY, points, linePath, areaPath, avgY };
  }, [summary]);

  const totalWithBands =
    summary.bands.regular + summary.bands.moderate + summary.bands.atRisk;

  return (
    <section
      aria-label="উপস্থিতি ও বেস্ট ট্রেন্ডিং উইজেট"
      className="rounded-2xl md:rounded-3xl border border-emerald-200/80 dark:border-emerald-800/50 bg-white dark:bg-slate-900 p-5 md:p-6 shadow-sm space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200 text-xs font-semibold mb-1.5">
            <ProgressIcon size={13} />
            <span>ATTENDANCE BEST TRENDING</span>
          </div>
          <h3 className="font-heading font-bold text-lg md:text-xl text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <span>উপস্থিতি ও সেরা ট্রেন্ডিং বিশ্লেষণ</span>
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
            শ্রেণিভিত্তিক গড় উপস্থিতি, সেরা পারফর্মিং শ্রেণি ট্রেন্ড ও নিয়মিত শিক্ষার্থী
            তালিকা।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {summary.todaySummary.recorded > 0 && (
            <div className="px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-900 dark:text-emerald-200 inline-flex items-center gap-2 tabular-nums">
              <span>
                আজ উপস্থিত:{" "}
                <b className="font-bold">
                  {toBn(summary.todaySummary.present)}/
                  {toBn(summary.todaySummary.recorded)} জন
                </b>
              </span>
            </div>
          )}
          <div className="px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 tabular-nums">
            <CalendarIcon
              size={14}
              className="text-emerald-700 dark:text-emerald-400"
            />
            <span>
              সার্বিক গড়:{" "}
              <b className="text-emerald-800 dark:text-emerald-300 text-sm">
                {summary.overallAvgPct != null
                  ? `${toBn(summary.overallAvgPct)}%`
                  : "—"}
              </b>
            </span>
            <span className="text-slate-400">•</span>
            <span>
              {toBn(summary.recordedCount)}/{toBn(summary.totalStudents)} জন
            </span>
          </div>
        </div>
      </div>

      {/* Top 3 KPI Cards: Best Trending Class + Band Distribution + Quick Update */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Best Trending Spotlight */}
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
                  {toBn(summary.bestTrendingClass.deltaFromSchoolAvg)}% গড়ের
                  তুলনায়
                </span>
              )}
              <div className="w-full text-xs text-emerald-100/90 mt-1 tabular-nums">
                নিয়মিত (৯০%+): {toBn(summary.bestTrendingClass.regularCount)} জন
                • মোট {toBn(summary.bestTrendingClass.totalStudents)} জন
              </div>
            </div>
          ) : (
            <p className="mt-3 text-xs text-emerald-100/80 leading-relaxed">
              উপস্থিতি তথ্য যুক্ত হলে সেরা ট্রেন্ডিং শ্রেণি স্বয়ংক্রিয়ভাবে দেখা যাবে।
            </p>
          )}
        </div>

        {/* Attendance Distribution Bands */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              উপস্থিতির মানদণ্ড বিভাজন
            </div>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/50 p-2.5 min-w-0">
                <div className="text-lg font-heading font-bold text-emerald-800 dark:text-emerald-200 tabular-nums">
                  {toBn(summary.bands.regular)}
                </div>
                <div className="text-micro font-semibold text-emerald-900 dark:text-emerald-300">
                  নিয়মিত (৯০%+)
                </div>
              </div>
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/50 p-2.5">
                <div className="text-lg font-heading font-bold text-amber-800 dark:text-amber-200 tabular-nums">
                  {toBn(summary.bands.moderate)}
                </div>
                <div className="text-micro font-semibold text-amber-900 dark:text-amber-300">
                  মাঝারি (৭৫-৮৯%)
                </div>
              </div>
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/50 p-2.5">
                <div className="text-lg font-heading font-bold text-rose-800 dark:text-rose-200 tabular-nums">
                  {toBn(summary.bands.atRisk)}
                </div>
                <div className="text-micro font-semibold text-rose-900 dark:text-rose-300">
                  ঝুঁকিপূর্ণ (&lt;৭৫%)
                </div>
              </div>
            </div>
          </div>

          <div className="mt-3">
            <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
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
        </div>

        {/* Quick Inline Attendance Updater */}
        {allowQuickUpdate && (
          <form
            onSubmit={(e) => void handleSaveAttendance(e)}
            className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 p-5 flex flex-col justify-between space-y-2.5"
          >
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
              দ্রুত উপস্থিতি আপডেট
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="উপস্থিতি আপডেট শ্রেণি"
                value={editClassId}
                onChange={(e) => {
                  setEditClassId(Number(e.target.value));
                  setEditStudentId("");
                }}
                className="rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100"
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
                onChange={(e) => setEditPct(e.target.value)}
                placeholder="উপস্থিতি %"
                aria-label="উপস্থিতির হার শতাংশ"
                className="rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 tabular-nums"
              />
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <select
                aria-label="উপস্থিতি আপডেট শিক্ষার্থী"
                value={activeEditStudent?.id ?? ""}
                onChange={(e) => setEditStudentId(e.target.value)}
                className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100"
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
              <button
                type="submit"
                disabled={!activeEditStudent}
                className="px-3 py-1.5 rounded-xl bg-bd-green-800 hover:bg-bd-green-900 disabled:opacity-50 text-white text-xs font-bold shrink-0 transition-colors"
              >
                আপডেট
              </button>
            </div>
            {saveNotice && (
              <p
                role="status"
                className="text-micro font-semibold text-emerald-700 dark:text-emerald-300 leading-relaxed"
              >
                {saveNotice}
              </p>
            )}
          </form>
        )}
      </div>

      {/* Best Trending SVG Curve + Class Rankings & Top Students */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Trend Curve Chart (3 cols) */}
        <div className="lg:col-span-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-heading font-bold text-slate-900 dark:text-slate-100">
              শ্রেণিভিত্তিক উপস্থিতি বেস্ট ট্রেন্ডিং চার্ট
            </h4>
            {summary.overallAvgPct != null && (
              <span className="text-micro font-semibold text-slate-600 dark:text-slate-300">
                --- বিদ্যালয় গড় ({toBn(summary.overallAvgPct)}%)
              </span>
            )}
          </div>

          {chartModel ? (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartModel.width} ${chartModel.height}`}
                className="w-full h-44 text-emerald-600 dark:text-emerald-400"
                role="img"
                aria-label="শ্রেণিভিত্তিক উপস্থিতি ট্রেন্ডিং চার্ট"
              >
                <defs>
                  <linearGradient id="attTrendGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor="currentColor"
                      stopOpacity="0.28"
                    />
                    <stop
                      offset="100%"
                      stopColor="currentColor"
                      stopOpacity="0.02"
                    />
                  </linearGradient>
                </defs>

                {/* Benchmark horizontal line */}
                {chartModel.avgY != null && (
                  <line
                    x1={24}
                    x2={chartModel.width - 24}
                    y1={chartModel.avgY}
                    y2={chartModel.avgY}
                    stroke="currentColor"
                    strokeOpacity={0.35}
                    strokeDasharray="5 5"
                    strokeWidth={1.5}
                  />
                )}

                {/* Area fill */}
                {chartModel.areaPath && (
                  <path d={chartModel.areaPath} fill="url(#attTrendGrad)" />
                )}

                {/* Trend polyline */}
                {chartModel.points.length > 1 && (
                  <path
                    d={chartModel.linePath}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {/* Data nodes */}
                {chartModel.points.map((pt) => (
                  <g key={pt.classId}>
                    {pt.isBest && (
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={12}
                        className="fill-amber-400/25"
                      />
                    )}
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={pt.isBest ? 6 : 4.5}
                      className={
                        pt.isBest
                          ? "fill-amber-500 stroke-white dark:stroke-slate-900"
                          : "fill-emerald-600 dark:fill-emerald-400 stroke-white dark:stroke-slate-900"
                      }
                      strokeWidth={2}
                    />
                    <text
                      x={pt.x}
                      y={pt.y - 12}
                      textAnchor="middle"
                      className="fill-slate-800 dark:fill-slate-100 text-xs font-bold"
                    >
                      {toBn(pt.avgPct ?? 0)}%
                    </text>
                    <text
                      x={pt.x}
                      y={chartModel.height - 4}
                      textAnchor="middle"
                      className="fill-slate-600 dark:fill-slate-300 text-xs font-medium"
                    >
                      {pt.className}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          ) : (
            <div className="h-36 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
              উপস্থিতি ডেটা পাওয়া যায়নি
            </div>
          )}

          {/* Class ranking pills */}
          <div className="space-y-2 pt-1">
            {summary.classTrends.map((c) => (
              <div key={c.classId} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    {c.isBest && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 text-micro font-bold">
                        #১ সেরা
                      </span>
                    )}
                    <span>{c.className} শ্রেণি</span>
                  </span>
                  <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {c.avgPct != null ? `${toBn(c.avgPct)}%` : "—"}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      c.isBest ? "bg-amber-500" : "bg-emerald-600"
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(0, c.avgPct ?? 0))}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Top Regular Students & Attention Watchlist (2 cols) */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h4 className="text-sm font-heading font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <CheckCircleIcon size={15} className="text-emerald-600" />
                <span>শীর্ষ নিয়মিত শিক্ষার্থী</span>
              </h4>
              <span className="text-micro font-semibold text-slate-500 dark:text-slate-400">
                সেরা ৫ জন
              </span>
            </div>

            {summary.topStudents.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                উপস্থিতির তথ্য নেই
              </p>
            ) : (
              <div className="space-y-2">
                {summary.topStudents.map((st, idx) => (
                  <Link
                    key={st.id}
                    to={`/app/report-card?classId=${st.classId}&studentId=${encodeURIComponent(st.id)}`}
                    className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/40 border border-slate-100 dark:border-slate-800 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-micro font-bold shrink-0 ${
                          idx === 0
                            ? "bg-amber-400 text-slate-950"
                            : "bg-emerald-100 dark:bg-emerald-900/60 text-emerald-900 dark:text-emerald-200"
                        }`}
                      >
                        {toBn(idx + 1)}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {st.name}
                        </div>
                        <div className="text-micro text-slate-500 dark:text-slate-400 tabular-nums">
                          {st.className} • রোল {toBn(st.roll)}
                        </div>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 text-xs font-bold shrink-0 tabular-nums">
                      {toBn(st.attendance)}%
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>

          {summary.needsAttentionStudents.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 mb-2">
                <AlertCircleIcon size={13} />
                <span>অনিয়মিত উপস্থিতি সতর্কতা (&lt;৭৫%)</span>
              </div>
              <div className="space-y-1.5">
                {summary.needsAttentionStudents.map((st) => (
                  <Link
                    key={st.id}
                    to={`/app/report-card?classId=${st.classId}&studentId=${encodeURIComponent(st.id)}`}
                    className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/40 hover:bg-rose-100/70 dark:hover:bg-rose-950/60 transition-colors"
                  >
                    <span className="text-slate-800 dark:text-slate-200 font-medium truncate">
                      {st.name} ({st.className}, রোল {toBn(st.roll)})
                    </span>
                    <span className="font-bold text-rose-700 dark:text-rose-300 tabular-nums shrink-0 ml-2">
                      {toBn(st.attendance)}%
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

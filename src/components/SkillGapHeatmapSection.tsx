import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import {
  computeClassDailyAttendanceSummary,
  getTodayIsoDate,
} from "../lib/attendance";
import {
  computeSkillGapMatrix,
  type SkillGapMatrixResult,
} from "../lib/flnAnalytics";
import {
  PHASE_LABELS,
  SUBJECT_LABELS,
  type FLNPhase,
  type FLNSubject,
} from "../lib/flnSkills";
import { toBn } from "../lib/numerals";
import type {
  AttendanceRecord,
  ClassConfig,
  FLNPhaseRecord,
  Student,
} from "../types";
import {
  AlertCircleIcon,
  CheckCircleIcon,
  ClockIcon,
  SkillGapIcon,
  SlidersIcon,
  SparklesIcon,
} from "./Icons";

export interface SkillGapHeatmapSectionProps {
  students: Student[];
  flnRecords: FLNPhaseRecord[];
  classes: ClassConfig[];
  attendanceRecords?: AttendanceRecord[];
  subject: FLNSubject;
  onSubjectChange?: (s: FLNSubject) => void;
  phase: FLNPhase;
  onPhaseChange?: (p: FLNPhase) => void;
  selectedSkillKeys?: string[];
  showFullPageLink?: boolean;
}

function getHeatColor(pct: number | null): string {
  if (pct == null) {
    return "bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 font-medium";
  }
  if (pct >= 50) return "bg-rose-500 text-white font-bold";
  if (pct >= 35)
    return "bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 font-semibold";
  if (pct >= 20)
    return "bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 font-semibold";
  return "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 font-medium";
}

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
  const liveAttendance = useLiveQuery(
    () =>
      attendanceProp
        ? Promise.resolve(attendanceProp)
        : db.attendance.toArray(),
    [attendanceProp],
  );
  const attendanceRecords = attendanceProp ?? liveAttendance;
  const todayDate = getTodayIsoDate();

  const classAttendanceById = useMemo(() => {
    const map = new Map<
      number,
      ReturnType<typeof computeClassDailyAttendanceSummary>
    >();
    for (const row of classes) {
      const clsStudents = students.filter((s) => s.classId === row.id);
      map.set(
        row.id,
        computeClassDailyAttendanceSummary(
          clsStudents,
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
      className="rounded-2xl xl:rounded-3xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-4 sm:p-5 xl:p-6 shadow-sm space-y-4 overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/50 text-rose-800 dark:text-rose-200 text-xs font-semibold mb-1.5 max-w-full">
            <SkillGapIcon size={13} className="shrink-0" />
            <span className="truncate">লাইভ FLN স্কিল-গ্যাপ হিটম্যাপ</span>
          </div>
          <h3 className="font-heading font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100 leading-snug break-words">
            দক্ষতাভিত্তিক ঝুঁকি ও অর্জনের হিটম্যাপ ({SUBJECT_LABELS[subject]} •{" "}
            {PHASE_LABELS[phase]})
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed break-words">
            উপরের FLN এন্ট্রি থেকে সরাসরি গণনাকৃত — কোন দক্ষতায় কত% শিক্ষার্থী{" "}
            {toBn(cutoff)}%-এর নিচে রয়েছে।
          </p>
        </div>

        <div className="flex flex-wrap items-stretch gap-2 w-full lg:w-auto lg:justify-end">
          {onSubjectChange && (
            <div className="flex flex-wrap items-stretch rounded-lg bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 text-xs gap-1 flex-1 basis-[210px] lg:flex-initial max-w-full">
              {(["bangla", "math", "english"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onSubjectChange(s)}
                  className={`flex-1 min-w-fit px-2.5 py-1.5 min-h-[30px] rounded-md font-semibold transition-all text-center whitespace-nowrap ${
                    subject === s
                      ? "bg-white dark:bg-slate-900 text-bd-green-900 dark:text-emerald-300 shadow-xs"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {SUBJECT_LABELS[s]}
                </button>
              ))}
            </div>
          )}

          {onPhaseChange && (
            <div className="flex flex-wrap items-stretch rounded-lg bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 text-xs gap-1 flex-1 basis-[220px] lg:flex-initial max-w-full">
              {(["baseline", "midline", "endline"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onPhaseChange(p)}
                  className={`flex-1 min-w-fit px-2.5 py-1.5 min-h-[30px] rounded-md font-semibold transition-all text-center whitespace-nowrap ${
                    phase === p
                      ? "bg-bd-green-800 text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {PHASE_LABELS[p]}
                </button>
              ))}
            </div>
          )}

          <div className="flex-1 basis-[190px] lg:flex-initial max-w-full inline-flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700">
            <div className="inline-flex items-center gap-1.5 shrink-0">
              <SlidersIcon size={13} className="text-slate-500 shrink-0" />
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                কাটঅফ: <b className="tabular-nums">{toBn(cutoff)}%</b>
              </label>
            </div>
            <input
              type="range"
              min={20}
              max={60}
              step={5}
              value={cutoff}
              onChange={(e) => setCutoff(Number(e.target.value))}
              aria-label="হিটম্যাপ কাটঅফ শতাংশ"
              className="flex-1 min-w-[70px] max-w-[120px] accent-bd-green-800 cursor-pointer"
            />
          </div>

          {showFullPageLink && (
            <Link
              to={`/app/skill-gap?subject=${subject}&phase=${phase}`}
              className="flex-1 basis-[175px] lg:flex-initial max-w-full inline-flex items-center justify-center gap-1 px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              <span>পূর্ণ হিটম্যাপ ও প্রিন্ট →</span>
            </Link>
          )}
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs font-medium text-slate-600 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            ব্যান্ড:
          </span>
          <span className="inline-flex items-center gap-1">
            <CheckCircleIcon size={13} className="text-emerald-600 shrink-0" />
            নিরাপদ (&lt;২০% ঝুঁকি)
          </span>
          <span className="inline-flex items-center gap-1">
            <ClockIcon size={13} className="text-amber-500 shrink-0" />
            সতর্কতা (২০%–৪৯%)
          </span>
          <span className="inline-flex items-center gap-1">
            <AlertCircleIcon size={13} className="text-rose-500 shrink-0" />
            জরুরি রিমিডিয়াল (≥৫০%)
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
          {schoolAttendanceSummary.cumulativePct != null && (
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
              গড় উপস্থিতি: {toBn(schoolAttendanceSummary.cumulativePct)}%
              {schoolAttendanceSummary.recorded > 0
                ? ` (আজ ${toBn(schoolAttendanceSummary.present)}/${toBn(schoolAttendanceSummary.total)})`
                : ""}
            </span>
          )}
          <span>মোট মূল্যায়িত এন্ট্রি: {toBn(matrix.totalEvaluatedEntries)}টি</span>
        </div>
      </div>

      {/* Matrix Table */}
      <div
        className="overflow-x-auto pb-2 rounded-xl border border-slate-200 dark:border-slate-700"
        tabIndex={0}
        role="region"
        aria-label="FLN স্কিল-গ্যাপ হিটম্যাপ ম্যাট্রিক্স"
      >
        <table className="w-full text-center border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200">
              <th
                scope="col"
                className="py-2.5 px-3 text-left font-bold min-w-[110px] sm:min-w-[120px] align-middle"
              >
                শ্রেণি
              </th>
              {matrix.skills.map((st, idx) => (
                <th
                  key={st.key}
                  scope="col"
                  className="py-2.5 px-2 font-semibold min-w-[100px] sm:min-w-[112px] align-top"
                >
                  <div className="text-micro sm:text-xs leading-snug break-words">
                    {toBn(idx + 1)}. {st.label}
                  </div>
                  <div className="text-micro font-normal text-slate-500 dark:text-slate-400 mt-1 tabular-nums whitespace-nowrap">
                    পূর্ণমান: {toBn(st.maxScore)}
                  </div>
                </th>
              ))}
              <th
                scope="col"
                className="py-2.5 px-3 font-bold bg-slate-100/90 dark:bg-slate-800 min-w-[96px] align-middle leading-snug"
              >
                গড় ঝুঁকি %
              </th>
              <th
                scope="col"
                className="py-2.5 px-3 font-bold bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 min-w-[96px] align-middle whitespace-nowrap"
              >
                উপস্থিতি
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {matrix.rows.map((row) => {
              const clsAtt = classAttendanceById.get(row.classId);
              return (
                <tr
                  key={row.classId}
                  className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <td className="py-2.5 px-3 text-left font-bold text-slate-900 dark:text-slate-100">
                    {row.className} শ্রেণি
                    <div className="text-micro font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                      মূল্যায়ন: {toBn(row.evaluatedStudents)}/
                      {toBn(row.totalStudents)} জন
                    </div>
                  </td>
                  {matrix.skills.map((st) => {
                    const cell = row.tasks[st.key];
                    const pct = cell?.atRiskPct ?? null;
                    return (
                      <td key={st.key} className="p-1.5">
                        <div
                          className={`py-1.5 px-1.5 rounded-xl transition-colors ${getHeatColor(pct)}`}
                        >
                          <div className="text-xs sm:text-sm font-heading font-semibold tabular-nums">
                            {pct != null ? `${toBn(pct)}%` : "—"}
                          </div>
                          <div className="text-micro opacity-85 tabular-nums">
                            {cell && cell.evaluatedCount > 0
                              ? `${toBn(cell.atRiskCount)}/${toBn(cell.evaluatedCount)} জন`
                              : "অপেক্ষমান"}
                          </div>
                        </div>
                      </td>
                    );
                  })}
                  <td className="p-1.5 bg-slate-50/70 dark:bg-slate-800/40">
                    <div
                      className={`py-1.5 px-2 rounded-xl font-bold font-heading text-xs sm:text-sm tabular-nums ${getHeatColor(row.avgRiskPct)}`}
                    >
                      {row.avgRiskPct != null
                        ? `${toBn(row.avgRiskPct)}%`
                        : "—"}
                    </div>
                  </td>
                  <td className="p-1.5 bg-emerald-50/40 dark:bg-emerald-950/20">
                    <div className="py-1.5 px-2 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-emerald-200/70 dark:border-emerald-800/50 tabular-nums">
                      <div className="text-xs sm:text-sm font-heading font-bold text-emerald-800 dark:text-emerald-300">
                        {clsAtt?.cumulativePct != null
                          ? `${toBn(clsAtt.cumulativePct)}%`
                          : "—"}
                      </div>
                      <div className="text-micro text-slate-600 dark:text-slate-400">
                        {clsAtt && clsAtt.recorded > 0
                          ? `আজ ${toBn(clsAtt.present)}/${toBn(clsAtt.total)}`
                          : "দৈনিক বাকি"}
                      </div>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="bg-slate-100/90 dark:bg-slate-800 border-t-2 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-slate-100 font-bold">
              <td className="py-2.5 px-3 text-left text-xs sm:text-sm">
                বিদ্যালয় সার্বিক গড়
              </td>
              {matrix.skills.map((st) => {
                const agg = matrix.schoolTasks[st.key];
                const pct = agg?.atRiskPct ?? null;
                return (
                  <td key={st.key} className="p-1.5">
                    <div
                      className={`py-1 px-1.5 rounded-lg text-xs tabular-nums ${getHeatColor(pct)}`}
                    >
                      {pct != null ? `${toBn(pct)}%` : "—"}
                    </div>
                  </td>
                );
              })}
              <td className="p-1.5 bg-slate-200/80 dark:bg-slate-700 text-center font-heading text-xs sm:text-sm tabular-nums">
                {matrix.overallRiskPct != null
                  ? `${toBn(matrix.overallRiskPct)}%`
                  : "—"}
              </td>
              <td className="p-1.5 bg-emerald-100/70 dark:bg-emerald-950/50 text-center font-heading text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-200 tabular-nums">
                {schoolAttendanceSummary.cumulativePct != null
                  ? `${toBn(schoolAttendanceSummary.cumulativePct)}%`
                  : "—"}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Remedial Insights */}
      {matrix.vulnerableSkills.length > 0 ? (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-800/50 bg-amber-50/50 dark:bg-amber-950/20 p-4">
          <div className="flex items-center gap-2 text-sm font-heading font-bold text-amber-950 dark:text-amber-200 mb-2.5">
            <SparklesIcon size={15} className="text-amber-600" />
            <span>রিমিডিয়াল ইন্টারভেনশন অগ্রাধিকার</span>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            {matrix.vulnerableSkills.map((v) => (
              <div
                key={`${v.classId}_${v.skillKey}`}
                className="rounded-xl bg-white/90 dark:bg-slate-900/90 border border-amber-200/80 dark:border-amber-800/40 p-3 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 break-words">
                    {v.className} শ্রেণি • {v.skillLabel}
                  </div>
                  <div className="text-micro text-slate-600 dark:text-slate-400 mt-0.5 tabular-nums">
                    মূল্যায়ন: {toBn(v.evaluatedCount)} জন
                  </div>
                </div>
                <span className="text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 px-2.5 py-1 rounded-full border border-rose-200 dark:border-rose-800 shrink-0 tabular-nums whitespace-nowrap">
                  {toBn(v.atRiskPct)}% ঝুঁকিপূর্ণ
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {matrix.totalEvaluatedEntries === 0
            ? "এখনও এই বিষয়ের জন্য কোনো FLN রুব্রিক নম্বর এন্ট্রি হয়নি। উপরের টেবিলে নম্বর দিলে সাথে সাথে হিটম্যাপ তৈরি হবে।"
            : "বর্তমান কাটঅফের নিচে কোনো উচ্চ-ঝুঁকিপূর্ণ দক্ষতা শনাক্ত হয়নি।"}
        </p>
      )}
    </section>
  );
}

import { useState, useMemo } from "react";
import "../print.css";
import { Link, useSearchParams } from "react-router-dom";
import { parseAppSearchParams } from "../lib/lightweightParsers";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import { usePrintAction } from "../hooks/useInFlightAction";
import {
  ArrowLeftIcon,
  PrinterIcon,
  SlidersIcon,
  AlertCircleIcon,
  CheckCircleIcon,
  ClockIcon,
  SparklesIcon,
} from "../components/atoms";
import { AppLogoMark } from "../components/atoms/AppLogoMark";
import { computeSkillGapMatrix } from "../lib/flnAnalytics";
import {
  computeClassDailyAttendanceSummary,
  getTodayIsoDate,
} from "../lib/attendance";
import { SCHOOL_ID } from "../lib/schoolScope";
import { validateLogoDataUrl } from "../lib/sanitization";
import {
  PHASE_LABELS,
  SUBJECT_LABELS,
  type FLNPhase,
  type FLNSubject,
} from "../lib/flnSkills";
import { toBn } from "../lib/numerals";

const HEATMAP_SUBJECTS: { id: FLNSubject; label: string }[] = [
  { id: "bangla", label: "বাংলা রুব্রিক" },
  { id: "math", label: "গণিত রুব্রিক" },
  { id: "english", label: "ইংরেজি রুব্রিক" },
];

const HEATMAP_PHASES: {
  id: FLNPhase;
  label: string;
}[] = [
  { id: "baseline", label: "১ম / বেইজলাইন" },
  { id: "midline", label: "২য় / মিডলাইন" },
  { id: "endline", label: "৩য় / এন্ডলাইন" },
];

/**
 * Low-ink archival heatmap band classes (always rendered on white paper inside .doc-cert-sheet).
 */
function getArchivalHeatClass(pct: number | null) {
  if (pct == null) {
    return "bg-slate-50 border border-slate-200 text-slate-500 font-medium";
  }
  if (pct >= 50) {
    return "bg-rose-100 border border-rose-200 text-rose-900 font-extrabold";
  }
  if (pct >= 35) {
    return "bg-rose-50 border border-rose-200 text-rose-800 font-bold";
  }
  if (pct >= 20) {
    return "bg-amber-50 border border-amber-300 text-amber-900 font-bold";
  }
  return "bg-emerald-50 border border-emerald-300 text-bd-green-900 font-bold";
}

export default function SkillGapHeatmap() {
  const { profile } = useAuth();
  const printAction = usePrintAction();
  const schoolId = profile?.school?.id || profile?.school_id || SCHOOL_ID;
  const [searchParams] = useSearchParams();
  const parsedUrlParams = useMemo(
    () => parseAppSearchParams(searchParams),
    [searchParams],
  );
  const [activeSubject, setActiveSubject] = useState<FLNSubject>(
    () => parsedUrlParams.subject ?? "bangla",
  );
  const [phase, setPhase] = useState<FLNPhase>(
    () => parsedUrlParams.phase ?? "baseline",
  );
  const [cutoff, setCutoff] = useState<number>(40);

  const school = useLiveQuery(() => db.school.get("school"));
  const classes = useLiveQuery(
    () =>
      schoolId
        ? db.classes.where("schoolId").equals(schoolId).toArray()
        : db.classes.toArray(),
    [schoolId],
  );
  const students = useLiveQuery(
    () =>
      schoolId
        ? db.students.where("schoolId").equals(schoolId).toArray()
        : db.students.toArray(),
    [schoolId],
  );
  const flnRecords = useLiveQuery(
    () =>
      schoolId
        ? db.flnPhases.where("schoolId").equals(schoolId).toArray()
        : db.flnPhases.toArray(),
    [schoolId],
  );
  const attendanceRecords = useLiveQuery(
    () =>
      schoolId
        ? db.attendance.where("schoolId").equals(schoolId).toArray()
        : db.attendance.toArray(),
    [schoolId],
  );

  const todayDate = getTodayIsoDate();
  const classAttendanceById = useMemo(() => {
    const map = new Map<
      number,
      ReturnType<typeof computeClassDailyAttendanceSummary>
    >();
    const list = students ?? [];
    for (const cls of classes ?? []) {
      map.set(
        cls.id,
        computeClassDailyAttendanceSummary(
          list.filter((s) => s.classId === cls.id),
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
        students ?? [],
        attendanceRecords,
        todayDate,
      ),
    [students, attendanceRecords, todayDate],
  );

  const matrix = useMemo(
    () =>
      computeSkillGapMatrix(
        students,
        flnRecords,
        activeSubject,
        phase,
        cutoff,
        classes,
      ),
    [students, flnRecords, activeSubject, phase, cutoff, classes],
  );

  const subjectLabel = SUBJECT_LABELS[activeSubject];
  const phaseLabel = PHASE_LABELS[phase];
  const safeLogoUrl = validateLogoDataUrl(school?.logoUrl);
  const safeSig = validateLogoDataUrl(school?.headTeacherSignatureUrl);
  const safeSeal = validateLogoDataUrl(school?.schoolSealUrl);

  return (
    <div className="skill-gap-print-page space-y-4 print:space-y-0">
      {/* On-Screen Top Header (Hidden in Print) */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 text-rose-800 dark:text-rose-200 text-xs font-semibold mb-2 max-w-full">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
            <span className="truncate">EGRA/EGMA ডায়াগনস্টিক ইঞ্জিন</span>
          </div>
          <h1 className="text-xl sm:text-2xl xl:text-3xl font-heading font-bold text-slate-900 dark:text-slate-100 leading-snug break-words">
            স্কিল-গ্যাপ হিটম্যাপ{" "}
            <span className="inline-block">(Skill-Gap Heatmap)</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed break-words">
            {school?.name || "বিদ্যালয়"} • প্রতিটি সাব-টাস্কে কত% শিক্ষার্থী ঝুঁকিপূর্ণ
            (at-risk) অঞ্চলে রয়েছে — সরাসরি রিমিডিয়াল ইন্টারভেনশন গাইড।
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
          <Link
            to="/app/fln"
            className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[42px] text-xs sm:text-sm font-semibold rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-xs transition-all whitespace-nowrap touch-manipulation active:scale-95"
          >
            <ArrowLeftIcon className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
            <span>FLN ককপিট</span>
          </Link>
          <button
            type="button"
            disabled={printAction.inFlight}
            onClick={() => void printAction.run()}
            className="btn-primary inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2 min-h-[42px] text-xs sm:text-sm font-heading font-semibold rounded-xl shadow-sm transition-all whitespace-nowrap touch-manipulation active:scale-95 disabled:opacity-50"
          >
            <PrinterIcon className="w-4 h-4 shrink-0" />
            <span>প্রিন্ট করুন (A4)</span>
          </button>
        </div>
      </div>

      {/* On-Screen Control Panel: Subject + Phase + Cutoff (Hidden in Print) */}
      <div className="no-print rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-3.5 sm:p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center">
          {/* Subject Tabs */}
          <div
            className="lg:col-span-4 grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700"
            role="tablist"
            aria-label="বিষয় নির্বাচন"
          >
            {HEATMAP_SUBJECTS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeSubject === tab.id}
                onClick={() => setActiveSubject(tab.id)}
                className={`px-2 py-2 min-h-[36px] rounded-lg text-xs font-semibold transition-all text-center leading-tight touch-manipulation active:scale-95 ${
                  activeSubject === tab.id
                    ? "bg-white dark:bg-slate-900 text-bd-green-900 dark:text-emerald-300 shadow-xs font-bold"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Phase Tabs */}
          <div
            className="lg:col-span-5 grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700"
            role="tablist"
            aria-label="মূল্যায়ন পর্যায়"
          >
            {HEATMAP_PHASES.map((p) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={phase === p.id}
                onClick={() => setPhase(p.id)}
                className={`px-2 py-2 min-h-[36px] rounded-lg text-xs font-medium transition-all text-center leading-tight touch-manipulation active:scale-95 ${
                  phase === p.id
                    ? "bg-bd-green-800 text-white font-bold shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Cutoff Slider */}
          <div className="lg:col-span-3 flex items-center justify-between gap-2.5 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 min-h-[42px] rounded-xl border border-slate-200/80 dark:border-slate-700">
            <div className="inline-flex items-center gap-1.5 shrink-0">
              <SlidersIcon className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
              <label
                htmlFor="skill-gap-cutoff"
                className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
              >
                কাটঅফ:{" "}
                <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                  {toBn(cutoff)}%
                </span>
              </label>
            </div>
            <input
              id="skill-gap-cutoff"
              type="range"
              min={20}
              max={60}
              step={5}
              value={cutoff}
              onChange={(e) => setCutoff(Number(e.target.value))}
              className="flex-1 w-full min-w-0 accent-bd-green-800 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* Printable Sovereign Paper A4 Landscape Diagnostic Report (Dark-Mode Proof) */}
      <section
        aria-label="EGRA/EGMA স্কিল-গ্যাপ হিটম্যাপ প্রতিবেদন"
        className="doc-cert-sheet landscape-register-sheet rounded-2xl border-2 border-bd-green-800 bg-white text-slate-900 shadow-sm overflow-hidden print:rounded-none print:border-0 print:shadow-none print:overflow-visible"
      >
        {/* Top Archival Accent Bar */}
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-bd-green-800 via-amber-500 to-bd-green-800 print:h-1"
        />

        <div className="p-3.5 sm:p-5 lg:p-6 print:p-1.5 space-y-3.5 print:space-y-2">
          {/* Official DPE Header */}
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between print:flex-row print:items-center print:justify-between gap-3.5 pb-3.5 border-b-2 border-bd-green-800/25 print:pb-2">
            <div className="flex items-start sm:items-center gap-3.5 flex-1 min-w-0">
              {safeLogoUrl ? (
                <img
                  src={safeLogoUrl}
                  alt="বিদ্যালয়ের লোগো"
                  className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-contain border border-emerald-200 bg-white p-1 shadow-xs shrink-0 print:w-10 print:h-10"
                />
              ) : (
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50 to-white shadow-xs flex items-center justify-center shrink-0 print:w-10 print:h-10">
                  <AppLogoMark size={38} />
                </div>
              )}
              <div className="flex-1 min-w-0 space-y-0.5">
                <p className="text-xs font-bold tracking-wide text-bd-green-800 leading-snug">
                  গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • প্রাথমিক শিক্ষা অধিদপ্তর
                </p>
                <h2 className="text-lg sm:text-xl lg:text-2xl font-heading font-extrabold text-slate-900 tracking-tight leading-snug print:text-base">
                  {school?.name || "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়"}
                </h2>
                <p className="text-xs sm:text-sm font-semibold text-amber-900 leading-snug">
                  EGRA/EGMA স্কিল-গ্যাপ হিটম্যাপ ও রিমিডিয়াল ডায়াগনস্টিক প্রতিবেদন •
                  শিক্ষাবর্ষ {toBn(school?.academicYear || "2026")}
                </p>
                <p className="text-xs text-slate-600 font-medium leading-snug tabular-nums">
                  {school?.upazila ? `${school.upazila}, ` : ""}
                  {school?.district || "বাংলাদেশ"} • মূল্যায়িত এন্ট্রি:{" "}
                  {toBn(matrix.totalEvaluatedEntries)} টি
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 xl:justify-end print:justify-end shrink-0 pt-0.5 xl:pt-0">
              <span className="inline-flex items-center px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-300/90 text-bd-green-950 text-xs font-heading font-bold whitespace-nowrap shadow-xs">
                বিষয়: {subjectLabel}
              </span>
              <span className="inline-flex items-center px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-300/90 text-amber-950 text-xs font-bold whitespace-nowrap shadow-xs">
                পর্যায়: {phaseLabel}
              </span>
              <span className="inline-flex items-center px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-300/90 text-slate-800 text-xs font-bold tabular-nums whitespace-nowrap shadow-xs">
                কাটঅফ: &lt; {toBn(cutoff)}%
              </span>
            </div>
          </div>

          {/* Heatmap Legend + Overall Attendance Pill */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-700 print:py-1 print:px-2">
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
              <span className="font-bold text-slate-900">ব্যান্ড নির্দেশিকা:</span>
              <span className="inline-flex items-center gap-1 text-bd-green-900 font-semibold">
                <CheckCircleIcon className="w-3.5 h-3.5 text-bd-green-700 shrink-0" />
                নিরাপদ (&lt; ২০%)
              </span>
              <span className="inline-flex items-center gap-1 text-amber-900 font-semibold">
                <ClockIcon className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                সতর্কতা (২০%–৪৯%)
              </span>
              <span className="inline-flex items-center gap-1 text-rose-900 font-semibold">
                <AlertCircleIcon className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                জরুরি রিমিডিয়াল (≥ ৫০%)
              </span>
            </div>

            {schoolAttendanceSummary.cumulativePct != null && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-300 text-bd-green-950 font-bold tabular-nums">
                <span>
                  সার্বিক উপস্থিতি: {toBn(schoolAttendanceSummary.cumulativePct)}%
                  {schoolAttendanceSummary.recorded > 0
                    ? ` • আজ ${toBn(schoolAttendanceSummary.present)}/${toBn(schoolAttendanceSummary.total)}`
                    : ""}
                </span>
              </div>
            )}
          </div>

          {/* Mobile Horizontal Scroll Hint */}
          <div className="no-print flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 xl:hidden">
            <span>← বামে-ডানে সোয়াইপ করে সব সাব-টাস্ক ও উপস্থিতি দেখুন →</span>
          </div>

          {/* Main Heatmap Matrix Table (Low-Ink Archival Table + Sticky Mobile Class Column) */}
          <div className="w-full overflow-x-auto rounded-xl border border-slate-300 print:rounded-none print:border-slate-400 print:overflow-visible">
            <table className="w-full text-center border-collapse text-xs text-slate-900 tabular-nums">
              <thead>
                <tr className="bg-emerald-50 text-bd-green-950 font-heading border-b-2 border-bd-green-800">
                  <th className="sticky left-0 z-10 bg-emerald-50 print:static border border-slate-300 py-2.5 px-2.5 text-left sm:min-w-[116px] font-extrabold align-middle">
                    শ্রেণি
                  </th>
                  {matrix.skills.map((st) => (
                    <th
                      key={st.key}
                      className="border border-slate-300 py-2 px-1.5 font-bold sm:min-w-[96px] align-top"
                    >
                      <div className="leading-snug break-words">{st.label}</div>
                      <div className="text-micro text-slate-600 font-normal mt-0.5 whitespace-nowrap">
                        পূর্ণমান: {toBn(st.maxScore)}
                      </div>
                    </th>
                  ))}
                  <th className="border border-slate-300 py-2 px-2 font-extrabold bg-amber-50 text-amber-950 sm:min-w-[84px] align-middle leading-snug">
                    গড় ঝুঁকিপূর্ণ %
                  </th>
                  <th className="border border-slate-300 py-2 px-2 font-extrabold bg-emerald-100 text-bd-green-950 sm:min-w-[84px] align-middle whitespace-nowrap">
                    উপস্থিতি
                  </th>
                </tr>
              </thead>
              <tbody>
                {matrix.rows.map((row, idx) => {
                  const clsAtt = classAttendanceById.get(row.classId);
                  const rowBg = idx % 2 === 0 ? "bg-white" : "bg-slate-50/70";
                  const stickyBg = idx % 2 === 0 ? "bg-white" : "bg-slate-50";
                  return (
                    <tr key={row.classId} className={rowBg}>
                      <td
                        className={`sticky left-0 z-10 print:static ${stickyBg} border border-slate-300 py-2 px-2.5 text-left font-bold text-slate-900 align-middle`}
                      >
                        <div className="whitespace-nowrap">
                          {row.className} শ্রেণি
                        </div>
                        <div className="text-micro font-medium text-slate-600 whitespace-nowrap">
                          মূল্যায়ন: {toBn(row.evaluatedStudents)}/
                          {toBn(row.totalStudents)} জন
                        </div>
                      </td>
                      {matrix.skills.map((st) => {
                        const taskStat = row.tasks[st.key];
                        const pct = taskStat?.atRiskPct ?? null;
                        return (
                          <td
                            key={st.key}
                            className="border border-slate-300 p-1.5 print:p-1 align-middle"
                          >
                            <div
                              className={`py-1 px-1.5 rounded-lg print:rounded-sm ${getArchivalHeatClass(
                                pct,
                              )}`}
                            >
                              <div className="font-heading font-bold">
                                {pct != null ? `${toBn(pct)}%` : "—"}
                              </div>
                              <div className="text-micro font-normal mt-0.5 whitespace-nowrap">
                                {taskStat && taskStat.evaluatedCount > 0
                                  ? `${toBn(taskStat.atRiskCount)}/${toBn(taskStat.evaluatedCount)} জন`
                                  : "অপেক্ষমান"}
                              </div>
                            </div>
                          </td>
                        );
                      })}
                      <td className="border border-slate-300 p-1.5 print:p-1 bg-amber-50/50 align-middle">
                        <div
                          className={`py-1 px-1.5 rounded-lg print:rounded-sm font-heading font-extrabold ${getArchivalHeatClass(
                            row.avgRiskPct,
                          )}`}
                        >
                          {row.avgRiskPct != null
                            ? `${toBn(row.avgRiskPct)}%`
                            : "—"}
                        </div>
                      </td>
                      <td className="border border-slate-300 p-1.5 print:p-1 bg-emerald-50/40 align-middle">
                        <div className="py-1 px-1.5 rounded-lg print:rounded-sm bg-white border border-emerald-200">
                          <div className="font-heading font-extrabold text-bd-green-900">
                            {clsAtt?.cumulativePct != null
                              ? `${toBn(clsAtt.cumulativePct)}%`
                              : "—"}
                          </div>
                          <div className="text-micro text-slate-600 whitespace-nowrap">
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
                <tr className="bg-emerald-50 text-bd-green-950 font-heading font-extrabold border-t-2 border-bd-green-800">
                  <td className="sticky left-0 z-10 bg-emerald-50 print:static border border-slate-300 py-2 px-2.5 text-left whitespace-nowrap">
                    বিদ্যালয় সার্বিক গড়
                  </td>
                  {matrix.skills.map((st) => {
                    const avg = matrix.schoolTasks[st.key]?.atRiskPct ?? null;
                    return (
                      <td
                        key={st.key}
                        className="border border-slate-300 p-1.5 print:p-1"
                      >
                        <div
                          className={`py-1 px-1.5 rounded-lg print:rounded-sm ${getArchivalHeatClass(avg)}`}
                        >
                          {avg != null ? `${toBn(avg)}%` : "—"}
                        </div>
                      </td>
                    );
                  })}
                  <td className="border border-slate-300 p-1.5 print:p-1 bg-amber-50 text-amber-950 text-center font-extrabold">
                    {matrix.overallRiskPct != null
                      ? `${toBn(matrix.overallRiskPct)}%`
                      : "—"}
                  </td>
                  <td className="border border-slate-300 p-1.5 print:p-1 bg-emerald-100 text-bd-green-950 text-center font-extrabold">
                    {schoolAttendanceSummary.cumulativePct != null
                      ? `${toBn(schoolAttendanceSummary.cumulativePct)}%`
                      : "—"}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Pedagogical Remedial Guidance Card (Low-Ink Archival Styling) */}
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 sm:p-4 print:p-2 break-inside-avoid">
            <div className="flex items-start gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 font-bold flex items-center justify-center shrink-0 print:hidden">
                <SparklesIcon size={15} />
              </div>
              <div className="space-y-2 print:space-y-1 w-full min-w-0">
                <div>
                  <h3 className="text-sm font-heading font-extrabold text-amber-950 print:text-xs">
                    শিক্ষক পরামর্শ ও রিমিডিয়াল ইন্টারভেনশন অ্যাকশন প্ল্যান
                  </h3>
                  <p className="text-xs text-slate-700 mt-0.5 leading-snug">
                    হিটম্যাপ অ্যানালিটিক্স থেকে শনাক্তকৃত অগ্রাধিকার দুর্বলতা ও শ্রেণিকক্ষ
                    সমাধান:
                  </p>
                </div>

                {matrix.vulnerableSkills.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-2 gap-2 print:gap-1.5">
                    {matrix.vulnerableSkills.map((v) => (
                      <div
                        key={`${v.classId}_${v.skillKey}`}
                        className="bg-white border border-amber-200 p-2.5 print:p-1.5 rounded-lg"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 leading-snug">
                            {v.className} শ্রেণি • {v.skillLabel}
                          </span>
                          <span className="text-xs font-bold text-rose-900 bg-rose-100 px-2 py-0.5 rounded-full border border-rose-200 tabular-nums shrink-0">
                            {toBn(v.atRiskPct)}% ঝুঁকিপূর্ণ
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 mt-1 print:mt-0.5 leading-snug">
                          {v.skillLabel.includes("ধ্বনি") ||
                          v.skillLabel.includes("Letter")
                            ? "ফ্ল্যাশ কার্ড ও ধ্বনি-ভিত্তিক খেলায় প্রতিদিন প্রথম ১৫ মিনিট জোর দিন।"
                            : v.skillLabel.includes("স্থানীয় মান")
                              ? "কাঠি ও মার্বেল বান্ডেল দিয়ে একক-দশক-শতকের বাস্তব অনুশীলন করান।"
                              : v.skillLabel.includes("সাবলীলতা") ||
                                  v.skillLabel.includes("Fluency")
                                ? "জোড়ায় পঠন (Paired Reading) এবং ১-মিনিট দ্রুত পঠন ড্রিল পরিচালনা করুন।"
                                : "ছোট ছোট দলে ভাগ করে ৫-১০ দিনের ধারাবাহিক রিমিডিয়াল ড্রিল আয়োজন করুন।"}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {matrix.totalEvaluatedEntries === 0
                      ? "এখনও FLN রুব্রিক নম্বর এন্ট্রি করা হয়নি। FLN ককপিট থেকে নম্বর এন্ট্রি করুন।"
                      : "বর্তমান কাটঅফের নিচে কোনো ঝুঁকিপূর্ণ দক্ষতা পাওয়া যায়নি।"}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Official Signature Footer */}
          <div className="landscape-register-footer grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-8 pt-5 print:grid-cols-3 print:pt-4 text-xs text-slate-800 font-bold">
            <div className="self-end text-center">
              <div className="border-t border-slate-500 pt-1.5">
                শ্রেণি শিক্ষকের স্বাক্ষর
              </div>
              <p className="text-xs font-medium text-slate-600 mt-0.5">
                তারিখ: ________________
              </p>
            </div>

            <div className="self-end text-center">
              {(safeSig || safeSeal) && (
                <div className="mb-1 flex items-end justify-center gap-2">
                  {safeSeal && (
                    <img
                      src={safeSeal}
                      alt="বিদ্যালয়ের সীল"
                      className="h-9 w-9 object-contain"
                    />
                  )}
                  {safeSig && (
                    <img
                      src={safeSig}
                      alt="প্রধান শিক্ষকের স্বাক্ষর"
                      className="h-8 max-w-[110px] object-contain"
                    />
                  )}
                </div>
              )}
              <div className="border-t border-slate-500 pt-1.5">
                প্রধান শিক্ষকের স্বাক্ষর ও সীল
              </div>
              <p className="text-xs font-medium text-slate-600 mt-0.5">
                {school?.headTeacherName || "________________"}
              </p>
            </div>

            <div className="self-end text-center">
              <div className="border-t border-slate-500 pt-1.5">
                সহকারী উপজেলা শিক্ষা অফিসার (ATEO)
              </div>
              <p className="text-xs font-medium text-slate-600 mt-0.5">
                পরিদর্শন ও মন্তব্য
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Entry Guidance (Hidden in Print) */}
      {!students || students.length === 0 ? (
        <div className="no-print flex items-center gap-3 px-4 py-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50 rounded-xl">
          <AlertCircleIcon className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <div>
            <p className="text-sm font-medium text-amber-700 dark:text-amber-300 mb-1 leading-relaxed">
              ডাটাবেসে কোনো শিক্ষার্থী নেই। প্রথমে শিক্ষার্থী যোগ করুন, তারপর নম্বর
              এন্ট্রি করুন।
            </p>
            <Link
              to="/app/roster"
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-amber-700 dark:text-amber-200 bg-amber-100 dark:bg-amber-900/50 rounded-lg border border-amber-200 dark:border-amber-700 hover:bg-amber-200 dark:hover:bg-amber-900/70 transition-all"
            >
              <ArrowLeftIcon className="w-3 h-3" />
              শ্রেণি তালিকায় যান
            </Link>
          </div>
        </div>
      ) : null}

      <div className="no-print mt-2 text-xs text-slate-500 dark:text-slate-400 text-center">
        নম্বর এন্ট্রি করতে{" "}
        <Link
          to="/app/fln"
          className="text-bd-green-700 dark:text-emerald-400 underline font-semibold"
        >
          FLN ককপিটে যান
        </Link>{" "}
        — সংরক্ষিত রুব্রিক নম্বর স্কিল-গ্যাপ হিটম্যাপ ও রিপোর্ট কার্ডে সঙ্গে সঙ্গে প্রতিফলিত
        হবে।
      </div>
    </div>
  );
}

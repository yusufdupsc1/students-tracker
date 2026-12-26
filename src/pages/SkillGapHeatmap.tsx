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
import { computeSkillGapMatrix } from "../lib/flnAnalytics";
import {
  computeClassDailyAttendanceSummary,
  getTodayIsoDate,
} from "../lib/attendance";
import { SCHOOL_ID } from "../lib/schoolScope";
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

function getHeatColor(pct: number | null) {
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

  return (
    <div className="skill-gap-print-page space-y-4 print:space-y-2">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 print:hidden">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 text-rose-800 dark:text-rose-200 text-xs font-semibold mb-2 max-w-full">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
            <span className="truncate">EGRA/EGMA ডায়াগনস্টিক ইঞ্জিন</span>
          </div>
          <h1 className="text-xl sm:text-2xl xl:text-3xl font-heading font-bold text-gray-900 dark:text-slate-100 leading-snug break-words">
            স্কিল-গ্যাপ হিটম্যাপ{" "}
            <span className="inline-block">(Skill-Gap Heatmap)</span>
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 dark:text-slate-400 mt-1.5 leading-relaxed break-words">
            {school?.name || "বিদ্যালয়"} • প্রতিটি সাব-টাস্কে কত% শিক্ষার্থী ঝুঁকিপূর্ণ
            (at-risk) অঞ্চলে রয়েছে — সরাসরি রিমিডিয়াল ইন্টারভেনশন গাইড।
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/app/fln"
            className="flex-1 sm:flex-initial min-w-fit max-w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800/50 shadow-sm transition-all whitespace-nowrap"
          >
            <ArrowLeftIcon className="w-4 h-4 text-gray-500 dark:text-slate-400 shrink-0" />
            <span>FLN ককপিটে যান</span>
          </Link>
          <button
            type="button"
            disabled={printAction.inFlight}
            onClick={() => void printAction.run()}
            className="flex-1 sm:flex-initial min-w-fit max-w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-bd-green-800 text-white hover:bg-bd-green-900 shadow-md shadow-bd-green-900/15 transition-all whitespace-nowrap disabled:opacity-50"
          >
            <PrinterIcon className="w-4 h-4 shrink-0" />
            <span>হিটম্যাপ প্রিন্ট করুন</span>
          </button>
        </div>
      </div>

      {/* Print-Only Official Header Banner */}
      <div className="hidden print:block border-b border-gray-300 pb-1.5 mb-1.5">
        <div className="flex justify-between items-center text-xs text-gray-700">
          <div>
            <span className="font-bold text-gray-900 text-sm">
              {school?.name || "বিদ্যালয়"}
            </span>
            <span className="text-gray-500 ml-1.5">
              ({school?.upazila ? `${school.upazila}, ` : ""}
              {school?.district || "বাংলাদেশ"})
            </span>
          </div>
          <div className="font-semibold text-bd-green-900 text-xs">
            EGRA/EGMA স্কিল-গ্যাপ ডায়াগনস্টিক রিপোর্ট •{" "}
            {toBn(school?.academicYear || "2026")}
          </div>
        </div>
        <div className="flex items-center gap-2.5 text-micro text-gray-600 mt-0.5">
          <span>
            বিষয়: <b className="text-gray-900">{subjectLabel}</b>
          </span>
          <span>•</span>
          <span>
            পর্যায়: <b className="text-gray-900">{phaseLabel}</b>
          </span>
          <span>•</span>
          <span>
            কাটঅফ: <b className="text-gray-900">&lt; {toBn(cutoff)}%</b>
          </span>
          <span>•</span>
          <span>
            মূল্যায়িত এন্ট্রি:{" "}
            <b className="text-gray-900">
              {toBn(matrix.totalEvaluatedEntries)} টি
            </b>
          </span>
        </div>
      </div>

      {/* Control Panel: Subject + Phase + Cutoff (Hidden in print) */}
      <div className="no-print glass-card p-3 sm:p-4 border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-2xl flex flex-wrap items-stretch justify-between gap-2.5 shadow-xs overflow-hidden">
        <div className="flex flex-wrap items-stretch gap-1 p-1 bg-gray-100/90 dark:bg-slate-800 rounded-lg flex-[2] basis-[270px] max-w-full lg:flex-initial">
          {HEATMAP_SUBJECTS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubject(tab.id)}
              className={`flex-1 min-w-fit px-3 py-1.5 min-h-[30px] rounded-md text-xs font-semibold transition-all text-center whitespace-nowrap ${
                activeSubject === tab.id
                  ? "bg-white dark:bg-slate-900 text-bd-green-900 dark:text-emerald-300 shadow-xs"
                  : "text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 basis-[240px] max-w-full lg:flex-initial">
          <span className="text-xs font-medium text-gray-500 dark:text-slate-400 whitespace-nowrap">
            পর্যায়:
          </span>
          <div className="flex flex-wrap items-stretch flex-1 min-w-0 p-1 rounded-lg border border-gray-200 dark:border-slate-700 bg-gray-100/90 dark:bg-slate-800 gap-1 text-xs">
            {HEATMAP_PHASES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPhase(p.id)}
                className={`flex-1 min-w-fit px-2.5 py-1.5 min-h-[30px] rounded-md font-medium transition-all text-center whitespace-nowrap ${
                  phase === p.id
                    ? "bg-bd-green-800 text-white font-semibold shadow-xs"
                    : "text-gray-600 dark:text-slate-400 hover:text-gray-900 dark:hover:text-slate-200"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2.5 bg-gray-50 dark:bg-slate-800/80 px-3 py-1.5 min-h-[38px] rounded-lg border border-gray-200/80 dark:border-slate-700 flex-1 basis-[210px] max-w-full lg:flex-initial">
          <div className="inline-flex items-center gap-1.5 shrink-0">
            <SlidersIcon className="w-4 h-4 text-gray-500 dark:text-slate-400 shrink-0" />
            <label className="text-xs font-medium text-gray-600 dark:text-slate-300 whitespace-nowrap">
              ঝুঁকিপূর্ণ কাটঅফ:{" "}
              <span className="font-bold text-gray-900 dark:text-slate-100 tabular-nums">
                {toBn(cutoff)}%
              </span>
            </label>
          </div>
          <input
            type="range"
            min={20}
            max={60}
            step={5}
            value={cutoff}
            onChange={(e) => setCutoff(Number(e.target.value))}
            className="flex-1 w-full min-w-0 max-w-[120px] accent-bd-green-800 cursor-pointer"
          />
        </div>
      </div>

      {/* Heatmap Legend */}
      <div className="flex flex-wrap items-center gap-4 print:gap-2.5 text-xs print:text-micro font-medium text-gray-600 dark:text-slate-400 px-1 print:py-0">
        <span className="font-semibold text-gray-700 dark:text-slate-300">
          ব্যান্ড নির্দেশিকা:
        </span>
        <div className="flex items-center gap-1.5">
          <CheckCircleIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>নিরাপদ (&lt; ২০% ঝুঁকি)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <ClockIcon className="w-4 h-4 text-amber-500" />
          <span>সতর্কতা (২০% - ৪৯% ঝুঁকি)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <AlertCircleIcon className="w-4 h-4 text-rose-500" />
          <span>জরুরি রিমিডিয়াল প্রয়োজন (≥ ৫০% ঝুঁকি)</span>
        </div>
        {schoolAttendanceSummary.cumulativePct != null && (
          <div className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-bold tabular-nums">
            <span>
              সার্বিক উপস্থিতি: {toBn(schoolAttendanceSummary.cumulativePct)}%
              {schoolAttendanceSummary.recorded > 0
                ? ` • আজ ${toBn(schoolAttendanceSummary.present)}/${toBn(schoolAttendanceSummary.total)}`
                : ""}
            </span>
          </div>
        )}
      </div>

      {/* Main Heatmap Matrix Table */}
      <div className="glass-card border border-gray-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-2xl print:rounded-lg overflow-hidden shadow-sm print:shadow-none">
        <div className="overflow-x-auto pb-2 print:pb-0">
          <table className="w-full text-center border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-gray-50/80 dark:bg-slate-800/80 border-b border-gray-200 dark:border-slate-700 text-gray-700 dark:text-slate-300">
                <th className="py-3 px-3.5 print:py-1 print:px-1.5 text-left font-bold min-w-[110px] print:min-w-0 print:text-micro align-middle">
                  শ্রেণি
                </th>
                {matrix.skills.map((st) => (
                  <th
                    key={st.key}
                    className="py-3 px-2.5 print:py-1 print:px-1 font-semibold min-w-[104px] sm:min-w-[114px] print:min-w-0 print:text-micro align-top"
                  >
                    <div className="text-micro sm:text-xs leading-snug break-words">
                      {st.label}
                    </div>
                    <div className="text-micro text-slate-500 dark:text-slate-400 font-normal mt-1 tabular-nums whitespace-nowrap">
                      পূর্ণমান: {toBn(st.maxScore)}
                    </div>
                  </th>
                ))}
                <th className="py-3 px-3.5 print:py-1 print:px-1.5 font-bold text-gray-900 dark:text-slate-100 bg-gray-100/80 dark:bg-slate-800 min-w-[108px] print:min-w-0 print:text-micro align-middle leading-snug">
                  গড় ঝুঁকিপূর্ণ %
                </th>
                <th className="py-3 px-3.5 print:py-1 print:px-1.5 font-bold text-emerald-900 dark:text-emerald-200 bg-emerald-50/80 dark:bg-emerald-950/40 min-w-[96px] print:min-w-0 print:text-micro align-middle whitespace-nowrap">
                  উপস্থিতি
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
              {matrix.rows.map((row) => {
                const clsAtt = classAttendanceById.get(row.classId);
                return (
                  <tr
                    key={row.classId}
                    className="hover:bg-gray-50/40 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-3.5 print:py-0.5 print:px-1.5 text-left font-bold text-gray-900 dark:text-slate-100 print:text-caption">
                      {row.className} শ্রেণি
                      <div className="text-overline print:text-micro font-normal text-gray-400 tabular-nums">
                        মূল্যায়ন: {toBn(row.evaluatedStudents)}/
                        {toBn(row.totalStudents)} জন
                      </div>
                    </td>
                    {matrix.skills.map((st) => {
                      const taskStat = row.tasks[st.key];
                      const pct = taskStat?.atRiskPct ?? null;
                      return (
                        <td key={st.key} className="p-2 print:p-0.5">
                          <div
                            className={`py-1.5 px-2 print:py-0.5 print:px-1 rounded-xl print:rounded-md transition-all duration-200 ${getHeatColor(
                              pct,
                            )}`}
                          >
                            <div className="text-sm print:text-xs font-heading font-semibold tabular-nums">
                              {pct != null ? `${toBn(pct)}%` : "—"}
                            </div>
                            <div className="text-micro opacity-80 mt-0.5 tabular-nums">
                              {taskStat && taskStat.evaluatedCount > 0
                                ? `${toBn(taskStat.atRiskCount)}/${toBn(taskStat.evaluatedCount)} জন`
                                : "অপেক্ষমান"}
                            </div>
                          </div>
                        </td>
                      );
                    })}
                    <td className="p-2 print:p-0.5 bg-gray-50/60 dark:bg-slate-800/40">
                      <div
                        className={`py-1.5 px-2 print:py-0.5 print:px-1 rounded-xl print:rounded-md font-bold font-heading text-sm print:text-xs tabular-nums ${getHeatColor(
                          row.avgRiskPct,
                        )}`}
                      >
                        {row.avgRiskPct != null
                          ? `${toBn(row.avgRiskPct)}%`
                          : "—"}
                      </div>
                    </td>
                    <td className="p-2 print:p-0.5 bg-emerald-50/40 dark:bg-emerald-950/20">
                      <div className="py-1.5 px-2 print:py-0.5 print:px-1 rounded-xl print:rounded-md bg-white/90 dark:bg-slate-900/80 border border-emerald-200/70 dark:border-emerald-800/40 tabular-nums">
                        <div className="text-sm print:text-xs font-heading font-bold text-emerald-800 dark:text-emerald-300">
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
              <tr className="bg-gray-100/90 dark:bg-slate-800 border-t-2 border-gray-300 dark:border-slate-600 text-gray-900 dark:text-slate-100 font-bold">
                <td className="py-2.5 px-3.5 print:py-1 print:px-1.5 text-left print:text-micro">
                  বিদ্যালয় সার্বিক গড়
                </td>
                {matrix.skills.map((st) => {
                  const avg = matrix.schoolTasks[st.key]?.atRiskPct ?? null;
                  return (
                    <td key={st.key} className="p-2 print:p-0.5">
                      <div
                        className={`py-1 px-1.5 print:py-0.5 print:px-1 rounded-lg text-xs print:text-micro tabular-nums ${getHeatColor(avg)}`}
                      >
                        {avg != null ? `${toBn(avg)}%` : "—"}
                      </div>
                    </td>
                  );
                })}
                <td className="p-2 print:p-0.5 bg-gray-200/80 dark:bg-slate-700 text-center font-heading text-sm print:text-xs font-bold tabular-nums">
                  {matrix.overallRiskPct != null
                    ? `${toBn(matrix.overallRiskPct)}%`
                    : "—"}
                </td>
                <td className="p-2 print:p-0.5 bg-emerald-100/80 dark:bg-emerald-950/50 text-center font-heading text-sm print:text-xs font-bold text-emerald-900 dark:text-emerald-200 tabular-nums">
                  {schoolAttendanceSummary.cumulativePct != null
                    ? `${toBn(schoolAttendanceSummary.cumulativePct)}%`
                    : "—"}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Pedagogical Remedial Guidance Card */}
      <div className="glass-card border border-amber-200 dark:border-amber-800/50 bg-amber-50/40 dark:bg-amber-950/20 p-4 print:p-2 rounded-2xl print:rounded-lg">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-xl bg-amber-500 text-white font-bold flex items-center justify-center shrink-0 shadow-sm print:hidden">
            <SparklesIcon size={16} className="text-white" />
          </div>
          <div className="space-y-2.5 print:space-y-1 w-full">
            <div>
              <h2 className="text-sm sm:text-base print:text-xs font-heading font-bold text-amber-950 dark:text-amber-200">
                শিক্ষক পরামর্শ ও রিমিডিয়াল ইন্টারভেনশন অ্যাকশন প্ল্যান
              </h2>
              <p className="text-xs print:text-micro text-amber-800/80 dark:text-amber-300/80 mt-0.5 leading-relaxed">
                হিটম্যাপ অ্যানালিটিক্স থেকে শনাক্তকৃত অগ্রাধিকার দুর্বলতা ও শ্রেণিকক্ষ
                সমাধান:
              </p>
            </div>

            {matrix.vulnerableSkills.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-2.5 print:gap-1.5 pt-0.5">
                {matrix.vulnerableSkills.map((v) => (
                  <div
                    key={`${v.classId}_${v.skillKey}`}
                    className="bg-white/80 dark:bg-slate-900/90 border border-amber-200/80 dark:border-amber-800/40 p-2.5 print:p-1.5 rounded-xl print:rounded-md shadow-xs print:shadow-none"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs print:text-micro font-bold text-gray-900 dark:text-slate-100">
                        {v.className} শ্রেণি • {v.skillLabel}
                      </span>
                      <span className="text-xs print:text-micro font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 print:py-0 rounded-full border border-rose-200 dark:border-rose-800 tabular-nums shrink-0">
                        {toBn(v.atRiskPct)}% ঝুঁকিপূর্ণ
                      </span>
                    </div>
                    <p className="text-xs print:text-micro text-gray-600 dark:text-slate-400 mt-1 print:mt-0.5 leading-relaxed">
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
              <p className="text-xs text-amber-900/80 dark:text-amber-300/80 leading-relaxed">
                {matrix.totalEvaluatedEntries === 0
                  ? "এখনও FLN রুব্রিক নম্বর এন্ট্রি করা হয়নি। FLN ককপিট থেকে নম্বর এন্ট্রি করুন।"
                  : "বর্তমান কাটঅফের নিচে কোনো ঝুঁকিপূর্ণ দক্ষতা পাওয়া যায়নি।"}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Entry Guidance */}
      {!students || students.length === 0 ? (
        <div className="no-print flex items-center gap-3 px-4 py-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/50 rounded-xl mb-4">
          <AlertCircleIcon className="w-4 h-4 text-amber-600 dark:text-amber-400" />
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

      <div className="mt-2 text-xs text-gray-400 text-center print:hidden">
        নম্বর এন্ট্রি করতে{" "}
        <Link to="/app/fln" className="text-bd-green-700 underline">
          FLN ককপিটে যান
        </Link>{" "}
        — সংরক্ষিত রুব্রিক নম্বর স্কিল-গ্যাপ হিটম্যাপ ও রিপোর্ট কার্ডে সঙ্গে সঙ্গে প্রতিফলিত
        হবে।
      </div>
    </div>
  );
}

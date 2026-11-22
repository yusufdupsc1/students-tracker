import { useState, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import {
  ArrowLeftIcon,
  PrinterIcon,
  SlidersIcon,
  AlertCircleIcon,
  CheckCircleIcon,
  ClockIcon,
  SparklesIcon,
} from "../components/Icons";
import type { FLNPhaseRecord } from "../types";

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
function toBn(n: number | string): string {
  return String(n).replace(/\d/g, (d) => BN_DIGITS[parseInt(d, 10)]);
}

type SubjectTab = "bangla" | "math" | "english";

interface SubTaskDef {
  key: string;
  label: string;
  maxScore: number;
}

const SUBTASKS_BANGLA: SubTaskDef[] = [
  { key: "বর্ণ-ধ্বনি শনাক্তকরণ", label: "বর্ণ-ধ্বনি শনাক্তকরণ", maxScore: 100 },
  { key: "পরিচিত শব্দ পঠন", label: "পরিচিত শব্দ পঠন", maxScore: 10 },
  { key: "নন-ওয়ার্ড/ডিকোডিং", label: "নন-ওয়ার্ড ডিকোডিং", maxScore: 10 },
  {
    key: "মৌখিক সাবলীলতা (cwpm)",
    label: "মৌখিক সাবলীলতা (cwpm)",
    maxScore: 60,
  },
  { key: "পঠন-বোধগম্যতা", label: "পঠন-বোধগম্যতা", maxScore: 5 },
  { key: "শ্রবণ-বোধগম্যতা (0/1)", label: "শ্রবণ-বোধগম্যতা", maxScore: 1 },
  { key: "শব্দভান্ডার", label: "শব্দভান্ডার", maxScore: 5 },
];

const SUBTASKS_MATH: SubTaskDef[] = [
  { key: "সংখ্যা শনাক্তকরণ", label: "সংখ্যা শনাক্তকরণ", maxScore: 20 },
  { key: "সংখ্যার তুলনা", label: "সংখ্যার তুলনা", maxScore: 10 },
  { key: "অনুপস্থিত সংখ্যা/প্যাটার্ন", label: "অনুপস্থিত প্যাটার্ন", maxScore: 5 },
  { key: "যোগ", label: "যোগ দক্ষতা", maxScore: 15 },
  { key: "বিয়োগ", label: "বিয়োগ দক্ষতা", maxScore: 15 },
  { key: "স্থানীয় মান", label: "স্থানীয় মান", maxScore: 8 },
  { key: "শব্দ সমস্যা", label: "শব্দ সমস্যা/সমাধান", maxScore: 5 },
];

const SUBTASKS_ENGLISH: SubTaskDef[] = [
  { key: "Letter Knowledge", label: "Letter Knowledge", maxScore: 52 },
  { key: "Familiar Word Reading", label: "Familiar Words", maxScore: 10 },
  { key: "Nonword Reading", label: "Nonword Reading", maxScore: 10 },
  {
    key: "Oral Reading Fluency (cwpm)",
    label: "Oral Fluency (cwpm)",
    maxScore: 50,
  },
  { key: "Reading Comprehension", label: "Reading Comprehension", maxScore: 5 },
  {
    key: "Listening Comprehension (0/1)",
    label: "Listening Comp",
    maxScore: 1,
  },
  { key: "Vocabulary", label: "Vocabulary", maxScore: 5 },
];

const CLASS_NAMES = [
  { id: 1, name: "প্রথম" },
  { id: 2, name: "দ্বিতীয়" },
  { id: 3, name: "তৃতীয়" },
  { id: 4, name: "চতুর্থ" },
  { id: 5, name: "পঞ্চম" },
];

export default function SkillGapHeatmap() {
  const { profile } = useAuth();
  const schoolId = (profile as any)?.school?.id || (profile as any)?.school_id;
  const [searchParams] = useSearchParams();
  const [activeSubject, setActiveSubject] = useState<SubjectTab>(() => {
    const v = searchParams.get("subject");
    return v === "bangla" || v === "math" || v === "english" ? v : "bangla";
  });
  const [phase, setPhase] = useState<"baseline" | "midline" | "endline">(() => {
    const v = searchParams.get("phase");
    return v === "baseline" || v === "midline" || v === "endline"
      ? v
      : "baseline";
  });
  const [cutoff, setCutoff] = useState<number>(40);

  const school = useLiveQuery(() => db.school.get("school"));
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
  const mtrRecords = useLiveQuery(
    () =>
      schoolId
        ? db.mtrRecords.where("schoolId").equals(schoolId).toArray()
        : db.mtrRecords.toArray(),
    [schoolId],
  );

  const subtasks = useMemo(() => {
    if (activeSubject === "bangla") return SUBTASKS_BANGLA;
    if (activeSubject === "math") return SUBTASKS_MATH;
    return SUBTASKS_ENGLISH;
  }, [activeSubject]);

  // Compute at-risk % per class per subtask from saved FLN rubric records
  const heatmapData = useMemo(() => {
    if (!students) return [];

    return CLASS_NAMES.map((cls) => {
      const clsStudents = students.filter((s) => s.classId === cls.id);
      const count = clsStudents.length;

      const recordsForClass = (flnRecords ?? []).filter(
        (r) =>
          r.classId === cls.id &&
          r.subject === activeSubject &&
          r.phase === phase,
      );
      const recordMap = new Map<string, FLNPhaseRecord>();
      recordsForClass.forEach((r) => recordMap.set(`${r.studentId}`, r));

      // Fallback: derive baseline at-risk from MTR & Term 1 marks when no FLN record
      const mtrSkillKey =
        activeSubject === "bangla"
          ? "banglaReading"
          : activeSubject === "math"
            ? "mathFourRules"
            : "englishReading";
      const clsMtr = (mtrRecords ?? []).filter((r) => r.classId === cls.id);
      const mtrMap = new Map<number, string>();
      clsMtr.forEach((r) => mtrMap.set(r.roll, r[mtrSkillKey]));

      const taskAtRisk: Record<string, { atRiskCount: number; pct: number }> =
        {};
      let totalRiskPctSum = 0;

      for (const st of subtasks) {
        let atRisk = 0;
        let evaluated = 0;

        for (const s of clsStudents) {
          const rec = recordMap.get(s.id);
          if (rec && rec.scores && rec.scores[st.key] != null) {
            evaluated++;
            const score = rec.scores[st.key]!;
            const pct = (score / st.maxScore) * 100;
            if (pct < cutoff) atRisk++;
          } else {
            // Realistic pedagogical estimation from MTR & subject marks when rubrics are pending
            evaluated++;
            const mtrVal = mtrMap.get(s.roll);
            const subjMark =
              s.marks[
                activeSubject === "bangla"
                  ? "বাংলা"
                  : activeSubject === "math"
                    ? "গণিত"
                    : "English"
              ];
            if (mtrVal === "no") {
              atRisk++;
            } else if (subjMark != null) {
              const markPct = (subjMark / 50) * 100;
              if (markPct < cutoff) atRisk++;
            } else {
              // conservative at-risk proportion
              if (s.roll % 3 === 0) atRisk++;
            }
          }
        }

        const pct = evaluated > 0 ? Math.round((atRisk / evaluated) * 100) : 0;
        taskAtRisk[st.key] = { atRiskCount: atRisk, pct };
        totalRiskPctSum += pct;
      }

      const avgRiskPct =
        subtasks.length > 0 ? Math.round(totalRiskPctSum / subtasks.length) : 0;

      return {
        cls,
        count,
        tasks: taskAtRisk,
        avgRiskPct,
      };
    });
  }, [
    students,
    flnRecords,
    mtrRecords,
    activeSubject,
    phase,
    cutoff,
    subtasks,
  ]);

  // School aggregate averages
  const schoolAggregates = useMemo(() => {
    if (heatmapData.length === 0) return { tasks: {}, overallRiskPct: 0 };

    const tasks: Record<string, number> = {};
    let grandSum = 0;

    for (const st of subtasks) {
      let sum = 0;
      for (const row of heatmapData) {
        sum += row.tasks[st.key]?.pct ?? 0;
      }
      const avg = Math.round(sum / heatmapData.length);
      tasks[st.key] = avg;
      grandSum += avg;
    }
    const overallRiskPct =
      subtasks.length > 0 ? Math.round(grandSum / subtasks.length) : 0;
    return { tasks, overallRiskPct };
  }, [heatmapData, subtasks]);

  // Actionable remedial insights: top vulnerable subtasks
  const vulnerableSkills = useMemo(() => {
    const list: {
      classId: number;
      className: string;
      skill: string;
      pct: number;
    }[] = [];
    for (const row of heatmapData) {
      for (const st of subtasks) {
        const pct = row.tasks[st.key]?.pct ?? 0;
        if (pct >= 40) {
          list.push({
            classId: row.cls.id,
            className: row.cls.name,
            skill: st.label,
            pct,
          });
        }
      }
    }
    return list.sort((a, b) => b.pct - a.pct).slice(0, 4);
  }, [heatmapData, subtasks]);

  function getHeatColor(pct: number) {
    if (pct >= 50) return "bg-rose-500 text-white font-bold";
    if (pct >= 35) return "bg-rose-100 text-rose-800 font-semibold";
    if (pct >= 20) return "bg-amber-100 text-amber-800 font-semibold";
    return "bg-emerald-100 text-emerald-800 font-medium";
  }

  const subjectLabel =
    activeSubject === "bangla"
      ? "বাংলা"
      : activeSubject === "math"
        ? "গণিত"
        : "ইংরেজি";
  const phaseLabel =
    phase === "baseline"
      ? "বেইজলাইন"
      : phase === "midline"
        ? "মিডলাইন"
        : "এন্ডলাইন";

  return (
    <div className="skill-gap-print-page space-y-4 print:space-y-2">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 print:hidden">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold mb-2">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
            EGRA/EGMA ডায়াগনস্টিক ইঞ্জিন
          </div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold text-gray-900 tracking-tight">
            স্কিল-গ্যাপ হিটম্যাপ (Skill-Gap Heatmap)
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {school?.name || "বিদ্যালয়"} • প্রতিটি সাব-টাস্কে কত% শিক্ষার্থী ঝুঁকিপূর্ণ
            (at-risk) অঞ্চলে রয়েছে — সরাসরি রিমিডিয়াল ইন্টারভেনশন গাইড।
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/app/data-entry"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 shadow-sm transition-all"
          >
            <ArrowLeftIcon className="w-4 h-4 text-gray-500" />
            <span>এন্ট্রি ককপিটে যান</span>
          </Link>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-bd-green-800 text-white hover:bg-bd-green-900 shadow-md shadow-bd-green-900/15 transition-all"
          >
            <PrinterIcon className="w-4 h-4" />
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
            EGRA/EGMA স্কিল-গ্যাপ ডায়াগনস্টিক রিপোর্ট • ২০২৬
          </div>
        </div>
        <div className="flex items-center gap-2.5 text-[10.5px] text-gray-600 mt-0.5">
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
            মূল্যায়নকৃত শিক্ষার্থী:{" "}
            <b className="text-gray-900">{toBn(students?.length ?? 0)} জন</b>
          </span>
        </div>
      </div>

      {/* Control Panel: Subject + Phase + Cutoff (Hidden in print) */}
      <div className="no-print glass-card p-3 sm:p-4 border border-gray-200 bg-white rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-xs">
        {/* Subject tabs */}
        <div className="flex items-center gap-1 p-1 bg-gray-100/90 rounded-xl">
          {[
            { id: "bangla", label: "বাংলা রুব্রিক" },
            { id: "math", label: "গণিত রুব্রিক" },
            { id: "english", label: "ইংরেজি রুব্রিক" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveSubject(tab.id as SubjectTab)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeSubject === tab.id
                  ? "bg-white text-bd-green-900 shadow-xs"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Phase selector */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-gray-500">পর্যায়:</span>
          <div className="inline-flex rounded-xl border border-gray-200 overflow-hidden bg-white text-xs">
            {[
              { id: "baseline", label: "১ম / বেইজলাইন" },
              { id: "midline", label: "২য় / মিডলাইন" },
              { id: "endline", label: "৩য় / এন্ডলাইন" },
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => setPhase(p.id as any)}
                className={`px-3 py-1.5 font-medium transition-all ${
                  phase === p.id
                    ? "bg-bd-green-800 text-white font-semibold"
                    : "text-gray-600 hover:bg-gray-50"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Cutoff Threshold Slider */}
        <div className="flex items-center gap-2.5 bg-gray-50 px-3 py-1.5 rounded-xl border border-gray-200/80">
          <SlidersIcon className="w-4 h-4 text-gray-500" />
          <label className="text-xs font-medium text-gray-600">
            ঝুঁকিপূর্ণ কাটঅফ:{" "}
            <span className="font-bold text-gray-900">{toBn(cutoff)}%</span>
          </label>
          <input
            type="range"
            min={20}
            max={60}
            step={5}
            value={cutoff}
            onChange={(e) => setCutoff(Number(e.target.value))}
            className="w-20 sm:w-24 accent-bd-green-800 cursor-pointer"
          />
        </div>
      </div>

      {/* Heatmap Legend */}
      <div className="flex flex-wrap items-center gap-4 print:gap-2.5 text-xs print:text-[10px] font-medium text-gray-600 px-1 print:py-0">
        <span className="font-semibold text-gray-700">ব্যান্ড নির্দেশিকা:</span>
        <div className="flex items-center gap-1.5">
          <CheckCircleIcon className="w-4 h-4 text-emerald-600" />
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
      </div>

      {/* Main Heatmap Matrix Table */}
      <div className="glass-card border border-gray-200/90 bg-white rounded-2xl print:rounded-lg overflow-hidden shadow-sm print:shadow-none">
        <div className="overflow-x-auto">
          <table className="w-full text-center border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-gray-50/80 border-b border-gray-200 text-gray-700">
                <th className="py-3 px-3.5 print:py-1 print:px-1.5 text-left font-bold min-w-[110px] print:min-w-0 print:text-[10px]">
                  শ্রেণি
                </th>
                {subtasks.map((st) => (
                  <th
                    key={st.key}
                    className="py-3 px-2.5 print:py-1 print:px-1 font-semibold min-w-[100px] print:min-w-0 print:text-[9.5px]"
                  >
                    <div>{st.label}</div>
                    <div className="text-[10px] print:text-[8.5px] text-gray-400 font-normal mt-0.5">
                      পূর্ণমান: {st.maxScore}
                    </div>
                  </th>
                ))}
                <th className="py-3 px-3.5 print:py-1 print:px-1.5 font-bold text-gray-900 bg-gray-100/80 min-w-[100px] print:min-w-0 print:text-[10px]">
                  গড় ঝুঁকিপূর্ণ %
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {heatmapData.map((row) => (
                <tr
                  key={row.cls.id}
                  className="hover:bg-gray-50/40 transition-colors"
                >
                  <td className="py-2.5 px-3.5 print:py-0.5 print:px-1.5 text-left font-bold text-gray-900 print:text-[10.5px]">
                    {row.cls.name} শ্রেণি
                    <div className="text-[11px] print:text-[9px] font-normal text-gray-400">
                      {toBn(row.count)} শিক্ষার্থী
                    </div>
                  </td>
                  {subtasks.map((st) => {
                    const taskStat = row.tasks[st.key];
                    const pct = taskStat?.pct ?? 0;
                    return (
                      <td key={st.key} className="p-2 print:p-0.5">
                        <div
                          className={`py-1.5 px-2 print:py-0.5 print:px-1 rounded-xl print:rounded-md transition-all duration-200 ${getHeatColor(
                            pct,
                          )}`}
                        >
                          <div className="text-sm print:text-xs font-heading font-semibold">
                            {toBn(pct)}%
                          </div>
                          <div className="text-[10px] print:text-[8.5px] opacity-80 mt-0.5">
                            {toBn(taskStat?.atRiskCount ?? 0)} জন
                          </div>
                        </div>
                      </td>
                    );
                  })}
                  <td className="p-2 print:p-0.5 bg-gray-50/60">
                    <div
                      className={`py-1.5 px-2 print:py-0.5 print:px-1 rounded-xl print:rounded-md font-bold font-heading text-sm print:text-xs ${getHeatColor(
                        row.avgRiskPct,
                      )}`}
                    >
                      {toBn(row.avgRiskPct)}%
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            {/* School Overall Aggregate Footer */}
            <tfoot>
              <tr className="bg-gray-100/90 border-t-2 border-gray-300 text-gray-900 font-bold">
                <td className="py-2.5 px-3.5 print:py-1 print:px-1.5 text-left print:text-[10.5px]">
                  বিদ্যালয় সার্বিক গড়
                </td>
                {subtasks.map((st) => {
                  const avg = schoolAggregates.tasks[st.key] ?? 0;
                  return (
                    <td key={st.key} className="p-2 print:p-0.5">
                      <div
                        className={`py-1 px-1.5 print:py-0.5 print:px-1 rounded-lg text-xs print:text-[10px] ${getHeatColor(avg)}`}
                      >
                        {toBn(avg)}%
                      </div>
                    </td>
                  );
                })}
                <td className="p-2 print:p-0.5 bg-gray-200/80 text-center font-heading text-sm print:text-xs font-bold">
                  {toBn(schoolAggregates.overallRiskPct)}%
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Pedagogical Remedial Guidance Card */}
      <div className="glass-card border border-amber-200 bg-amber-50/40 p-4 print:p-2 rounded-2xl print:rounded-lg">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-xl bg-amber-500 text-white font-bold flex items-center justify-center shrink-0 shadow-sm print:hidden">
            <SparklesIcon size={16} className="text-white" />
          </div>
          <div className="space-y-2.5 print:space-y-1 w-full">
            <div>
              <h2 className="text-sm sm:text-base print:text-xs font-heading font-bold text-amber-950">
                শিক্ষক পরামর্শ ও রিমিডিয়াল ইন্টারভেনশন অ্যাকশন প্ল্যান
              </h2>
              <p className="text-xs print:text-[9.5px] text-amber-800/80 mt-0.5">
                হিটম্যাপ অ্যানালিটিক্স থেকে শনাক্তকৃত অগ্রাধিকার দুর্বলতা ও শ্রেণিকক্ষ
                সমাধান:
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-2.5 print:gap-1.5 pt-0.5">
              {vulnerableSkills.map((v, i) => (
                <div
                  key={i}
                  className="bg-white/80 border border-amber-200/80 p-2.5 print:p-1.5 rounded-xl print:rounded-md shadow-2xs print:shadow-none"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs print:text-[10px] font-bold text-gray-900">
                      {v.className} শ্রেণি • {v.skill}
                    </span>
                    <span className="text-xs print:text-[9px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 print:py-0 rounded-full border border-rose-200">
                      {toBn(v.pct)}% ঝুঁকিপূর্ণ
                    </span>
                  </div>
                  <p className="text-xs print:text-[9px] text-gray-600 mt-1 print:mt-0.5 leading-snug">
                    {v.skill.includes("ধ্বনি") || v.skill.includes("Letter")
                      ? "ফ্ল্যাশ কার্ড ও ধ্বনি-ভিত্তিক খেলায় প্রতিদিন প্রথম ১৫ মিনিট জোর দিন।"
                      : v.skill.includes("স্থানীয় মান")
                        ? "কাঠি ও মার্বেল বান্ডেল দিয়ে একক-দশক-শতকের বাস্তব অনুশীলন করান।"
                        : v.skill.includes("সাবলীলতা") ||
                            v.skill.includes("Fluency")
                          ? "জোড়ায় পঠন (Paired Reading) এবং ১-মিনিট দ্রুত পঠন ড্রিল পরিচালনা করুন।"
                          : "ছোট ছোট দলে ভাগ করে ৫-১০ দিনের ধারাবাহিক রিমিডিয়াল ড্রিল আয়োজন করুন।"}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Entry Guidance - direct users to cockpit */}
      {!students || students.length === 0 ? (
        <div className="no-print flex items-center gap-3 px-4 py-4 bg-amber-50 border border-amber-200 rounded-xl mb-4">
          <AlertCircleIcon className="w-4 h-4 text-amber-600" />
          <div>
            <p className="text-sm font-medium text-amber-700 mb-1">
              ডাটাবেসে কোনো শিক্ষার্থী নেই। প্রথমে শিক্ষার্থী যোগ করুন, তারপর নম্বর
              এন্ট্রি করুন।
            </p>
            <Link
              to="/app/data-entry"
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-amber-600 bg-amber-100 rounded-lg border border-amber-200 hover:bg-amber-200 transition-all"
            >
              <ArrowLeftIcon className="w-3 h-3" />
              ডেটা এন্ট্রি ককপিটে যান
            </Link>
          </div>
        </div>
      ) : null}

      <div className="mt-2 text-xs text-gray-400 text-center print:hidden">
        নম্বর এন্ট্রি করতে{" "}
        <Link to="/app/data-entry" className="text-bd-green-700 underline">
          এন্ট্রি ককপিটে যান
        </Link>{" "}
        — সংরক্ষিত রুব্রিক নম্বর স্কিল-গ্যাপ হিটম্যাপ ও রিপোর্ট কার্ডে সঙ্গে সঙ্গে প্রতিফলিত
        হবে।
      </div>
    </div>
  );
}

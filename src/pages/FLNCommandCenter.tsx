import { useState, useMemo, useEffect } from "react";
import { Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import { getFLSkills, type FLNPhase, type FLNSubject } from "../lib/flnSkills";
import { SCHOOL_ID } from "../lib/schoolScope";
import { FLN10SkillEntryPanel } from "../components/FLN10SkillEntryPanel";
import { SkillGapHeatmapSection } from "../components/SkillGapHeatmapSection";
import {
  AppLogoMark,
  SparklesIcon,
  SkillGapIcon,
  EditIcon,
} from "../components/Icons";
import type { Student } from "../types";

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
function toBn(n: number | string): string {
  return String(n).replace(/\d/g, (d) => BN_DIGITS[parseInt(d, 10)] ?? d);
}

const SUBJECT_LABELS: Record<FLNSubject, string> = {
  bangla: "বাংলা",
  math: "গণিত",
  english: "ইংরেজি",
};

const PHASE_LABELS: Record<FLNPhase, string> = {
  baseline: "বেইজলাইন",
  midline: "মিডলাইন",
  endline: "এন্ডলাইন",
};

function LiveClock() {
  const [time, setTime] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const timeStr = time.toLocaleTimeString("bn-BD", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  return (
    <span className="font-mono tabular-nums text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200">
      {toBn(timeStr)}
    </span>
  );
}

export default function FLNCommandCenter() {
  const { profile } = useAuth();
  const schoolId = profile?.school?.id || profile?.school_id || SCHOOL_ID;
  const [flnClassId, setFlnClassId] = useState<number>(1);
  const [flnSubject, setFlnSubject] = useState<FLNSubject>("bangla");
  const [flnPhase, setFlnPhase] = useState<FLNPhase>("baseline");
  const [selectedSkillKeys, setSelectedSkillKeys] = useState<string[]>(() =>
    getFLSkills("bangla").map((s) => s.key),
  );

  const students = useLiveQuery(
    () =>
      schoolId
        ? db.students.where("schoolId").equals(schoolId).toArray()
        : db.students.toArray(),
    [schoolId],
  );
  const classes = useLiveQuery(
    () =>
      schoolId
        ? db.classes.where("schoolId").equals(schoolId).toArray()
        : db.classes.toArray(),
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
  const school = useLiveQuery(() => db.school.get("school"));

  const studentListByClass = useMemo(() => {
    const map = new Map<number, Student[]>();
    for (const s of students ?? []) {
      const arr = map.get(s.classId);
      if (arr) arr.push(s);
      else map.set(s.classId, [s]);
    }
    return map;
  }, [students]);

  const activeClasses = useMemo(() => {
    const list = (classes ?? []).filter(
      (c) => (studentListByClass.get(c.id)?.length ?? 0) > 0,
    );
    return list.length > 0 ? list : (classes ?? []);
  }, [classes, studentListByClass]);

  useEffect(() => {
    if (
      activeClasses.length > 0 &&
      !activeClasses.some((c) => c.id === flnClassId)
    ) {
      setFlnClassId(activeClasses[0]!.id);
    }
  }, [activeClasses, flnClassId]);

  function handleFlnSubjectChange(nextSubject: FLNSubject) {
    setFlnSubject(nextSubject);
    setSelectedSkillKeys(getFLSkills(nextSubject).map((s) => s.key));
  }

  const subjectSkills = useMemo(() => getFLSkills(flnSubject), [flnSubject]);

  // Pure FLN metrics derived strictly from db.flnPhases for active subject & phase
  const flnSummary = useMemo(() => {
    const list = students ?? [];
    const activeSkills = subjectSkills.filter((sk) =>
      selectedSkillKeys.includes(sk.key),
    );
    const skillsToMeasure =
      activeSkills.length > 0 ? activeSkills : subjectSkills;
    const recordMap = new Map<string, Record<string, number | null>>();
    for (const r of flnRecords ?? []) {
      if (r.subject === flnSubject && r.phase === flnPhase && r.scores) {
        recordMap.set(r.studentId, r.scores);
      }
    }

    let evaluatedCount = 0;
    let remedialCount = 0;
    let totalPctSum = 0;

    for (const s of list) {
      const scores = recordMap.get(s.id);
      if (!scores) continue;
      let earned = 0;
      let max = 0;
      let hasAny = false;
      for (const sk of skillsToMeasure) {
        const val = scores[sk.key];
        if (typeof val === "number" && !Number.isNaN(val)) {
          earned += val;
          max += sk.maxScore;
          hasAny = true;
        }
      }
      if (!hasAny || max === 0) continue;
      evaluatedCount++;
      const pct = (earned / max) * 100;
      totalPctSum += pct;
      if (pct < 40) remedialCount++;
    }

    return {
      totalStudents: list.length,
      evaluatedCount,
      pendingCount: Math.max(0, list.length - evaluatedCount),
      remedialCount,
      avgMasteryPct: evaluatedCount > 0 ? totalPctSum / evaluatedCount : null,
    };
  }, [
    students,
    flnRecords,
    flnSubject,
    flnPhase,
    subjectSkills,
    selectedSkillKeys,
  ]);

  // Per-class FLN phase completion tracker for active subject
  const classPhaseProgress = useMemo(() => {
    const byKey = new Map<string, Set<string>>();
    for (const r of flnRecords ?? []) {
      if (r.subject !== flnSubject || !r.scores) continue;
      const hasScore = Object.values(r.scores).some(
        (v) => typeof v === "number" && !Number.isNaN(v),
      );
      if (!hasScore) continue;
      const set = byKey.get(r.phase) ?? new Set<string>();
      set.add(r.studentId);
      byKey.set(r.phase, set);
    }

    return activeClasses.map((cls) => {
      const roster = studentListByClass.get(cls.id) ?? [];
      const countForPhase = (phase: FLNPhase) => {
        const set = byKey.get(phase);
        if (!set) return 0;
        let c = 0;
        for (const s of roster) if (set.has(s.id)) c++;
        return c;
      };
      return {
        id: cls.id,
        name: cls.name,
        total: roster.length,
        baseline: countForPhase("baseline"),
        midline: countForPhase("midline"),
        endline: countForPhase("endline"),
      };
    });
  }, [activeClasses, studentListByClass, flnRecords, flnSubject]);

  return (
    <div className="space-y-6 xl:space-y-8">
      {/* FLN Cockpit Hero Header */}
      <div className="rounded-2xl xl:rounded-3xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-4 sm:p-5 xl:p-7 shadow-sm overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-2 min-w-0">
              <AppLogoMark size={30} />
              <p className="font-heading font-semibold text-xs sm:text-sm text-emerald-800 dark:text-emerald-300 truncate">
                {school?.name || "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়"}
              </p>
            </div>
            <h2
              lang="en"
              className="text-micro sm:text-xs font-heading font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-1 leading-relaxed break-words"
            >
              FLN COCKPIT • FOUNDATIONAL LITERACY &amp; NUMERACY
            </h2>
            <h1 className="text-xl sm:text-2xl xl:text-3xl font-heading font-extrabold text-slate-900 dark:text-slate-100 leading-snug break-words">
              FLN ককপিট — মৌলিক সাক্ষরতা ও সংখ্যাজ্ঞান পর্যবেক্ষণ কেন্দ্র
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-medium">
                শিক্ষাবর্ষ{" "}
                {toBn(school?.academicYear || new Date().getFullYear())}
              </span>
              <span aria-hidden="true" className="hidden lg:inline">
                •
              </span>
              <span>১০-দক্ষতা বেইজলাইন, মিডলাইন ও এন্ডলাইন মনিটরিং</span>
            </p>
          </div>

          <div className="flex flex-wrap items-stretch gap-2 w-full lg:w-auto lg:shrink-0 max-w-full">
            <div className="flex-1 lg:flex-initial min-w-fit inline-flex items-center justify-center gap-2 px-3 py-1.5 min-h-[36px] rounded-xl bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300 text-xs font-medium shadow-xs max-w-full">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span className="truncate">FLN রুব্রিক লাইভ</span>
            </div>
            <div className="flex-1 lg:flex-initial min-w-fit text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center gap-1.5 whitespace-nowrap select-none shadow-xs">
              <span className="text-slate-600 dark:text-slate-300 text-xs font-normal">
                সময়:
              </span>
              <LiveClock />
            </div>
          </div>
        </div>
      </div>

      {/* FLN-Specific 4-Card Summary Strip */}
      <section
        aria-label="FLN দক্ষতা সারসংক্ষেপ"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
      >
        <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            FLN মূল্যায়িত ({SUBJECT_LABELS[flnSubject]})
          </p>
          <p className="mt-1.5 text-2xl font-heading font-extrabold text-bd-green-900 dark:text-emerald-300 tabular-nums">
            {toBn(flnSummary.evaluatedCount)}/{toBn(flnSummary.totalStudents)}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 font-medium">
            {PHASE_LABELS[flnPhase]} • বাকি {toBn(flnSummary.pendingCount)} জন
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            গড় FLN দক্ষতা অর্জন
          </p>
          <p className="mt-1.5 text-2xl font-heading font-extrabold text-slate-900 dark:text-slate-100 tabular-nums">
            {flnSummary.avgMasteryPct != null
              ? `${toBn(flnSummary.avgMasteryPct.toFixed(1))}%`
              : "—"}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 font-medium">
            নির্বাচিত {toBn(selectedSkillKeys.length)}/
            {toBn(subjectSkills.length)} দক্ষতা
          </p>
        </div>

        <div className="rounded-2xl border border-rose-200/80 dark:border-rose-900/50 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
            FLN রিমিডিয়াল ঝুঁকি (&lt;৪০%)
          </p>
          <p className="mt-1.5 text-2xl font-heading font-extrabold text-rose-700 dark:text-rose-300 tabular-nums">
            {toBn(flnSummary.remedialCount)} জন
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 font-medium">
            তাৎক্ষণিক সহায়তার প্রয়োজন
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-4 shadow-xs flex flex-col justify-between gap-2.5">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            দ্রুত FLN টুলস
          </p>
          <div className="flex flex-wrap items-stretch gap-1.5">
            <Link
              to={`/app/fln-entry?classId=${flnClassId}&subject=${flnSubject}&phase=${flnPhase}`}
              className="flex-1 min-w-fit inline-flex items-center justify-center gap-1 px-2.5 py-2 min-h-[34px] rounded-lg bg-bd-green-50 dark:bg-emerald-950/50 text-bd-green-800 dark:text-emerald-300 text-xs font-semibold hover:bg-bd-green-100 transition-colors whitespace-nowrap"
            >
              <EditIcon size={12} className="shrink-0" />
              <span>রুব্রিক এন্ট্রি</span>
            </Link>
            <Link
              to={`/app/skill-gap?subject=${flnSubject}&phase=${flnPhase}`}
              className="flex-1 min-w-fit inline-flex items-center justify-center gap-1 px-2.5 py-2 min-h-[34px] rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              <SkillGapIcon size={12} className="shrink-0" />
              <span>পূর্ণ হিটম্যাপ</span>
            </Link>
          </div>
        </div>
      </section>

      {/* FLN 10-Skill Direct Data Entry Panel */}
      <FLN10SkillEntryPanel
        classId={flnClassId}
        onClassChange={setFlnClassId}
        subject={flnSubject}
        onSubjectChange={handleFlnSubjectChange}
        phase={flnPhase}
        onPhaseChange={setFlnPhase}
        selectedSkillKeys={selectedSkillKeys}
        onSelectedSkillKeysChange={setSelectedSkillKeys}
        classes={activeClasses}
        students={students ?? []}
        flnRecords={flnRecords ?? []}
        schoolId={schoolId}
      />

      {/* Live FLN 10-Skill Gap Heatmap (auto-updates from FLN entries & attendance) */}
      <SkillGapHeatmapSection
        students={students ?? []}
        flnRecords={flnRecords ?? []}
        classes={activeClasses}
        attendanceRecords={attendanceRecords ?? []}
        subject={flnSubject}
        onSubjectChange={handleFlnSubjectChange}
        phase={flnPhase}
        onPhaseChange={setFlnPhase}
        selectedSkillKeys={selectedSkillKeys}
      />

      {/* Class-wise FLN Phase Progress Matrix */}
      <section
        aria-label="শ্রেণিভিত্তিক FLN পর্যায় অগ্রগতি"
        className="rounded-2xl xl:rounded-3xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-4 sm:p-5 xl:p-6 shadow-sm space-y-4 overflow-hidden"
      >
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-900/30 text-bd-green-800 dark:text-emerald-300 flex items-center justify-center border border-emerald-100 dark:border-emerald-900/50 shrink-0 mt-0.5">
              <SparklesIcon size={16} />
            </span>
            <div className="min-w-0">
              <h3 className="font-heading font-bold text-sm sm:text-base text-slate-900 dark:text-slate-100 leading-snug break-words">
                শ্রেণিভিত্তিক FLN পর্যায় অগ্রগতি ({SUBJECT_LABELS[flnSubject]})
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed mt-0.5 break-words">
                বেইজলাইন, মিডলাইন ও এন্ডলাইন রুব্রিক এন্ট্রির সম্পূর্ণ অবস্থা
              </p>
            </div>
          </div>
          <Link
            to="/app/mtr"
            className="w-full xl:w-auto inline-flex items-center justify-center text-xs font-semibold px-3.5 py-2 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shrink-0 whitespace-nowrap"
          >
            MTR ও Progress ট্র্যাকিং →
          </Link>
        </div>

        <div className="space-y-2.5">
          {classPhaseProgress.map((row) => (
            <button
              key={row.id}
              type="button"
              onClick={() => setFlnClassId(row.id)}
              className={`w-full text-left flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 rounded-xl border px-3.5 sm:px-4 py-3 transition-all ${
                flnClassId === row.id
                  ? "border-bd-green-500 bg-emerald-50/50 dark:bg-emerald-950/30 shadow-xs"
                  : "border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-800/30 hover:bg-slate-50 dark:hover:bg-slate-800/60"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-bd-green-800 text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {toBn(row.id)}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {row.name} শ্রেণি
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    মোট {toBn(row.total)} জন শিক্ষার্থী
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 xl:inline-flex items-stretch gap-1.5 sm:gap-2 w-full xl:w-auto text-micro sm:text-xs font-semibold tabular-nums">
                <span className="px-1.5 sm:px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center text-center leading-snug">
                  বেইজলাইন {toBn(row.baseline)}/{toBn(row.total)}
                </span>
                <span className="px-1.5 sm:px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center text-center leading-snug">
                  মিডলাইন {toBn(row.midline)}/{toBn(row.total)}
                </span>
                <span className="px-1.5 sm:px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center text-center leading-snug">
                  এন্ডলাইন {toBn(row.endline)}/{toBn(row.total)}
                </span>
              </div>
            </button>
          ))}
          {classPhaseProgress.length === 0 && (
            <p className="text-sm text-slate-600 dark:text-slate-400">
              কোনো সক্রিয় শ্রেণি নেই
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

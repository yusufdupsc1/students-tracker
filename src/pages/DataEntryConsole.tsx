import { useMemo, useState, useRef, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import { getActiveSubjects } from "../lib/calculations";
import { getFLSkills, type FLNSubject, type FLNPhase } from "../lib/flnSkills";
import type { ClassConfig, TermKey } from "../types";
import { toBn } from "../lib/numerals";
import {
  CheckCircleIcon,
  ClockIcon,
  AlertCircleIcon,
  ArrowRightIcon,
  ProgressIcon,
  SkillGapIcon,
  RosterIcon,
  DataEntryIcon,
  FilterIcon,
  KeyboardIcon,
} from "../components/Icons";

type SubjectTab = "bangla" | "math" | "english";

function subtasksFor(subject: SubjectTab) {
  return getFLSkills(subject as FLNSubject);
}

interface EntryTask {
  id: string;
  title: string;
  category: "academic" | "fln";
  term?: TermKey;
  phase?: FLNPhase;
  sheetName: string;
  percent: number;
  status: "completed" | "in_progress" | "not_started";
  actionUrl: string;
  incompleteCount: number;
}

export default function DataEntryConsole() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const schoolId = profile?.school?.id || profile?.school_id;
  const [filter, setFilter] = useState<
    "all" | "in_progress" | "not_started" | "completed" | "incomplete"
  >("all");
  const [focusedTaskIndex, setFocusedTaskIndex] = useState<{
    classIdx: number;
    taskIdx: number;
  } | null>(null);
  const taskRowsRef = useRef<Record<string, HTMLTableRowElement>>({});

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
  const flnPhases = useLiveQuery(
    () =>
      schoolId
        ? db.flnPhases.where("schoolId").equals(schoolId).toArray()
        : db.flnPhases.toArray(),
    [schoolId],
  );

  const classTasks = useMemo(() => {
    if (!classes || !students) return [];

    const result: {
      cls: ClassConfig;
      tasks: EntryTask[];
      overallPct: number;
    }[] = [];

    for (const cls of classes.filter((c) => c.id <= 5)) {
      const clsStudents = students.filter((s) => s.classId === cls.id);
      const activeSubjs = getActiveSubjects(cls);
      const totalExpectedMarks = clsStudents.length * activeSubjs.length;

      const computeAcademicTerm = (
        term: TermKey,
        title: string,
        sheet: string,
      ): EntryTask => {
        if (totalExpectedMarks === 0) {
          return {
            id: `acad_${cls.id}_${term}`,
            title,
            category: "academic",
            term,
            sheetName: sheet,
            percent: 0,
            status: "not_started",
            actionUrl: `/app/roster?classId=${cls.id}&term=${term}`,
            incompleteCount: clsStudents.length * activeSubjs.length,
          };
        }
        let enteredCount = 0;
        let incompleteCount = 0;
        for (const s of clsStudents) {
          const marks =
            term === "term1"
              ? (s.termMarks?.term1 ?? s.marks ?? {})
              : term === "term2"
                ? (s.termMarks?.term2 ?? {})
                : (s.termMarks?.term3 ?? {});

          for (const sb of activeSubjs) {
            if (marks[sb.name] != null) enteredCount++;
            else incompleteCount++;
          }
        }
        const pct = Math.round((enteredCount / totalExpectedMarks) * 100);
        const status =
          pct >= 100 ? "completed" : pct > 0 ? "in_progress" : "not_started";
        return {
          id: `acad_${cls.id}_${term}`,
          title,
          category: "academic",
          term,
          sheetName: sheet,
          percent: pct,
          status,
          actionUrl: `/app/roster?classId=${cls.id}&term=${term}`,
          incompleteCount,
        };
      };

      const computeFlntask = (
        phase: FLNPhase,
        title: string,
        subject: SubjectTab,
        sheet: string,
      ): EntryTask => {
        const clsFlN = (flnPhases ?? []).filter(
          (r) =>
            r.classId === cls.id &&
            r.subject === subject &&
            (r.phase === phase || (!r.phase && phase === "baseline")),
        );
        let assessed = 0;
        const subtaskCount = subtasksFor(subject).length;
        const expectedSkills = clsStudents.length * subtaskCount;
        if (expectedSkills === 0) {
          return {
            id: `fln_${cls.id}_${phase}_${subject}`,
            title,
            category: "fln",
            phase,
            sheetName: sheet,
            percent: 0,
            status: "not_started",
            actionUrl: `/app/fln-entry?classId=${cls.id}&subject=${subject}&phase=${phase}`,
            incompleteCount: expectedSkills,
          };
        }
        for (const r of clsFlN) {
          const scores = r.scores ?? {};
          for (const st of subtasksFor(subject)) {
            if (scores[st.key] != null) assessed++;
          }
        }
        const pct = Math.round((assessed / expectedSkills) * 100);
        const status =
          pct >= 100 ? "completed" : pct > 0 ? "in_progress" : "not_started";
        return {
          id: `fln_${cls.id}_${phase}_${subject}`,
          title,
          category: "fln",
          phase,
          sheetName: sheet,
          percent: pct,
          status,
          actionUrl: `/app/fln-entry?classId=${cls.id}&subject=${subject}&phase=${phase}`,
          incompleteCount: expectedSkills - assessed,
        };
      };

      const tasks: EntryTask[] = [
        computeAcademicTerm("term1", "একাডেমিক ১ম প্রান্তিক মূল্যায়ন", cls.name),
        computeAcademicTerm(
          "term2",
          "একাডেমিক ২য় প্রান্তিক মূল্যায়ন",
          `২য় ${cls.name}`,
        ),
        computeAcademicTerm(
          "term3",
          "একাডেমিক ৩য় প্রান্তিক মূল্যায়ন",
          `৩য় ${cls.name}`,
        ),
        computeFlntask(
          "baseline",
          "FLN রুব্রিক: বেইজলাইন — বাংলা",
          "bangla",
          `বাংলা রুব্রিক বেইজলাইন ${cls.name}`,
        ),
        computeFlntask(
          "midline",
          "FLN রুব্রিক: মিডলাইন — বাংলা",
          "bangla",
          `বাংলা রুব্রিক মিডলাইন ${cls.name}`,
        ),
        computeFlntask(
          "endline",
          "FLN রুব্রিক: এন্ডলাইন — বাংলা",
          "bangla",
          `বাংলা রুব্রিক এন্ডলাইন ${cls.name}`,
        ),
        computeFlntask(
          "baseline",
          "FLN রুব্রিক: বেইজলাইন — গণিত",
          "math",
          `গণিত রুব্রিক বেইজলাইন ${cls.name}`,
        ),
        computeFlntask(
          "midline",
          "FLN রুব্রিক: মিডলাইন — গণিত",
          "math",
          `গণিত রুব্রিক মিডলাইন ${cls.name}`,
        ),
        computeFlntask(
          "endline",
          "FLN রুব্রিক: এন্ডলাইন — গণিত",
          "math",
          `গণিত রুব্রিক এন্ডলাইন ${cls.name}`,
        ),
        computeFlntask(
          "baseline",
          "FLN রুব্রিক: বেইজলাইন — ইংরেজি",
          "english",
          `ইংরেজি রুব্রিক বেইজলাইন ${cls.name}`,
        ),
        computeFlntask(
          "midline",
          "FLN রুব্রিক: মিডলাইন — ইংরেজি",
          "english",
          `ইংরেজি রুব্রিক মিডলাইন ${cls.name}`,
        ),
        computeFlntask(
          "endline",
          "FLN রুব্রিক: এন্ডলাইন — ইংরেজি",
          "english",
          `ইংরেজি রুব্রিক এন্ডলাইন ${cls.name}`,
        ),
      ];

      const overallPct = tasks.length
        ? Math.round(
            tasks.reduce((acc, t) => acc + t.percent, 0) / tasks.length,
          )
        : 0;
      result.push({ cls, tasks, overallPct });
    }

    return result;
  }, [classes, students, flnPhases]);

  const stats = useMemo(() => {
    let total = 0;
    let completed = 0;
    let inProgress = 0;
    let notStarted = 0;
    let sumPct = 0;

    for (const ct of classTasks) {
      for (const t of ct.tasks) {
        total++;
        sumPct += t.percent;
        if (t.status === "completed") completed++;
        else if (t.status === "in_progress") inProgress++;
        else notStarted++;
      }
    }
    const schoolAvgPct = total > 0 ? Math.round(sumPct / total) : 0;
    return { total, completed, inProgress, notStarted, schoolAvgPct };
  }, [classTasks]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const allTasks: { classIdx: number; taskIdx: number; task: EntryTask }[] =
        [];
      classTasks.forEach((ct, classIdx) => {
        const filteredTasks = ct.tasks.filter((t) => {
          if (filter === "all") return true;
          if (filter === "incomplete") return t.incompleteCount > 0;
          return t.status === filter;
        });
        filteredTasks.forEach((task, taskIdx) => {
          allTasks.push({ classIdx, taskIdx, task });
        });
      });

      if (allTasks.length === 0) return;

      let currentIdx = 0;
      if (focusedTaskIndex) {
        const found = allTasks.findIndex(
          (t) =>
            t.classIdx === focusedTaskIndex.classIdx &&
            t.taskIdx === focusedTaskIndex.taskIdx,
        );
        if (found >= 0) currentIdx = found;
      }

      let nextIdx = currentIdx;
      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          nextIdx = Math.min(currentIdx + 1, allTasks.length - 1);
          break;
        case "ArrowUp":
          e.preventDefault();
          nextIdx = Math.max(currentIdx - 1, 0);
          break;
        case "ArrowRight":
          e.preventDefault();
          if (focusedTaskIndex) {
            const currentClass = classTasks[focusedTaskIndex.classIdx];
            const filteredTasks = currentClass.tasks.filter((t) => {
              if (filter === "all") return true;
              if (filter === "incomplete") return t.incompleteCount > 0;
              return t.status === filter;
            });
            if (focusedTaskIndex.taskIdx < filteredTasks.length - 1) {
              nextIdx = allTasks.findIndex(
                (t) =>
                  t.classIdx === focusedTaskIndex.classIdx &&
                  t.taskIdx === focusedTaskIndex.taskIdx + 1,
              );
            }
          }
          break;
        case "ArrowLeft":
          e.preventDefault();
          if (focusedTaskIndex && focusedTaskIndex.taskIdx > 0) {
            nextIdx = allTasks.findIndex(
              (t) =>
                t.classIdx === focusedTaskIndex.classIdx &&
                t.taskIdx === focusedTaskIndex.taskIdx - 1,
            );
          }
          break;
        case "Enter":
        case " ":
          e.preventDefault();
          if (focusedTaskIndex) {
            const currentClass = classTasks[focusedTaskIndex.classIdx];
            const filteredTasks = currentClass.tasks.filter((t) => {
              if (filter === "all") return true;
              if (filter === "incomplete") return t.incompleteCount > 0;
              return t.status === filter;
            });
            const task = filteredTasks[focusedTaskIndex.taskIdx];
            if (task) navigate(task.actionUrl);
          }
          break;
        case "Escape":
          setFocusedTaskIndex(null);
          break;
        default:
          return;
      }

      if (nextIdx !== currentIdx && allTasks[nextIdx]) {
        setFocusedTaskIndex({
          classIdx: allTasks[nextIdx].classIdx,
          taskIdx: allTasks[nextIdx].taskIdx,
        });
      }
    },
    [classTasks, filter, focusedTaskIndex, navigate],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) =>
      handleKeyDown(e as unknown as React.KeyboardEvent);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleKeyDown]);

  const registerTaskRow = useCallback(
    (classIdx: number, taskIdx: number) => (el: HTMLTableRowElement | null) => {
      if (el) {
        const key = `${classIdx}-${taskIdx}`;
        taskRowsRef.current[key] = el;
        if (
          focusedTaskIndex &&
          focusedTaskIndex.classIdx === classIdx &&
          focusedTaskIndex.taskIdx === taskIdx
        ) {
          el.focus();
        }
      }
    },
    [focusedTaskIndex],
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold mb-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Excel v9 ফরম্যাট ইন্টিগ্রেটেড
          </div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold text-gray-900 tracking-tight">
            ডেটা এন্ট্রি কনসোল
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            শ্রেণি অনুযায়ী সব এন্ট্রি টাস্ক একত্রে — একটার পর একটা সহজে সম্পন্ন করুন ও
            অগ্রগতি ট্র্যাক করুন।
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            to="/app/roster"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 shadow-sm transition-all"
          >
            <RosterIcon size={16} className="text-gray-500" />
            <span>ক্লাস রোস্টার</span>
          </Link>
          <Link
            to="/app/skill-gap"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-bd-green-800 text-white hover:bg-bd-green-900 shadow-md shadow-bd-green-900/15 transition-all"
          >
            <SkillGapIcon size={16} className="text-white" />
            <span>হিটম্যাপ দেখুন</span>
            <ArrowRightIcon size={14} className="text-white/80" />
          </Link>
        </div>
      </div>

      {/* KPI Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="glass-card p-4 border border-gray-200/80 bg-white">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
            <span>মোট এন্ট্রি টাস্ক</span>
            <DataEntryIcon size={15} className="text-slate-600" />
          </div>
          <div className="text-2xl font-heading font-bold text-gray-900 mt-1">
            {toBn(stats.total)}টি
          </div>
          <div className="text-xs text-slate-700 font-medium mt-0.5">
            ৫টি শ্রেণির সম্মিলিত
          </div>
        </div>
        <div className="glass-card p-4 border border-emerald-100 bg-emerald-50/40">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
            <span>সম্পন্ন হয়েছে</span>
            <CheckCircleIcon size={15} className="text-emerald-700" />
          </div>
          <div className="text-2xl font-heading font-bold text-emerald-900 mt-1">
            {toBn(stats.completed)}টি
          </div>
          <div className="text-xs text-emerald-800 font-medium mt-0.5">
            ১০০% ডেটা এন্ট্রি শেষ
          </div>
        </div>
        <div className="glass-card p-4 border border-amber-100 bg-amber-50/40">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-900">
            <span>চলমান এন্ট্রি</span>
            <ClockIcon size={15} className="text-amber-700" />
          </div>
          <div className="text-2xl font-heading font-bold text-amber-950 mt-1">
            {toBn(stats.inProgress)}টি
          </div>
          <div className="text-xs text-amber-900 font-medium mt-0.5">
            আংশিক নম্বর দেওয়া বাকি
          </div>
        </div>
        <div className="glass-card p-4 border border-rose-100 bg-rose-50/30">
          <div className="flex items-center justify-between text-xs font-semibold text-rose-800">
            <span>শুরু হয়নি</span>
            <AlertCircleIcon size={15} className="text-rose-700" />
          </div>
          <div className="text-2xl font-heading font-bold text-rose-900 mt-1">
            {toBn(stats.notStarted)}টি
          </div>
          <div className="text-xs text-rose-800 font-medium mt-0.5">
            পরবর্তী মূল্যায়নের জন্য
          </div>
        </div>
        <div className="glass-card p-4 border border-blue-100 bg-blue-50/40 col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-xs font-semibold text-blue-800">
            <span>সার্বিক অগ্রগতি</span>
            <ProgressIcon size={15} className="text-blue-700" />
          </div>
          <div className="text-2xl font-heading font-bold text-blue-900 mt-1">
            {toBn(stats.schoolAvgPct)}%
          </div>
          <div className="w-full bg-blue-200/80 rounded-full h-1.5 mt-2 overflow-hidden">
            <div
              className="bg-blue-600 h-1.5 rounded-full transition-all duration-500"
              style={{ width: `${stats.schoolAvgPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Filter Tabs with Keyboard Hint */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-gray-200 pb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
            ফিল্টার:
          </span>
          <button
            onClick={() => setFilter("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              filter === "all"
                ? "bg-bd-green-800 text-white shadow-sm"
                : "text-slate-700 hover:bg-gray-100"
            }`}
          >
            সকল টাস্ক
          </button>
          <button
            onClick={() => setFilter("in_progress")}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              filter === "in_progress"
                ? "bg-bd-green-800 text-white shadow-sm"
                : "text-slate-700 hover:bg-gray-100"
            }`}
          >
            <ClockIcon
              size={13}
              className={
                filter === "in_progress" ? "text-white" : "text-amber-600"
              }
            />
            <span>চলমান</span>
          </button>
          <button
            onClick={() => setFilter("completed")}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              filter === "completed"
                ? "bg-bd-green-800 text-white shadow-sm"
                : "text-slate-700 hover:bg-gray-100"
            }`}
          >
            <CheckCircleIcon
              size={13}
              className={
                filter === "completed" ? "text-white" : "text-emerald-600"
              }
            />
            <span>সম্পন্ন</span>
          </button>
          <button
            onClick={() => setFilter("not_started")}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              filter === "not_started"
                ? "bg-bd-green-800 text-white shadow-sm"
                : "text-slate-700 hover:bg-gray-100"
            }`}
          >
            <AlertCircleIcon
              size={13}
              className={
                filter === "not_started" ? "text-white" : "text-slate-600"
              }
            />
            <span>শুরু হয়নি</span>
          </button>
          <button
            onClick={() => setFilter("incomplete")}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              filter === "incomplete"
                ? "bg-rose-800 text-white shadow-sm"
                : "text-slate-700 hover:bg-gray-100 border border-rose-200"
            }`}
          >
            <FilterIcon
              size={13}
              className={
                filter === "incomplete" ? "text-white" : "text-rose-600"
              }
            />
            <span>অসম্পূর্ণ (বাকি)</span>
          </button>
        </div>
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <KeyboardIcon size={13} />
          <span>↑↓ নেভিগেশন • Enter খোলুন • Esc বাতিল</span>
        </div>
      </div>

      {/* Class Task Sections */}
      <div className="space-y-6">
        {classTasks.map(({ cls, tasks, overallPct }, classIdx) => {
          const filteredTasks = tasks.filter((t) => {
            if (filter === "all") return true;
            if (filter === "incomplete") return t.incompleteCount > 0;
            return t.status === filter;
          });

          if (filteredTasks.length === 0) return null;

          return (
            <div
              key={cls.id}
              className="glass-card border border-gray-200/80 bg-white rounded-2xl overflow-hidden shadow-sm"
            >
              {/* Class Header */}
              <div className="px-5 py-4 bg-gray-50/70 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-bd-green-800 text-white font-heading font-bold flex items-center justify-center text-sm shadow-sm">
                    {cls.name.slice(0, 1)}
                  </div>
                  <div>
                    <h2 className="font-heading font-bold text-gray-900 text-base">
                      শ্রেণি: {cls.name}
                    </h2>
                    <p className="text-xs text-slate-700 font-medium">
                      মোট শিক্ষার্থী:{" "}
                      {toBn(
                        students?.filter((s) => s.classId === cls.id).length ??
                          0,
                      )}{" "}
                      জন
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="text-xs text-slate-700 font-medium">
                      শ্রেণি এন্ট্রি পূর্ণতা:{" "}
                    </span>
                    <span className="font-heading font-bold text-gray-900">
                      {toBn(overallPct)}%
                    </span>
                  </div>
                  <div className="w-24 bg-gray-200 rounded-full h-2 overflow-hidden">
                    <div
                      className={`h-2 rounded-full transition-all duration-500 ${
                        overallPct >= 80
                          ? "bg-emerald-600"
                          : overallPct >= 40
                            ? "bg-amber-500"
                            : "bg-rose-500"
                      }`}
                      style={{ width: `${overallPct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Task Table */}
              <div
                tabIndex={0}
                role="region"
                aria-label={`শ্রেণি ${cls.name} এর ডেটা এন্ট্রি টাস্ক টেবিল`}
                className="overflow-x-auto"
                onKeyDown={handleKeyDown}
              >
                <table className="w-full text-left border-collapse text-sm">
                  <caption className="sr-only">
                    শ্রেণি {cls.name} এর ডেটা এন্ট্রি টাস্ক তালিকা
                  </caption>
                  <thead>
                    <tr className="border-b border-gray-100 text-slate-700 text-xs font-semibold bg-slate-50/70">
                      <th className="py-3 px-5">টাস্ক বিবরণ</th>
                      <th className="py-3 px-4">ক্যাটাগরি</th>
                      <th className="py-3 px-4">এক্সেল রেফারেন্স</th>
                      <th className="py-3 px-4">অগ্রগতি %</th>
                      <th className="py-3 px-4">স্ট্যাটাস</th>
                      <th className="py-3 px-4">বাকি</th>
                      <th className="py-3 px-5 text-right">পদক্ষেপ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredTasks.map((t, taskIdx) => {
                      const isFocused =
                        focusedTaskIndex?.classIdx === classIdx &&
                        focusedTaskIndex?.taskIdx === taskIdx;
                      return (
                        <tr
                          key={t.id}
                          ref={registerTaskRow(classIdx, taskIdx)}
                          tabIndex={0}
                          className={`hover:bg-gray-50/60 transition-colors ${
                            isFocused
                              ? "ring-2 ring-bd-green-500 bg-bd-green-50"
                              : ""
                          }`}
                          onClick={() =>
                            setFocusedTaskIndex({ classIdx, taskIdx })
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              navigate(t.actionUrl);
                            }
                          }}
                        >
                          <td className="py-3.5 px-5">
                            <span className="font-medium text-gray-900">
                              {t.title}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${
                                t.category === "academic"
                                  ? "bg-blue-50 text-blue-800 border border-blue-200"
                                  : "bg-purple-50 text-purple-800 border border-purple-200"
                              }`}
                            >
                              {t.category === "academic"
                                ? "একাডেমিক"
                                : "FLN দক্ষতা"}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-slate-700 font-medium">
                            {t.sheetName}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-xs text-gray-800 min-w-[36px]">
                                {toBn(t.percent)}%
                              </span>
                              <div className="w-20 bg-gray-100 rounded-full h-1.5 overflow-hidden">
                                <div
                                  className={`h-1.5 rounded-full ${
                                    t.percent >= 100
                                      ? "bg-emerald-500"
                                      : t.percent > 0
                                        ? "bg-amber-500"
                                        : "bg-slate-300"
                                  }`}
                                  style={{ width: `${t.percent}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            {t.status === "completed" && (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-200">
                                <CheckCircleIcon
                                  size={13}
                                  className="text-emerald-700"
                                />
                                <span>সম্পন্ন</span>
                              </span>
                            )}
                            {t.status === "in_progress" && (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 bg-amber-50 px-2.5 py-0.5 rounded-md border border-amber-200">
                                <ClockIcon
                                  size={13}
                                  className="text-amber-700"
                                />
                                <span>চলমান</span>
                              </span>
                            )}
                            {t.status === "not_started" && (
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-md border border-slate-300">
                                <AlertCircleIcon
                                  size={13}
                                  className="text-slate-600"
                                />
                                <span>শুরু হয়নি</span>
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-sm text-gray-700">
                            {toBn(t.incompleteCount)}
                          </td>
                          <td className="py-3.5 px-5 text-right">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(t.actionUrl);
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded-lg bg-bd-green-50 text-bd-green-800 hover:bg-bd-green-800 hover:text-white border border-bd-green-200/80 transition-all shadow-xs"
                            >
                              <span>এন্ট্রি করুন</span>
                              <ArrowRightIcon size={12} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

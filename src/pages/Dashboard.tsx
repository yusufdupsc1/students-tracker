import { useMemo, useState, lazy, Suspense } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { DEFAULT_CLASSES, DEFAULT_GRADING_SCALE } from "../db/seed";
import { useDbFallbackTimeout } from "../hooks/useDbFallbackTimeout";
import {
  calculateAverage,
  lookupGpaAndGrade,
  calculateResult,
  getActiveSubjects,
  getStudentTermMarks,
  passThreshold,
} from "../lib/calculations";
import {
  DASHBOARD_TERM_OPTIONS,
  computeTermProgressComparison,
  countStudentsWithMarksForTerm,
  getTermLabel,
} from "../lib/dashboardTermAnalytics";
import { useAuth } from "../contexts/AuthContext";
import type { Student, ClassConfig, GradingScaleRow, TermKey } from "../types";
import type { DashboardDrilldownMode } from "../components/organisms/DashboardDrilldownModal";
import { Link } from "react-router-dom";
import { toBn } from "../lib/numerals";
import { SCHOOL_ID } from "../lib/schoolScope";
import { EmptyIllustration } from "../components/atoms";
import { AtRiskGuardianWidget } from "../components/organisms/AtRiskGuardianWidget";
import { AttendanceTrendWidget } from "../components/organisms/AttendanceTrendWidget";
import { MarksCompletionTrackerWidget } from "../components/organisms/MarksCompletionTrackerWidget";
import {
  CheckCircleIcon,
  AlertCircleIcon,
  TrophyIcon,
  PrinterIcon,
} from "../components/atoms";
import "../print.css";

const EXCELLENT_PASS_RATE = 80;
const EMPTY_STUDENTS: Student[] = [];

const DashboardCharts = lazy(() => import("./DashboardCharts"));
const SchoolInspectionReportModal = lazy(() =>
  import("../components/organisms/SchoolInspectionReportModal").then((m) => ({
    default: m.SchoolInspectionReportModal,
  })),
);
const RemedialRegisterModal = lazy(() =>
  import("../components/organisms/RemedialRegisterModal").then((m) => ({
    default: m.RemedialRegisterModal,
  })),
);
const DashboardDrilldownModal = lazy(() =>
  import("../components/organisms/DashboardDrilldownModal").then((m) => ({
    default: m.DashboardDrilldownModal,
  })),
);
const ClassSubjectMatrixCard = lazy(() =>
  import("../components/organisms/ClassSubjectMatrixCard").then((m) => ({
    default: m.ClassSubjectMatrixCard,
  })),
);

function derive(
  student: Student,
  classConfig: ClassConfig,
  gradingScale: GradingScaleRow[],
  term: TermKey,
) {
  const avg = calculateAverage(student, classConfig, term);
  const { gpa, grade } = lookupGpaAndGrade(avg, gradingScale);
  const result = calculateResult(student, classConfig, gradingScale, term);
  return { avg, gpa, grade, result };
}

export default function Dashboard() {
  const { profile } = useAuth();
  const schoolId = profile?.school?.id || profile?.school_id || SCHOOL_ID;
  const [activeTab, setActiveTab] = useState<"matrix" | "analytics">("matrix");
  const [showInspectionReport, setShowInspectionReport] = useState(false);
  const [showRemedialRegister, setShowRemedialRegister] = useState(false);
  const [selectedTerm, setSelectedTerm] = useState<TermKey>("term1");
  const [drilldownMode, setDrilldownMode] =
    useState<DashboardDrilldownMode | null>(null);

  const dbTimedOut = useDbFallbackTimeout(2000);

  // Single batched IndexedDB read instead of 6 competing live queries, eliminating
  // skeleton hangs during heavy background sync or fresh cloud hydration.
  const dashboardData = useLiveQuery(async () => {
    const [
      scopedClasses,
      scopedStudents,
      scopedScale,
      scopedAttendance,
      scopedMtr,
      scopedSchool,
    ] = await Promise.all([
      schoolId
        ? db.classes.where("schoolId").equals(schoolId).toArray()
        : db.classes.toArray(),
      schoolId
        ? db.students.where("schoolId").equals(schoolId).toArray()
        : db.students.toArray(),
      schoolId
        ? db.gradingScale.where("schoolId").equals(schoolId).toArray()
        : db.gradingScale.toArray(),
      schoolId
        ? db.attendance.where("schoolId").equals(schoolId).toArray()
        : db.attendance.toArray(),
      schoolId
        ? db.mtrRecords.where("schoolId").equals(schoolId).toArray()
        : db.mtrRecords.toArray(),
      schoolId
        ? db.school.get(schoolId).then((r) => r ?? db.school.get("school"))
        : db.school.get("school"),
    ]);

    const resolvedClasses =
      scopedClasses.length > 0
        ? scopedClasses
        : schoolId
          ? await db.classes.toArray()
          : [];
    const resolvedScale =
      scopedScale.length > 0
        ? scopedScale
        : schoolId
          ? await db.gradingScale.toArray()
          : [];

    return {
      classes: resolvedClasses.length > 0 ? resolvedClasses : DEFAULT_CLASSES,
      students: scopedStudents,
      scale: resolvedScale.length > 0 ? resolvedScale : DEFAULT_GRADING_SCALE,
      attendanceRecords: scopedAttendance,
      mtrRecords: scopedMtr,
      school: scopedSchool,
    };
  }, [schoolId]);

  const classes =
    dashboardData?.classes ?? (dbTimedOut ? DEFAULT_CLASSES : undefined);
  const students =
    dashboardData?.students ?? (dbTimedOut ? EMPTY_STUDENTS : undefined);
  const scale =
    dashboardData?.scale ?? (dbTimedOut ? DEFAULT_GRADING_SCALE : undefined);
  const attendanceRecords = dashboardData?.attendanceRecords;
  const mtrRecords = dashboardData?.mtrRecords;
  const school = dashboardData?.school;

  const ready = !!classes && !!students && !!scale;
  const classMap = useMemo(
    () => new Map((classes ?? []).map((c) => [c.id, c])),
    [classes],
  );

  const studentEvaluations = useMemo(() => {
    if (!ready) return [];
    return (students ?? [])
      .map((s) => {
        const cc = classMap.get(s.classId);
        if (!cc) return null;
        const d = derive(s, cc, scale, selectedTerm);
        return {
          student: s,
          classConfig: cc,
          className: cc.name,
          ...d,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [ready, students, classMap, scale, selectedTerm]);

  const termStudentCounts = useMemo(() => {
    if (!ready || !students) return { term1: 0, term2: 0, term3: 0 };
    return {
      term1: countStudentsWithMarksForTerm(students, classMap, "term1"),
      term2: countStudentsWithMarksForTerm(students, classMap, "term2"),
      term3: countStudentsWithMarksForTerm(students, classMap, "term3"),
    };
  }, [ready, students, classMap]);

  const termProgress = useMemo(() => {
    if (!ready || !students || !scale) {
      return computeTermProgressComparison([], classMap, [], "term1", "term2");
    }
    return computeTermProgressComparison(
      students,
      classMap,
      scale,
      "term1",
      "term2",
    );
  }, [ready, students, classMap, scale]);

  const studentEvalsByClass = useMemo(() => {
    const map = new Map<number, typeof studentEvaluations>();
    for (const item of studentEvaluations) {
      const arr = map.get(item.student.classId);
      if (arr) arr.push(item);
      else map.set(item.student.classId, [item]);
    }
    return map;
  }, [studentEvaluations]);

  const derivedAll = useMemo(() => {
    return studentEvaluations.map((e) => ({
      avg: e.avg,
      gpa: e.gpa,
      grade: e.grade,
      result: e.result,
    }));
  }, [studentEvaluations]);

  const passMarkPct = useMemo(
    () => (scale && scale.length > 0 ? passThreshold(scale) : 33),
    [scale],
  );

  const classSummaries = useMemo(() => {
    if (!ready) return [];
    return [...classes]
      .sort((a, b) => a.id - b.id)
      .map((cc) => {
        const d = studentEvalsByClass.get(cc.id) ?? [];
        const count = d.length;
        const subjectCount = getActiveSubjects(cc).length;
        const a = d.map((x) => x.avg).filter((x) => !Number.isNaN(x));
        const avg = a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
        const topAvg = a.length ? Math.max(...a) : 0;
        const aPlusCount = d.filter((x) => x.grade === "A+").length;
        const needsCareCount = d.filter(
          (x) => x.result === "Fail" || x.avg < passMarkPct,
        ).length;
        const p = d.filter((x) => x.result === "Pass").length;
        const f = d.filter((x) => x.result === "Fail").length;
        const inc = d.filter((x) => x.result === "Incomplete").length;
        const ev = p + f;
        const passRate = ev ? (p / ev) * 100 : 0;
        const status =
          count === 0
            ? "—"
            : passRate >= EXCELLENT_PASS_RATE
              ? "Excellent"
              : passRate >= 50
                ? "Good"
                : "Review";
        return {
          id: cc.id,
          name: cc.name,
          count,
          subjectCount,
          avg,
          topAvg,
          aPlusCount,
          needsCareCount,
          passedCount: p,
          failedCount: f,
          incompleteCount: inc,
          passRate,
          status,
        };
      });
  }, [ready, classes, studentEvalsByClass, passMarkPct]);

  const topAchievers = useMemo(() => {
    return studentEvaluations
      .filter((x) => !Number.isNaN(x.avg) && x.avg > 0)
      .sort((a, b) => b.avg - a.avg)
      .slice(0, 5);
  }, [studentEvaluations]);

  const subjectStats = useMemo(() => {
    if (!ready || !classes || !students) return [];
    const subjectMap = new Map<
      string,
      {
        totalFull: number;
        totalObtained: number;
        count: number;
        passCount: number;
      }
    >();

    for (const s of students) {
      const cc = classMap.get(s.classId);
      if (!cc) continue;
      const termMarks = getStudentTermMarks(s, selectedTerm);
      for (const subj of getActiveSubjects(cc)) {
        const mark = termMarks[subj.name];
        if (mark == null) continue;
        const cur = subjectMap.get(subj.name) || {
          totalFull: 0,
          totalObtained: 0,
          count: 0,
          passCount: 0,
        };
        cur.totalFull += subj.fullMarks;
        cur.totalObtained += mark;
        cur.count += 1;
        if (
          subj.fullMarks > 0 &&
          (mark / subj.fullMarks) * 100 >= passMarkPct
        ) {
          cur.passCount += 1;
        }
        subjectMap.set(subj.name, cur);
      }
    }

    return Array.from(subjectMap.entries())
      .map(([name, data]) => {
        const avgPct =
          data.totalFull > 0 ? (data.totalObtained / data.totalFull) * 100 : 0;
        const passRate =
          data.count > 0 ? (data.passCount / data.count) * 100 : 0;
        return {
          name,
          count: data.count,
          avgPct,
          passRate,
        };
      })
      .sort((a, b) => b.avgPct - a.avgPct);
  }, [ready, classes, students, classMap, passMarkPct, selectedTerm]);

  const chartData = useMemo(() => {
    if (!ready) return [];
    return classSummaries.map((c) => ({
      name: c.name,
      গড়: Math.round(c.avg * 10) / 10,
      পাস: Math.round(c.passRate * 10) / 10,
    }));
  }, [ready, classSummaries]);

  const gradeDist = useMemo(() => {
    const gradeOrder = ["A+", "A", "A-", "B", "C", "D", "F", "—"];
    const counts: Record<string, number> = {};
    derivedAll.forEach((d) => {
      const key = d.result === "Incomplete" ? "—" : d.grade;
      counts[key] = (counts[key] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => {
        const ai = gradeOrder.indexOf(a.name);
        const bi = gradeOrder.indexOf(b.name);
        const ra = ai === -1 ? 99 : ai;
        const rb = bi === -1 ? 99 : bi;
        return ra !== rb ? ra - rb : a.name.localeCompare(b.name);
      });
  }, [derivedAll]);

  const totalStudents = students?.length ?? 0;
  const passed = derivedAll.filter((d) => d.result === "Pass").length;
  const failed = derivedAll.filter((d) => d.result === "Fail").length;
  const evaluated = passed + failed;
  const overallPass = evaluated ? (passed / evaluated) * 100 : 0;
  const avgs = derivedAll.map((d) => d.avg).filter((a) => !Number.isNaN(a));
  const overallAvg = avgs.length
    ? avgs.reduce((a, b) => a + b, 0) / avgs.length
    : 0;
  const aPlus = derivedAll.filter((d) => d.grade === "A+").length;
  const incomplete = derivedAll.filter((d) => d.result === "Incomplete").length;

  const activeClassCount = useMemo(() => {
    const withStudents = (classes ?? []).filter(
      (c) => (studentEvalsByClass.get(c.id)?.length ?? 0) > 0,
    );
    return withStudents.length > 0
      ? withStudents.length
      : (classes?.length ?? 0);
  }, [classes, studentEvalsByClass]);

  const assessedMetrics = useMemo(() => {
    let achieved = 0;
    let atRisk = 0;
    let sum = 0;
    let n = 0;
    for (const item of studentEvaluations) {
      if (item.result === "Incomplete" || Number.isNaN(item.avg)) continue;
      if (item.avg >= 80) achieved++;
      if (item.avg < 50) atRisk++;
      sum += item.avg;
      n++;
    }
    return {
      achieved,
      atRisk,
      pct: n > 0 ? sum / n : null,
    };
  }, [studentEvaluations]);

  const gaugeGrade =
    assessedMetrics.pct != null && scale && scale.length > 0
      ? lookupGpaAndGrade(assessedMetrics.pct, scale)
      : null;

  const gaugeRadius = 76;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeDashoffset =
    assessedMetrics.pct != null
      ? gaugeCircumference -
        (Math.min(100, Math.max(0, assessedMetrics.pct)) / 100) *
          gaugeCircumference
      : gaugeCircumference;

  const isEmpty = totalStudents === 0;

  if (!ready) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 bg-gray-100 dark:bg-slate-800 rounded-xl w-48" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 bg-gray-100 dark:bg-slate-800 rounded-2xl"
            />
          ))}
        </div>
        <div className="h-64 bg-gray-100 dark:bg-slate-800 rounded-2xl" />
      </div>
    );
  }

  return (
    <>
      <div
        className={`space-y-6 md:space-y-8 ${showInspectionReport || showRemedialRegister ? "no-print" : ""}`}
      >
        {/* Header — institutional bento style */}
        <div className="rounded-2xl xl:rounded-3xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-4 sm:p-5 xl:p-6 shadow-sm">
          <div className="flex flex-col gap-4">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1 rounded-full bg-bd-green-50 dark:bg-emerald-950/50 border border-bd-green-200 dark:border-emerald-800/50 text-bd-green-800 dark:text-emerald-300 text-micro sm:text-xs font-semibold mb-2 max-w-full">
                <span className="shrink-0">◆</span>
                <span className="truncate">
                  প্রাথমিক বিদ্যালয় ফলাফল কমান্ড সেন্টার
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl lg:text-3xl leading-snug py-0.5 font-heading font-bold text-gray-900 dark:text-slate-100 break-words">
                {school?.name || "সরকারি প্রাথমিক বিদ্যালয়"}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/60 font-semibold text-bd-green-800 dark:text-emerald-300 whitespace-nowrap shrink-0">
                  <span className="w-1.5 h-1.5 bg-bd-green-600 rounded-full animate-pulse shrink-0" />
                  <span>প্রথম প্রান্তিক মূল্যায়ন</span>
                </span>
                <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium whitespace-nowrap shrink-0">
                  শিক্ষাবর্ষ:{" "}
                  <b className="ml-1 text-slate-900 dark:text-slate-100 tabular-nums">
                    {toBn(
                      school?.academicYear ||
                        profile?.school?.academicYear ||
                        new Date().getFullYear(),
                    )}
                  </b>
                </span>
              </div>
            </div>

            <div className="flex flex-col lg:flex-row lg:flex-wrap lg:items-center lg:justify-between gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800 w-full">
              <div
                role="group"
                aria-label="ড্যাশবোর্ড ভিউ নির্বাচন"
                className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 text-xs font-semibold w-full lg:w-auto shrink-0"
              >
                <button
                  type="button"
                  aria-pressed={activeTab === "matrix"}
                  onClick={() => setActiveTab("matrix")}
                  className={`flex-1 lg:flex-initial min-w-fit px-3 py-2 lg:py-1.5 rounded-md transition-all text-center whitespace-nowrap ${
                    activeTab === "matrix"
                      ? "bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 shadow-xs"
                      : "text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white"
                  }`}
                >
                  কমান্ড ম্যাট্রিক্স
                </button>
                <button
                  type="button"
                  aria-pressed={activeTab === "analytics"}
                  onClick={() => setActiveTab("analytics")}
                  className={`flex-1 lg:flex-initial min-w-fit px-3 py-2 lg:py-1.5 rounded-md transition-all text-center whitespace-nowrap ${
                    activeTab === "analytics"
                      ? "bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 shadow-xs"
                      : "text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white"
                  }`}
                >
                  গ্রাফ ও অ্যানালিটিক্স
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowInspectionReport(true)}
                className="w-full lg:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700/70 text-amber-950 dark:text-amber-200 text-xs font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors shadow-xs whitespace-nowrap"
              >
                <PrinterIcon size={14} className="shrink-0" />
                <span>পরিদর্শন রিপোর্ট (A4)</span>
              </button>
              <button
                type="button"
                onClick={() => setShowRemedialRegister(true)}
                className="w-full lg:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-300 dark:border-red-700/70 text-red-900 dark:text-red-200 text-xs font-semibold hover:bg-red-100 dark:hover:bg-red-900/60 transition-colors shadow-xs whitespace-nowrap"
              >
                <AlertCircleIcon size={14} className="shrink-0" />
                <span>নিরাময়মূলক রেজিস্টার (A4)</span>
              </button>
              <Link
                to="/app/roster"
                className="w-full lg:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-bd-green-800 text-white text-xs font-semibold hover:bg-bd-green-900 transition-colors shadow-xs whitespace-nowrap"
              >
                + নতুন শিক্ষার্থী
              </Link>
            </div>
          </div>
        </div>

        {/* Main Gauge & KPI Bento Card — Bangladesh Flag Theme (Dashboard Only) */}
        <div className="relative isolate overflow-hidden rounded-2xl md:rounded-3xl bd-flag-cockpit border border-emerald-500/30 p-4 sm:p-5 lg:p-8 shadow-2xl shadow-emerald-950/50 text-white">
          <div className="flex flex-col items-center">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-emerald-100 text-xs font-semibold shadow-sm mb-2">
              <span className="w-2.5 h-2.5 rounded-full bg-danger shadow-[0_0_10px_#f42a41] animate-pulse" />
              <span>বাংলাদেশ জাতীয় শিক্ষাক্রম • সার্বিক মূল্যায়ন মানদণ্ড</span>
            </div>

            <div
              role="tablist"
              aria-label="প্রান্তিক নির্বাচন"
              className="mt-1 inline-flex flex-wrap items-center justify-center gap-1.5 p-1 rounded-full bg-black/25 backdrop-blur-md border border-white/15 no-print"
            >
              {DASHBOARD_TERM_OPTIONS.map((opt) => {
                const active = selectedTerm === opt.key;
                const count = termStudentCounts[opt.key];
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedTerm(opt.key)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                      active
                        ? "bg-white text-emerald-950 dark:bg-emerald-800 dark:text-white shadow-sm"
                        : "text-emerald-100 hover:bg-white/10"
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-micro font-bold tabular-nums ${
                        active
                          ? "bg-emerald-100 text-emerald-900"
                          : "bg-white/15 text-emerald-100"
                      }`}
                    >
                      {toBn(count)}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative isolate w-56 h-56 md:w-64 md:h-64 flex items-center justify-center my-3 group overflow-visible">
              <svg
                className="w-full h-full transform -rotate-90 relative z-0 overflow-visible"
                viewBox="0 0 200 200"
              >
                <defs>
                  <radialGradient id="bdRedSunCore" cx="42%" cy="42%" r="58%">
                    <stop offset="0%" stopColor="#ff4d61" />
                    <stop offset="55%" stopColor="#f42a41" />
                    <stop offset="100%" stopColor="#b91c1c" />
                  </radialGradient>
                  <linearGradient
                    id="bdGreenProgressStroke"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#6ee7b7" />
                    <stop offset="45%" stopColor="#10b981" />
                    <stop offset="100%" stopColor="#059669" />
                  </linearGradient>
                  <linearGradient
                    id="bdAmberProgressStroke"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#fde68a" />
                    <stop offset="45%" stopColor="#f59e0b" />
                    <stop offset="100%" stopColor="#d97706" />
                  </linearGradient>
                  <linearGradient
                    id="bdRedProgressStroke"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#ff7b8b" />
                    <stop offset="40%" stopColor="#f42a41" />
                    <stop offset="100%" stopColor="#d61e35" />
                  </linearGradient>
                  <filter
                    id="bdSunGlowFilter"
                    x="-30%"
                    y="-30%"
                    width="160%"
                    height="160%"
                  >
                    <feDropShadow
                      dx="0"
                      dy="0"
                      stdDeviation="6"
                      floodColor="#f42a41"
                      floodOpacity="0.8"
                    />
                  </filter>
                </defs>

                <circle
                  cx="100"
                  cy="100"
                  r={gaugeRadius}
                  className="text-white/15"
                  strokeWidth="12"
                  stroke="currentColor"
                  fill="transparent"
                />

                <circle
                  cx="100"
                  cy="100"
                  r="64"
                  fill="url(#bdRedSunCore)"
                  stroke="#ff6b7d"
                  strokeWidth="1.5"
                  strokeOpacity="0.5"
                  className="animate-bd-sun origin-center"
                />

                {assessedMetrics.pct != null && (
                  <circle
                    cx="100"
                    cy="100"
                    r={gaugeRadius}
                    stroke={
                      assessedMetrics.pct >= 60
                        ? "url(#bdGreenProgressStroke)"
                        : assessedMetrics.pct >= 40
                          ? "url(#bdAmberProgressStroke)"
                          : "url(#bdRedProgressStroke)"
                    }
                    filter="url(#bdSunGlowFilter)"
                    strokeWidth="13"
                    strokeDasharray={gaugeCircumference}
                    strokeDashoffset={gaugeDashoffset}
                    strokeLinecap="round"
                    fill="transparent"
                    className="transition-all duration-1000 ease-out"
                  />
                )}
              </svg>

              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center text-center p-4 select-none">
                {assessedMetrics.pct != null ? (
                  <>
                    <span className="text-3xl md:text-4xl lg:text-5xl font-heading font-extrabold text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)] tabular-nums">
                      {toBn(assessedMetrics.pct.toFixed(1))}%
                    </span>
                    <div className="mt-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md border border-white/35 text-white text-xs font-bold shadow-md">
                      <span>{getTermLabel(selectedTerm)} গড়</span>
                      {gaugeGrade && (
                        <>
                          <span className="opacity-70">•</span>
                          <span>গ্রেড {gaugeGrade.grade}</span>
                        </>
                      )}
                    </div>
                    <span className="mt-1 text-micro md:text-overline font-semibold text-emerald-100/90 drop-shadow-xs">
                      জাতীয় মানদণ্ড সূচক
                    </span>
                  </>
                ) : (
                  <span className="text-3xl text-white/60 font-bold">—</span>
                )}
              </div>
            </div>

            <div className="mt-6 lg:mt-8 grid grid-cols-2 lg:grid-cols-5 gap-2.5 lg:gap-3 w-full max-w-4xl">
              <div className="rounded-xl border border-white/20 bg-white/10 backdrop-blur-md p-3.5 lg:p-4 text-center min-w-0 hover:bg-white/15 hover:border-white/35 transition-all shadow-sm">
                <div className="text-xl lg:text-2xl font-bold font-heading text-white tabular-nums">
                  {toBn(totalStudents)}
                </div>
                <div className="text-xs font-medium text-emerald-50 mt-1 leading-snug">
                  মোট শিক্ষার্থী
                </div>
              </div>
              <div className="rounded-xl border border-emerald-400/35 bg-emerald-950/35 backdrop-blur-md p-3.5 lg:p-4 text-center min-w-0 hover:bg-emerald-950/50 hover:border-emerald-400/55 transition-all shadow-sm">
                <div className="text-xl lg:text-2xl font-bold font-heading text-emerald-100 tabular-nums">
                  {toBn(activeClassCount)}
                </div>
                <div className="text-xs font-medium text-emerald-100 mt-1 leading-snug">
                  সক্রিয় শ্রেণি
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrilldownMode("achieved")}
                className="min-h-[44px] rounded-xl border border-emerald-300/45 bg-emerald-900/40 backdrop-blur-md p-3.5 lg:p-4 text-center min-w-0 hover:bg-emerald-900/60 hover:border-emerald-200/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 transition-all shadow-sm cursor-pointer"
              >
                <div className="text-xl lg:text-2xl font-bold font-heading text-emerald-100 tabular-nums">
                  {toBn(assessedMetrics.achieved)}
                </div>
                <div className="text-xs font-medium text-emerald-50 mt-1 leading-snug">
                  অর্জিত (৮০%+)
                </div>
                <div className="text-micro font-semibold text-emerald-200/90 mt-1 no-print">
                  তালিকা দেখুন ›
                </div>
              </button>
              <button
                type="button"
                onClick={() => setDrilldownMode("atRisk")}
                className="min-h-[44px] rounded-xl border border-rose-300/45 bg-rose-950/40 backdrop-blur-md p-3.5 lg:p-4 text-center min-w-0 hover:bg-rose-950/60 hover:border-rose-200/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 transition-all shadow-sm cursor-pointer"
              >
                <div className="text-xl lg:text-2xl font-bold font-heading text-rose-100 tabular-nums">
                  {toBn(assessedMetrics.atRisk)}
                </div>
                <div className="text-xs font-medium text-rose-50 mt-1 leading-snug">
                  ঝুঁকিপূর্ণ (&lt;৫০%)
                </div>
                <div className="text-micro font-semibold text-rose-200/90 mt-1 no-print">
                  তালিকা দেখুন ›
                </div>
              </button>
              <button
                type="button"
                onClick={() => setDrilldownMode("incomplete")}
                className="min-h-[44px] rounded-xl border border-amber-300/45 bg-amber-950/40 backdrop-blur-md p-3.5 lg:p-4 text-center min-w-0 col-span-2 lg:col-span-1 hover:bg-amber-950/60 hover:border-amber-200/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80 transition-all shadow-sm cursor-pointer"
              >
                <div className="text-xl lg:text-2xl font-bold font-heading text-amber-100 tabular-nums">
                  {toBn(incomplete)}
                </div>
                <div className="text-xs font-medium text-amber-50 mt-1 leading-snug">
                  মূল্যায়ন বাকি
                </div>
                <div className="text-micro font-semibold text-amber-200/90 mt-1 no-print">
                  নম্বর দিন ›
                </div>
              </button>
            </div>
          </div>
        </div>

        {termProgress.comparedCount > 0 && (
          <button
            type="button"
            onClick={() => setDrilldownMode("progress")}
            className="w-full text-left rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 hover:border-bd-green-500/60 dark:hover:border-emerald-500/50 p-4 sm:p-5 shadow-soft transition-all cursor-pointer group"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-heading font-bold text-slate-900 dark:text-slate-100">
                    ১ম → ২য় প্রান্তিক অগ্রগতি
                  </span>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums ${
                      termProgress.avgDelta > 0.2
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : termProgress.avgDelta < -0.2
                          ? "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                          : "bg-gray-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {termProgress.avgDelta > 0 ? "+" : ""}
                    {toBn(termProgress.avgDelta.toFixed(1))}%
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
                  ১ম গড় {toBn(termProgress.fromOverallAvg.toFixed(1))}% → ২য় গড়{" "}
                  {toBn(termProgress.toOverallAvg.toFixed(1))}% • তুলনাকৃত{" "}
                  {toBn(termProgress.comparedCount)} জন
                </p>
              </div>
              <div className="flex items-center gap-2 sm:gap-3 flex-wrap text-xs font-semibold tabular-nums">
                <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                  উন্নতি {toBn(termProgress.improvedCount)}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300">
                  কমেছে {toBn(termProgress.declinedCount)}
                </span>
                <span className="text-bd-green-700 dark:text-emerald-300 group-hover:underline no-print">
                  বিস্তারিত ›
                </span>
              </div>
            </div>
          </button>
        )}

        {/* Supplementary Academic Summary & Quick Actions */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 xl:gap-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-4 sm:p-5 shadow-soft">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              পাসের হার
            </p>
            <p className="text-2xl sm:text-3xl font-heading font-bold text-gray-900 dark:text-slate-100 mt-2 tabular-nums">
              {evaluated ? overallPass.toFixed(1) + "%" : "—"}
            </p>
            <div className="mt-2.5 h-1.5 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-bd-green-600 rounded-full transition-all duration-500"
                style={{ width: `${overallPass}%` }}
              />
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 font-medium mt-1.5">
              {toBn(passed)} জন পাস • {toBn(failed)} ফেল
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-4 sm:p-5 shadow-soft">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              A+ ও সার্বিক গড়
            </p>
            <p className="text-2xl sm:text-3xl font-heading font-bold text-gray-900 dark:text-slate-100 mt-2 tabular-nums">
              {totalStudents ? overallAvg.toFixed(1) + "%" : "—"}
            </p>
            <div className="mt-2.5 h-1.5 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gold rounded-full transition-all duration-500"
                style={{ width: `${overallAvg}%` }}
              />
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 font-medium mt-1.5">
              A+ {toBn(aPlus)} জন • মূল্যায়িত {toBn(evaluated)} জন
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-4 sm:p-5 shadow-soft">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              দ্রুত অ্যাকশন
            </p>
            <div className="mt-2.5 space-y-1.5">
              <Link
                to="/app/attendance"
                className="flex items-center justify-between text-xs font-semibold text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/50 p-1.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/40 transition-colors"
              >
                <span>দৈনিক উপস্থিতি গ্রহণ</span>
                <span>→</span>
              </Link>
              <Link
                to="/app/report-card"
                className="flex items-center justify-between text-xs font-semibold text-bd-green-800 dark:text-bd-green-300 hover:text-bd-green-900 dark:hover:text-bd-green-200 p-1.5 rounded-lg bg-bd-green-50/50 dark:bg-bd-green-950/40 hover:bg-bd-green-50 dark:hover:bg-bd-green-900/50 transition-colors"
              >
                <span>ফলাফল কার্ড প্রিন্ট</span>
                <span>→</span>
              </Link>
              <Link
                to="/app/import"
                className="flex items-center justify-between text-xs font-semibold text-gray-700 dark:text-slate-300 hover:text-gray-900 dark:hover:text-slate-100 p-1.5 rounded-lg bg-gray-50 dark:bg-slate-800 hover:bg-gray-100 dark:hover:bg-slate-700 transition-colors"
              >
                <span>এক্সেল ইমপোর্ট/ব্যাকআপ</span>
                <span>⤓</span>
              </Link>
            </div>
          </div>
        </div>

        {isEmpty ? (
          <div className="rounded-2xl border-2 border-dashed border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center">
            <EmptyIllustration className="w-40 h-32 mx-auto" />
            <h3 className="font-heading font-semibold text-gray-900 dark:text-slate-100 mt-4">
              এখনও কোনো শিক্ষার্থী নেই
            </h3>
            <p className="text-sm text-slate-700 dark:text-slate-300 mt-2 max-w-md mx-auto leading-relaxed">
              শ্রেণি তালিকা থেকে নতুন শিক্ষার্থী যোগ করুন অথবা Excel ফাইল আপলোড করুন।
            </p>
            <Link
              to="/app/roster"
              className="inline-flex mt-6 px-6 py-2.5 rounded-xl bg-bd-green-800 text-white text-sm font-semibold hover:bg-bd-green-900 transition-all shadow-sm"
            >
              প্রথম শিক্ষার্থী যোগ করুন →
            </Link>
          </div>
        ) : (
          <>
            {/* Master Class Performance Matrix (from v9 A4 Command Center) */}
            {activeTab === "matrix" && (
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 overflow-hidden shadow-soft">
                <div className="px-5 py-4 border-b border-gray-100 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h2 className="font-heading font-bold text-gray-900 dark:text-slate-100 text-base">
                      শ্রেণিভিত্তিক ফলাফল কমান্ড ম্যাট্রিক্স
                    </h2>
                    <p className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                      সর্বশেষ এক্সেল v9 A4 স্প্রেডশিট স্ট্রাকচার অনুযায়ী বাস্তবায়ন
                    </p>
                  </div>
                  <span className="text-xs px-2.5 py-1 rounded-full bg-bd-green-50 dark:bg-bd-green-950/40 text-bd-green-800 dark:text-bd-green-300 border border-bd-green-200 dark:border-bd-green-800/40 font-semibold">
                    {classSummaries.length} টি সক্রিয় শ্রেণি
                  </span>
                </div>
                {/* Mobile Responsive Class Cards (zero horizontal clipping or awkward wrapped headers) */}
                <div className="md:hidden p-3.5 sm:p-4 space-y-3">
                  {classSummaries.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-2xl border border-gray-200/90 dark:border-slate-800 bg-gray-50/50 dark:bg-slate-800/40 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-bd-green-800 text-white flex items-center justify-center text-xs font-heading font-bold shrink-0">
                            {c.id}
                          </span>
                          <div className="min-w-0">
                            <p className="font-heading font-bold text-sm text-gray-900 dark:text-slate-100 truncate">
                              {c.name}
                            </p>
                            <p className="text-xs text-slate-600 dark:text-slate-400">
                              {c.count} জন শিক্ষার্থী • {c.subjectCount} টি বিষয়
                            </p>
                          </div>
                        </div>
                        <span
                          className={`inline-flex shrink-0 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                            c.status === "Excellent"
                              ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800/60"
                              : c.status === "Good"
                                ? "bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-300 border-blue-300 dark:border-blue-800/60"
                                : c.status === "Review"
                                  ? "bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-800/60"
                                  : "bg-gray-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-gray-200 dark:border-slate-700"
                          }`}
                        >
                          {c.status === "Excellent" ? (
                            <span className="inline-flex items-center gap-1">
                              <CheckCircleIcon
                                size={12}
                                className="text-emerald-700 dark:text-emerald-400"
                              />
                              <span>Excellent</span>
                            </span>
                          ) : c.status === "Good" ? (
                            <span className="inline-flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-blue-700 dark:bg-blue-400" />
                              <span>Good</span>
                            </span>
                          ) : c.status === "Review" ? (
                            <span className="inline-flex items-center gap-1">
                              <AlertCircleIcon
                                size={12}
                                className="text-amber-700 dark:text-amber-400"
                              />
                              <span>Review</span>
                            </span>
                          ) : (
                            "—"
                          )}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 tabular-nums">
                        <div className="rounded-xl bg-white dark:bg-slate-900/80 border border-gray-200/70 dark:border-slate-800 px-3 py-2.5">
                          <p className="text-xs font-heading font-medium text-slate-600 dark:text-slate-400">
                            শ্রেণির গড়
                          </p>
                          <p className="text-base font-heading font-bold text-gray-900 dark:text-slate-100 mt-0.5">
                            {c.count ? `${c.avg.toFixed(1)}%` : "—"}
                          </p>
                        </div>
                        <div className="rounded-xl bg-white dark:bg-slate-900/80 border border-gray-200/70 dark:border-slate-800 px-3 py-2.5">
                          <p className="text-xs font-heading font-medium text-slate-600 dark:text-slate-400">
                            শীর্ষ গড়
                          </p>
                          <p className="text-base font-heading font-bold text-bd-green-800 dark:text-emerald-400 mt-0.5">
                            {c.topAvg ? `${c.topAvg.toFixed(1)}%` : "—"}
                          </p>
                        </div>
                        <div className="rounded-xl bg-white dark:bg-slate-900/80 border border-gray-200/70 dark:border-slate-800 px-3 py-2.5">
                          <div className="flex items-center justify-between gap-1">
                            <p className="text-xs font-heading font-medium text-slate-600 dark:text-slate-400">
                              পাসের হার
                            </p>
                            <span className="text-xs font-heading font-bold text-gray-900 dark:text-slate-100">
                              {c.count ? `${c.passRate.toFixed(0)}%` : "—"}
                            </span>
                          </div>
                          <div className="mt-2 w-full h-1.5 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-bd-green-600 rounded-full"
                              style={{ width: `${c.passRate}%` }}
                            />
                          </div>
                        </div>
                        <div className="rounded-xl bg-white dark:bg-slate-900/80 border border-gray-200/70 dark:border-slate-800 px-3 py-2.5">
                          <p className="text-xs font-heading font-medium text-slate-600 dark:text-slate-400">
                            A+ ও উন্নতি
                          </p>
                          <div className="mt-1 flex items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-full bg-gold/15 dark:bg-amber-950/50 text-yellow-950 dark:text-amber-200 font-bold text-xs">
                              A+ {c.aPlusCount}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                                c.needsCareCount > 0
                                  ? "bg-red-50 dark:bg-rose-950/50 text-red-800 dark:text-rose-300"
                                  : "bg-gray-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                              }`}
                            >
                              {c.needsCareCount}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-gray-200/70 dark:border-slate-800 flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-600 dark:text-slate-400 font-medium tabular-nums">
                          অগ্রগতি: {c.passedCount + c.failedCount}/{c.count}
                        </span>
                        <div className="flex items-center gap-2">
                          <Link
                            to={`/app/roster?classId=${c.id}`}
                            className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-800 dark:text-slate-200 text-xs font-heading font-semibold transition-colors"
                          >
                            রস্টার
                          </Link>
                          <Link
                            to={`/app/report-card?classId=${c.id}`}
                            className="px-3 py-1.5 rounded-lg bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs font-heading font-semibold transition-colors"
                          >
                            ফলাফল কার্ড
                          </Link>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Tablet & Desktop Matrix Table (single-line Hind Siliguri headers + sticky Class column) */}
                <div
                  tabIndex={0}
                  role="region"
                  aria-label="শ্রেণিভিত্তিক ফলাফল কমান্ড ম্যাট্রিক্স টেবিল"
                  className="hidden md:block overflow-x-auto focus-visible:outline-2 focus-visible:outline-emerald-700"
                >
                  <table className="w-full text-left border-collapse text-xs lg:text-sm">
                    <caption className="sr-only">
                      শ্রেণিভিত্তিক ফলাফল এবং পারফরম্যান্স সারাংশ
                    </caption>
                    <thead>
                      <tr className="bg-gray-50/90 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border-b border-gray-200 dark:border-slate-700 text-micro xl:text-xs font-heading">
                        <th className="sticky left-0 z-10 bg-gray-50 dark:bg-slate-800 px-3 py-3 font-semibold whitespace-nowrap border-r border-gray-200/70 dark:border-slate-700/70">
                          শ্রেণি
                        </th>
                        <th className="px-2 xl:px-2.5 py-3 font-semibold text-center whitespace-nowrap">
                          শিক্ষার্থী
                        </th>
                        <th className="px-2 xl:px-2.5 py-3 font-semibold text-center whitespace-nowrap">
                          বিষয়
                        </th>
                        <th className="px-2 xl:px-2.5 py-3 font-semibold text-center whitespace-nowrap">
                          গড় %
                        </th>
                        <th className="px-2 xl:px-2.5 py-3 font-semibold text-center whitespace-nowrap">
                          শীর্ষ %
                        </th>
                        <th className="px-2 xl:px-2.5 py-3 font-semibold text-center whitespace-nowrap">
                          A+
                        </th>
                        <th className="px-2 xl:px-2.5 py-3 font-semibold text-center whitespace-nowrap">
                          উন্নতি দরকার
                        </th>
                        <th className="px-2 xl:px-2.5 py-3 font-semibold text-center whitespace-nowrap">
                          পাসের হার
                        </th>
                        <th className="px-2 xl:px-2.5 py-3 font-semibold text-center whitespace-nowrap">
                          অগ্রগতি
                        </th>
                        <th className="px-2 xl:px-2.5 py-3 font-semibold text-center whitespace-nowrap">
                          অবস্থা
                        </th>
                        <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">
                          অ্যাকশন
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-slate-800 tabular-nums">
                      {classSummaries.map((c) => (
                        <tr
                          key={c.id}
                          className="group hover:bg-bd-green-50/20 dark:hover:bg-slate-800/50 transition-colors"
                        >
                          <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 group-hover:bg-bd-green-50/40 dark:group-hover:bg-slate-800 px-3 py-3 whitespace-nowrap border-r border-gray-100 dark:border-slate-800">
                            <div className="flex items-center gap-2">
                              <span className="w-6 h-6 rounded-lg bg-bd-green-800 text-white flex items-center justify-center text-xs font-bold shrink-0">
                                {c.id}
                              </span>
                              <span className="font-heading font-semibold text-gray-900 dark:text-slate-100">
                                {c.name}
                              </span>
                            </div>
                          </td>
                          <td className="px-2 xl:px-2.5 py-3 text-center font-medium text-gray-800 dark:text-slate-200 whitespace-nowrap">
                            {c.count} জন
                          </td>
                          <td className="px-2 xl:px-2.5 py-3 text-center text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {c.subjectCount} টি
                          </td>
                          <td className="px-2 xl:px-2.5 py-3 text-center font-semibold text-gray-900 dark:text-slate-100 whitespace-nowrap">
                            {c.count ? `${c.avg.toFixed(1)}%` : "—"}
                          </td>
                          <td className="px-2 xl:px-2.5 py-3 text-center font-bold text-bd-green-800 dark:text-emerald-400 whitespace-nowrap">
                            {c.topAvg ? `${c.topAvg.toFixed(1)}%` : "—"}
                          </td>
                          <td className="px-2 xl:px-2.5 py-3 text-center whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded-full bg-gold/15 dark:bg-amber-950/50 text-yellow-950 dark:text-amber-200 font-bold text-xs">
                              {c.aPlusCount}
                            </span>
                          </td>
                          <td className="px-2 xl:px-2.5 py-3 text-center whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-full text-xs font-semibold ${c.needsCareCount > 0 ? "bg-red-50 dark:bg-rose-950/50 text-red-800 dark:text-rose-300" : "bg-gray-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"}`}
                            >
                              {c.needsCareCount}
                            </span>
                          </td>
                          <td className="px-2 xl:px-2.5 py-3 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <span className="font-bold text-gray-900 dark:text-slate-100">
                                {c.count ? `${c.passRate.toFixed(0)}%` : "—"}
                              </span>
                              <div className="w-10 h-1.5 bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden hidden 2xl:block">
                                <div
                                  className="h-full bg-bd-green-600 rounded-full"
                                  style={{ width: `${c.passRate}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="px-2 xl:px-2.5 py-3 text-center text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            {c.passedCount + c.failedCount}/{c.count}
                          </td>
                          <td className="px-2 xl:px-2.5 py-3 text-center whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold border ${
                                c.status === "Excellent"
                                  ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800/60"
                                  : c.status === "Good"
                                    ? "bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-300 border-blue-300 dark:border-blue-800/60"
                                    : c.status === "Review"
                                      ? "bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-800/60"
                                      : "bg-gray-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-gray-200 dark:border-slate-700"
                              }`}
                            >
                              {c.status === "Excellent" ? (
                                <span className="inline-flex items-center gap-1">
                                  <CheckCircleIcon
                                    size={12}
                                    className="text-emerald-700 dark:text-emerald-400"
                                  />
                                  <span>Excellent</span>
                                </span>
                              ) : c.status === "Good" ? (
                                <span className="inline-flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-blue-700 dark:bg-blue-400" />
                                  <span>Good</span>
                                </span>
                              ) : c.status === "Review" ? (
                                <span className="inline-flex items-center gap-1">
                                  <AlertCircleIcon
                                    size={12}
                                    className="text-amber-700 dark:text-amber-400"
                                  />
                                  <span>Review</span>
                                </span>
                              ) : (
                                "—"
                              )}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <Link
                                to={`/app/roster?classId=${c.id}`}
                                className="px-2.5 py-1 rounded-lg bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-gray-700 dark:text-slate-200 text-xs font-medium transition-colors"
                              >
                                রস্টার
                              </Link>
                              <Link
                                to={`/app/report-card?classId=${c.id}`}
                                className="px-2.5 py-1 rounded-lg bg-bd-green-50 dark:bg-emerald-950/50 hover:bg-bd-green-100 dark:hover:bg-emerald-900/60 text-bd-green-800 dark:text-emerald-300 text-xs font-semibold transition-colors"
                              >
                                কার্ড
                              </Link>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Analytics & Charts View */}
            {activeTab === "analytics" && (
              <Suspense
                fallback={
                  <div className="h-72 flex items-center justify-center text-slate-500 font-medium">
                    চার্ট লোড হচ্ছে...
                  </div>
                }
              >
                <DashboardCharts
                  chartData={chartData}
                  gradeDist={gradeDist}
                  passed={passed}
                  failed={failed}
                  incomplete={incomplete}
                />
              </Suspense>
            )}

            {/* Class x Subject Performance Matrix */}
            <Suspense fallback={null}>
              <ClassSubjectMatrixCard
                classes={classes ?? []}
                students={students ?? []}
                term={selectedTerm}
                passMarkPct={passMarkPct}
              />
            </Suspense>

            {/* Cutting Edge Widgets Grid: Top Performers & Subject Competency */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              {/* Top High Achievers Leaderboard */}
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-4 lg:p-5 shadow-soft min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100 dark:border-slate-800 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <TrophyIcon size={16} className="text-amber-600 shrink-0" />
                    <h3 className="font-heading font-bold text-gray-900 dark:text-slate-100 text-sm">
                      শীর্ষ মেধাবী শিক্ষার্থী (Top Performers)
                    </h3>
                  </div>
                  <span className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                    সর্বোচ্চ গড় স্কোর
                  </span>
                </div>
                <div className="space-y-2.5">
                  {topAchievers.map((item, index) => (
                    <div
                      key={item.student.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-gray-50/70 dark:bg-slate-800/60 hover:bg-bd-green-50/30 dark:hover:bg-bd-green-950/30 transition-colors border border-gray-100 dark:border-slate-800"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                            index === 0
                              ? "bg-gold text-gray-900 shadow-sm"
                              : index === 1
                                ? "bg-gray-300 text-gray-900"
                                : index === 2
                                  ? "bg-amber-700 text-white"
                                  : "bg-gray-200 text-gray-900"
                          }`}
                        >
                          {index + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="font-semibold text-gray-900 dark:text-slate-100 text-xs sm:text-sm truncate">
                            {item.student.name}
                          </div>
                          <div className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                            শ্রেণি: {item.className} • রোল:{" "}
                            {toBn(item.student.roll)}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-bold text-bd-green-900 dark:text-emerald-300 text-xs sm:text-sm">
                          {item.avg.toFixed(2)}%
                        </div>
                        <span className="inline-block px-2 py-0.5 rounded-full bg-bd-green-100 dark:bg-emerald-950/60 text-bd-green-900 dark:text-emerald-300 font-bold text-xs">
                          {item.grade}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Subject Competency & Skill Gap Breakdown */}
              <section className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-4 lg:p-5 shadow-soft min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100 dark:border-slate-800 mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-bd-green-700 dark:text-emerald-400 text-base">
                      ■
                    </span>
                    <h3 className="font-heading font-bold text-gray-900 dark:text-slate-100 text-sm">
                      বিষয়ভিত্তিক পারফরম্যান্স ও দক্ষতা
                    </h3>
                  </div>
                  <span className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                    গড় ও পাসের হার
                  </span>
                </div>
                <div className="space-y-3">
                  {subjectStats.map((subj) => (
                    <div key={subj.name} className="space-y-1">
                      <div className="flex justify-between text-xs font-semibold text-gray-800 dark:text-slate-200">
                        <span>{subj.name}</span>
                        <span className="text-slate-700 dark:text-slate-300 font-medium">
                          গড়:{" "}
                          <b className="text-bd-green-800 dark:text-emerald-400">
                            {subj.avgPct.toFixed(1)}%
                          </b>{" "}
                          • পাস:{" "}
                          <b className="text-gray-900 dark:text-slate-100">
                            {subj.passRate.toFixed(0)}%
                          </b>
                        </span>
                      </div>
                      <div className="h-2 w-full bg-gray-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            subj.passRate >= 80
                              ? "bg-bd-green-600"
                              : subj.passRate >= 60
                                ? "bg-emerald-500"
                                : subj.passRate >= 40
                                  ? "bg-amber-500"
                                  : "bg-red-500"
                          }`}
                          style={{ width: `${subj.passRate}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Subject-wise Marks Entry Completion Tracker */}
            <MarksCompletionTrackerWidget
              classes={classes ?? []}
              students={students ?? []}
            />

            {/* Attendance Best Trending Widget */}
            <AttendanceTrendWidget
              students={students ?? []}
              classes={classes ?? []}
              attendanceRecords={attendanceRecords ?? []}
              allowQuickUpdate
            />

            {/* NCTB 2026 At-Risk Guardian Outreach Widget */}
            <AtRiskGuardianWidget
              students={students ?? []}
              classes={classes ?? []}
              scale={scale ?? []}
              attendanceRecords={attendanceRecords ?? []}
              schoolName={school?.name}
            />
          </>
        )}
      </div>
      {showInspectionReport && (
        <Suspense fallback={null}>
          <SchoolInspectionReportModal
            isOpen={showInspectionReport}
            school={school}
            classes={classes ?? []}
            students={students ?? []}
            attendanceRecords={attendanceRecords ?? []}
            scale={scale ?? []}
            onClose={() => setShowInspectionReport(false)}
          />
        </Suspense>
      )}
      {showRemedialRegister && (
        <Suspense fallback={null}>
          <RemedialRegisterModal
            isOpen={showRemedialRegister}
            school={school}
            classes={classes ?? []}
            students={students ?? []}
            attendanceRecords={attendanceRecords ?? []}
            mtrRecords={mtrRecords ?? []}
            scale={scale ?? []}
            onClose={() => setShowRemedialRegister(false)}
          />
        </Suspense>
      )}
      {drilldownMode && (
        <Suspense fallback={null}>
          <DashboardDrilldownModal
            mode={drilldownMode}
            term={selectedTerm}
            classes={classes ?? []}
            evaluations={studentEvaluations}
            termProgress={termProgress}
            schoolName={school?.name}
            onClose={() => setDrilldownMode(null)}
          />
        </Suspense>
      )}
    </>
  );
}

import { useState, useMemo, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import { CLASS_NAMES } from "../lib/classes";
import {
  calculateAverage,
  calculateResult,
  lookupGpaAndGrade,
} from "../lib/calculations";
import { getFLSkills, type FLNPhase, type FLNSubject } from "../lib/flnSkills";
import { parseLocalizedNumber } from "../lib/numerals";
import { SCHOOL_ID } from "../lib/schoolScope";
import { exportCsv, downloadCsv } from "../lib/importCsv";
import {
  clearBrowserCachePreservingData,
  manualFactoryReset,
} from "../lib/factoryReset";
import { FLNMarkEntryModal } from "../components/FLNMarkEntryModal";
import { AttendanceWidget } from "../components/AttendanceWidget";
import DataEntryConsole from "./DataEntryConsole";
import type { ClassConfig, Student } from "../types";
import { FLN10SkillEntryPanel } from "../components/FLN10SkillEntryPanel";
import { SkillGapHeatmapSection } from "../components/SkillGapHeatmapSection";
import { AttendanceTrendWidget } from "../components/AttendanceTrendWidget";
import {
  FileTextIcon,
  TrashIcon,
  CheckIcon,
  SearchIcon,
  ChevronDownIcon,
  AppLogoMark,
  DataEntryIcon,
} from "../components/Icons";

// FLN Command Center — dark navy #020617, grid, teal #06b6d4, gold #f59e0b.
// Every number on this screen is computed live from IndexedDB.

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
function toBn(n: number | string): string {
  return String(n).replace(/\d/g, (d) => BN_DIGITS[parseInt(d, 10)]);
}

export default function FLNCommandCenter() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const schoolId = profile?.school?.id || profile?.school_id || SCHOOL_ID;
  const [time, setTime] = useState(new Date());
  const [search, setSearch] = useState("");
  const [filterClass, setFilterClass] = useState<number | "all">("all");
  const [flnClassId, setFlnClassId] = useState<number>(1);
  const [flnSubject, setFlnSubject] = useState<FLNSubject>("bangla");
  const [flnPhase, setFlnPhase] = useState<FLNPhase>("baseline");
  const [selectedSkillKeys, setSelectedSkillKeys] = useState<string[]>(() =>
    getFLSkills("bangla").map((s) => s.key),
  );
  const [surveyClass, setSurveyClass] = useState(1);
  const [surveyRoll, setSurveyRoll] = useState("");
  const [surveyError, setSurveyError] = useState("");
  const [exportBusy, setExportBusy] = useState(false);
  const [entryModal, setEntryModal] = useState<{
    classId: number;
    studentId?: string;
  } | null>(null);

  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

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
  const scale = useLiveQuery(
    () =>
      schoolId
        ? db.gradingScale.where("schoolId").equals(schoolId).toArray()
        : db.gradingScale.toArray(),
    [schoolId],
  );
  const flnRecords = useLiveQuery(
    () =>
      schoolId
        ? db.flnPhases.where("schoolId").equals(schoolId).toArray()
        : db.flnPhases.toArray(),
    [schoolId],
  );
  const school = useLiveQuery(() => db.school.get("school"));

  const classMap = useMemo(() => {
    const m = new Map<number, ClassConfig>();
    for (const c of classes ?? []) m.set(c.id, c);
    return m;
  }, [classes]);

  // Per-student assessment state, derived live (no hardcoded numbers anywhere).
  const assessed = useMemo(() => {
    const list = students ?? [];
    const ready = scale && scale.length > 0;
    let achieved = 0;
    let atRisk = 0;
    let pending = 0;
    for (const s of list) {
      const cc = classMap.get(s.classId);
      if (!cc || !ready) {
        pending++;
        continue;
      }
      const result = calculateResult(s, cc, scale);
      if (result === "Incomplete") {
        pending++;
        continue;
      }
      const avg = calculateAverage(s, cc);
      if (avg >= 80) achieved++;
      if (avg < 50) atRisk++;
    }
    return { achieved, atRisk, pending };
  }, [students, classMap, scale]);

  const totalStudents = students?.length ?? 0;
  const overallPct = useMemo(() => {
    const list = students ?? [];
    if (list.length === 0 || !scale || scale.length === 0) return null;
    let sum = 0;
    let n = 0;
    for (const s of list) {
      const cc = classMap.get(s.classId);
      if (!cc) continue;
      sum += calculateAverage(s, cc);
      n++;
    }
    return n ? sum / n : null;
  }, [students, classMap, scale]);
  const overallGrade =
    overallPct != null && scale && scale.length > 0
      ? lookupGpaAndGrade(overallPct, scale)
      : null;

  const filteredStudents = useMemo(() => {
    let list: Student[] = students ?? [];
    if (filterClass !== "all") {
      list = list.filter((s) => s.classId === filterClass);
    }
    if (search.trim()) {
      // NFC on both sides: stored names are largely NFD (xlsx source) while
      // typed queries are usually NFC — canonicalize so matches aren't missed.
      const q = search.normalize("NFC").toLowerCase();
      list = list.filter(
        (s) =>
          s.name.normalize("NFC").toLowerCase().includes(q) ||
          String(s.roll).includes(q),
      );
    }
    return [...list].sort(
      (a, b) => a.classId - b.classId || (a.roll || 0) - (b.roll || 0),
    );
  }, [students, filterClass, search]);

  const studentListByClass = useMemo(() => {
    const map = new Map<number, Student[]>();
    for (const s of students ?? []) {
      const arr = map.get(s.classId);
      if (arr) arr.push(s);
      else map.set(s.classId, [s]);
    }
    return map;
  }, [students]);

  const countInClass = (classId: number) =>
    studentListByClass.get(classId)?.length ?? 0;

  // Only classes with enrolled students belong in the active operational view (classes 1-5 for primary school)
  const activeClasses = useMemo(() => {
    const list = (classes ?? []).filter(
      (c) => (studentListByClass.get(c.id)?.length ?? 0) > 0,
    );
    return list.length > 0 ? list : (classes ?? []);
  }, [classes, studentListByClass]);

  // Keep FLN entry class synced with available classes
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

  // Action feed: per-class "মূল্যায়ন বাকি" counts for active classes (suppresses empty 0/0 rows)
  const actionFeed = useMemo(() => {
    return (classes ?? [])
      .map((c) => {
        const list = studentListByClass.get(c.id) ?? [];
        let pending = 0;
        if (scale && scale.length > 0) {
          for (const s of list) {
            if (calculateResult(s, c, scale) === "Incomplete") pending++;
          }
        } else {
          pending = list.length;
        }
        return { id: c.id, name: c.name, total: list.length, pending };
      })
      .filter((a) => a.total > 0);
  }, [classes, studentListByClass, scale]);

  const totalPendingInActionFeed = useMemo(() => {
    return actionFeed.reduce((sum, a) => sum + a.pending, 0);
  }, [actionFeed]);

  const weakestSkills = useMemo(() => {
    // Subject-wise average across the school — the lowest ones surface here.
    if (!scale || scale.length === 0) return [];
    const sums = new Map<string, { sum: number; n: number }>();
    for (const s of students ?? []) {
      const cc = classMap.get(s.classId);
      if (!cc) continue;
      for (const subj of cc.subjects) {
        if (subj.fullMarks <= 0) continue;
        const m = s.marks?.[subj.name];
        if (m == null) continue;
        const e = sums.get(subj.name) ?? { sum: 0, n: 0 };
        e.sum += (m / subj.fullMarks) * 100;
        e.n++;
        sums.set(subj.name, e);
      }
    }
    return [...sums.entries()]
      .map(([name, e]) => ({ name, avg: e.n ? e.sum / e.n : 0, n: e.n }))
      .filter((x) => x.n > 0)
      .sort((a, b) => a.avg - b.avg)
      .slice(0, 4);
  }, [students, classMap, scale]);

  function openClassEntryModal(targetClassId: number) {
    const cls = classMap.get(targetClassId);
    const list = [...(studentListByClass.get(targetClassId) ?? [])].sort(
      (a, b) => (a.roll || 0) - (b.roll || 0),
    );
    const firstPending =
      cls && scale && scale.length > 0
        ? list.find((s) => calculateResult(s, cls, scale) === "Incomplete")
        : undefined;
    setEntryModal({
      classId: targetClassId,
      studentId: (firstPending ?? list[0])?.id,
    });
  }
  function openSurveyProfile() {
    setSurveyError("");
    const parsedRoll = parseLocalizedNumber(surveyRoll);
    const roll = parsedRoll == null ? NaN : parsedRoll;
    if (!Number.isInteger(roll) || roll < 1) {
      setSurveyError("সঠিক রোল নম্বর দিন");
      return;
    }
    const found = (students ?? []).find(
      (s) => s.classId === surveyClass && s.roll === roll,
    );
    if (!found) {
      setSurveyError(
        `ক্লাস ${CLASS_NAMES[surveyClass] ?? surveyClass}-এ রোল ${roll} পাওয়া যায়নি`,
      );
      return;
    }
    navigate(
      `/app/report-card?classId=${found.classId}&studentId=${encodeURIComponent(found.id)}`,
    );
  }

  async function handleExport() {
    setExportBusy(true);
    try {
      const csv = await exportCsv();
      downloadCsv(
        csv,
        `fln-action-brief-${new Date().toISOString().slice(0, 10)}.csv`,
      );
    } catch {
      setSurveyError("এক্সপোর্ট করার মতো কোনো শিক্ষার্থী নেই");
      setTimeout(() => setSurveyError(""), 3000);
    } finally {
      setExportBusy(false);
    }
  }

  async function handleClearCacheRefresh() {
    await clearBrowserCachePreservingData();
    window.location.reload();
  }

  async function handleReset() {
    if (!window.confirm("সব তথ্য মুছে ফেলবেন? এই কাজটি ফিরিয়ে আনা যাবে না।"))
      return;
    const typed = window.prompt("নিশ্চিত করতে RESET লিখুন");
    if (typed !== "RESET") return;
    await manualFactoryReset();
  }

  const timeStr = time.toLocaleTimeString("bn-BD", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const bnTime = toBn(timeStr);

  const radius = 76;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    overallPct != null
      ? circumference -
        (Math.min(100, Math.max(0, overallPct)) / 100) * circumference
      : circumference;

  return (
    <div className="space-y-6 md:space-y-8">
      {/* Hero Header */}
      <div className="rounded-2xl md:rounded-3xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-6 md:p-8 shadow-sm relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-emerald-50 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20 opacity-60" />
        <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <AppLogoMark size={32} />
              <p className="font-heading font-semibold text-sm text-emerald-800 dark:text-emerald-300">
                {school?.name || "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়"}
              </p>
            </div>
            <h2
              lang="en"
              className="text-xs font-heading font-bold uppercase tracking-widest text-emerald-700 dark:text-emerald-400 mb-1"
            >
              FLN COMMAND CENTER
            </h2>
            <h1 className="text-2xl md:text-3xl font-heading font-extrabold text-slate-900 dark:text-slate-100">
              মৌলিক সাক্ষরতা ও সংখ্যাজ্ঞান পর্যবেক্ষণ কেন্দ্র
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
              <span>
                শিক্ষাবর্ষ{" "}
                {toBn(school?.academicYear || new Date().getFullYear())}
              </span>
              <span>•</span>
              <span>লাইভ মূল্যায়ন মনিটরিং</span>
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2.5 shrink-0">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300 text-xs font-medium shadow-sm shrink-0">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>লাইভ ডেটা • লোকাল DB</span>
            </div>
            <div className="text-sm font-semibold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center w-[140px] shrink-0 select-none shadow-xs">
              <span className="text-slate-600 dark:text-slate-200 text-xs mr-1 font-normal">
                সময়:
              </span>
              <span className="font-mono tabular-nums text-sm font-bold text-slate-800 dark:text-slate-200 inline-block w-[66px] text-center">
                {bnTime}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Gauge & KPI Bento Card — Bangladesh Flag Theme */}
      <div className="rounded-2xl md:rounded-3xl bd-flag-cockpit border border-emerald-500/30 p-6 md:p-8 shadow-2xl shadow-emerald-950/50 relative overflow-hidden text-white">
        {/* Animated Emerald Aura & Drift Layers */}
        <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-emerald-400/20 blur-3xl pointer-events-none animate-bd-drift-1" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full bg-teal-300/15 blur-3xl pointer-events-none animate-bd-drift-2" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-full bg-[radial-gradient(ellipse_at_center,rgba(4,120,87,0.25)_0%,transparent_70%)] pointer-events-none" />

        {/* Subtle Decorative Grid Pattern */}
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.03)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.03)_1px,transparent_1px)] bg-[size:28px_28px] pointer-events-none opacity-40" />

        <div className="relative z-10 flex flex-col items-center">
          {/* BD Flag Thematic Badge */}
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/20 text-emerald-100 text-xs font-semibold shadow-sm mb-2">
            <span className="w-2.5 h-2.5 rounded-full bg-danger shadow-[0_0_10px_#f42a41] animate-pulse" />
            <span>বাংলাদেশ জাতীয় শিক্ষাক্রম • FLN সার্বিক মানদণ্ড</span>
          </div>

          {/* Bangladesh Flag Theme: Glowing Red Sun Circular Progress Gauge */}
          <div className="relative w-56 h-56 md:w-64 md:h-64 flex items-center justify-center my-3 group">
            {/* Ambient Red Sun Glow Behind Gauge */}
            <div className="absolute inset-4 rounded-full bg-gradient-to-tr from-[#dc2626] to-[#f42a41] blur-2xl opacity-35 animate-bd-sun pointer-events-none" />

            <svg
              className="w-full h-full transform -rotate-90 relative z-10"
              viewBox="0 0 200 200"
            >
              <defs>
                <radialGradient id="bdRedSunCore" cx="42%" cy="42%" r="58%">
                  <stop offset="0%" stopColor="#ff4d61" />
                  <stop offset="55%" stopColor="#f42a41" />
                  <stop offset="100%" stopColor="#b91c1c" />
                </radialGradient>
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

              {/* Outer Track Ring with subtle translucent contrast */}
              <circle
                cx="100"
                cy="100"
                r={radius}
                className="text-white/15"
                strokeWidth="12"
                stroke="currentColor"
                fill="transparent"
              />

              {/* Iconic BD Red Sun Center Disc */}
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

              {/* Outer Progress Ring */}
              {overallPct != null && (
                <circle
                  cx="100"
                  cy="100"
                  r={radius}
                  stroke="url(#bdRedProgressStroke)"
                  filter="url(#bdSunGlowFilter)"
                  strokeWidth="13"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="round"
                  fill="transparent"
                  className="transition-all duration-1000 ease-out"
                />
              )}
            </svg>

            {/* Inner Content inside Red Sun */}
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center text-center p-4 select-none">
              {overallPct != null ? (
                <>
                  <span className="text-3xl md:text-4xl lg:text-5xl font-heading font-extrabold text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)]">
                    {toBn(overallPct.toFixed(1))}%
                  </span>
                  <div className="mt-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md border border-white/35 text-white text-xs font-bold shadow-md">
                    <span>সার্বিক গড়</span>
                    {overallGrade && (
                      <>
                        <span className="opacity-70">•</span>
                        <span>গ্রেড {overallGrade.grade}</span>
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

          {/* Stats Row — 5-stat Unified HUD (Styled for BD Flag Theme) */}
          <div className="mt-8 grid grid-cols-2 sm:grid-cols-5 gap-3 w-full max-w-4xl">
            <div className="rounded-2xl border border-white/15 bg-white/10 backdrop-blur-md p-4 text-center hover:bg-white/15 hover:border-white/30 transition-all shadow-sm">
              <div className="text-2xl font-bold font-heading text-white">
                {toBn(totalStudents)}
              </div>
              <div className="text-xs font-medium text-emerald-100/80 mt-1">
                মোট শিক্ষার্থী
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/15 backdrop-blur-md p-4 text-center hover:bg-emerald-500/25 hover:border-emerald-400/50 transition-all shadow-sm">
              <div className="text-2xl font-bold font-heading text-emerald-200">
                {toBn(activeClasses.length)}
              </div>
              <div className="text-xs font-medium text-emerald-100/80 mt-1">
                সক্রিয় শ্রেণি
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/25 backdrop-blur-md p-4 text-center hover:bg-emerald-500/35 transition-all shadow-sm">
              <div className="text-2xl font-bold font-heading text-emerald-100">
                {toBn(assessed.achieved)}
              </div>
              <div className="text-xs font-medium text-emerald-100 mt-1">
                অর্জিত (৮০%+)
              </div>
            </div>
            <div className="rounded-2xl border border-rose-400/40 bg-rose-500/20 backdrop-blur-md p-4 text-center hover:bg-rose-500/30 transition-all shadow-sm">
              <div className="text-2xl font-bold font-heading text-rose-200">
                {toBn(assessed.atRisk)}
              </div>
              <div className="text-xs font-medium text-rose-100 mt-1">
                ঝুঁকিপূর্ণ (&lt;৫০%)
              </div>
            </div>
            <div className="rounded-2xl border border-amber-400/40 bg-amber-500/20 backdrop-blur-md p-4 text-center col-span-2 sm:col-span-1 hover:bg-amber-500/30 transition-all shadow-sm">
              <div className="text-2xl font-bold font-heading text-amber-200">
                {toBn(assessed.pending)}
              </div>
              <div className="text-xs font-medium text-amber-100 mt-1">
                মূল্যায়ন বাকি
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Attendance Best Trending Widget — live from IndexedDB */}
      <AttendanceTrendWidget
        students={students ?? []}
        classes={activeClasses}
        allowQuickUpdate
      />

      {/* FLN 10-Skill Direct Data Entry Panel */}
      <FLN10SkillEntryPanel
        classId={flnClassId}
        onClassChange={(id) => {
          setFlnClassId(id);
          setFilterClass(id);
        }}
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

      {/* Live FLN 10-Skill Gap Heatmap (auto-updates from FLN entries above) */}
      <SkillGapHeatmapSection
        students={students ?? []}
        flnRecords={flnRecords ?? []}
        classes={activeClasses}
        subject={flnSubject}
        onSubjectChange={handleFlnSubjectChange}
        phase={flnPhase}
        onPhaseChange={setFlnPhase}
        selectedSkillKeys={selectedSkillKeys}
      />

      {/* Baseline Survey — opens real student profile */}
      <div className="rounded-2xl md:rounded-3xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-5 md:p-6 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-heading font-bold text-base text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold text-sm border border-emerald-100 dark:border-emerald-900/50">
              <SearchIcon size={16} />
            </span>
            বেইজলাইন সার্ভে
          </h3>
          <span className="text-xs px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-medium">
            যেকোনো শ্রেণি · যেকোনো সময়
          </span>
        </div>

        <div className="grid md:grid-cols-3 gap-3">
          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              শ্রেণি নির্বাচন করুন
            </span>
            <div className="mt-1.5 relative">
              <select
                value={surveyClass}
                onChange={(e) => setSurveyClass(Number(e.target.value))}
                className="w-full appearance-none rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50/80 dark:bg-slate-800/50 px-4 py-3 pr-10 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
              >
                {(classes ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 pointer-events-none">
                <ChevronDownIcon className="w-4 h-4" />
              </span>
            </div>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              রোল নম্বর
            </span>
            <input
              value={surveyRoll}
              onChange={(e) => setSurveyRoll(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") openSurveyProfile();
              }}
              inputMode="numeric"
              placeholder="যেমন: ৭"
              className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50/80 dark:bg-slate-800/50 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
            />
          </label>
          <div className="flex items-end">
            <button
              onClick={openSurveyProfile}
              className="w-full rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white font-semibold py-3 text-sm transition-colors shadow-sm"
            >
              শিক্ষার্থীর প্রোফাইল খুলুন →
            </button>
          </div>
        </div>
        {surveyError && (
          <p
            className="mt-3 text-sm text-rose-600 dark:text-rose-400 font-medium"
            role="alert"
          >
            {surveyError}
          </p>
        )}
      </div>

      {/* Filter Bar — working class filter */}
      <div
        tabIndex={0}
        role="region"
        aria-label="শ্রেণিভিত্তিক ফিল্টার বোতাম তালিকা"
        className="flex gap-2 overflow-x-auto pb-1"
      >
        <button
          onClick={() => setFilterClass("all")}
          className={`px-4 py-2.5 rounded-xl font-medium text-sm shrink-0 transition-all ${
            filterClass === "all"
              ? "bg-bd-green-900 text-white shadow-sm font-semibold"
              : "border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50"
          }`}
        >
          সকল শ্রেণি
          <span
            className={`ml-1.5 text-xs ${filterClass === "all" ? "text-white" : "text-slate-700 dark:text-slate-300 font-semibold"}`}
          >
            ({toBn(totalStudents)} জন)
          </span>
        </button>
        {(activeClasses ?? []).map((c) => (
          <button
            key={c.id}
            onClick={() => {
              const nextFilter = filterClass === c.id ? "all" : c.id;
              setFilterClass(nextFilter);
              if (nextFilter !== "all") {
                setFlnClassId(nextFilter);
              }
            }}
            className={`px-4 py-2.5 rounded-xl text-sm shrink-0 transition-all ${
              filterClass === c.id
                ? "bg-bd-green-900 text-white shadow-sm font-semibold"
                : "border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50"
            }`}
          >
            <span className="font-medium">{c.name}</span>
            <span
              className={`ml-1.5 text-xs ${filterClass === c.id ? "text-white" : "text-slate-700 dark:text-slate-300 font-semibold"}`}
            >
              ({toBn(countInClass(c.id))} জন)
            </span>
          </button>
        ))}
      </div>

      {/* Student Grid */}
      <div className="rounded-2xl md:rounded-3xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
        <div className="p-4 md:p-5 border-b border-slate-100 dark:border-b border-slate-800 flex flex-wrap gap-3 items-center justify-between">
          <h3 className="font-heading font-bold text-base text-slate-900 dark:text-slate-100">
            শিক্ষার্থী তালিকা
          </h3>
          <span className="text-xs px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold">
            {filterClass === "all"
              ? "সকল শ্রেণি"
              : (CLASS_NAMES[filterClass] ?? `ক্লাস ${filterClass}`)}{" "}
            · {toBn(filteredStudents.length)} জন
          </span>
        </div>

        <div className="p-4 md:p-5 space-y-4">
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-600 dark:text-slate-400">
              ⌕
            </span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="নাম বা রোল দিয়ে খুঁজুন..."
              aria-label="শিক্ষার্থী খুঁজুন"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50/80 dark:bg-slate-800/50 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-600 dark:placeholder:text-slate-500 focus:border-emerald-600 focus:bg-white dark:focus:bg-slate-800 focus:outline-none"
            />
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="শিক্ষার্থী তালিকা কার্ড গ্রিড"
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 max-h-[480px] overflow-y-auto pr-1 custom-scrollbar"
          >
            {filteredStudents.slice(0, 24).map((s) => (
              <button
                key={s.id}
                onClick={() =>
                  setEntryModal({ classId: s.classId, studentId: s.id })
                }
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30 p-3 text-center hover:border-emerald-300 hover:bg-emerald-50/30 hover:shadow-sm transition-all group"
              >
                <div className="w-11 h-11 rounded-full bg-emerald-100/80 dark:bg-emerald-900/80 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200 flex items-center justify-center mx-auto text-sm font-bold group-hover:bg-emerald-200/80 transition-colors">
                  {s.name.charAt(0)}
                </div>
                <div className="mt-2 font-medium text-slate-900 dark:text-slate-100 text-xs truncate">
                  {s.name}
                </div>
                <div className="mt-0.5 text-xs text-slate-700 dark:text-slate-300 font-medium">
                  {CLASS_NAMES[s.classId] || `ক্লাস ${s.classId}`} · রোল{" "}
                  {toBn(s.roll)}
                </div>
              </button>
            ))}
            {filteredStudents.length === 0 && (
              <div className="col-span-full py-12 text-center text-sm text-slate-700 dark:text-slate-300 font-medium">
                {totalStudents === 0
                  ? "এখনও কোনো শিক্ষার্থী নেই — তালিকা থেকে যোগ করুন"
                  : "কোনো শিক্ষার্থী পাওয়া যায়নি"}
              </div>
            )}
          </div>
          {filteredStudents.length > 24 && (
            <button
              onClick={() => navigate("/app/search")}
              className="w-full py-2.5 text-sm text-emerald-800 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-300 font-semibold transition-colors text-center"
            >
              আরও {toBn(filteredStudents.length - 24)} জন দেখুন →
            </button>
          )}
        </div>
      </div>

      {/* Action Feed */}
      <div className="rounded-2xl md:rounded-3xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-5 md:p-6 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-heading font-bold text-base text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-amber-100 dark:bg-amber-900/30 text-amber-950 dark:text-amber-200 flex items-center justify-center text-xs font-bold">
              !
            </span>
            অ্যাকশন ফিড
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/20 text-amber-950 dark:text-amber-200 font-bold">
              {toBn(totalPendingInActionFeed)} টি বাকি
            </span>
          </h3>
          {totalPendingInActionFeed === 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-900/50 px-3 py-1 rounded-full">
              <span>সকল শ্রেণির মূল্যায়ন সম্পন্ন</span>
              <CheckIcon
                size={12}
                className="text-emerald-700 dark:text-emerald-400"
              />
            </span>
          )}
        </div>

        <div className="space-y-2.5">
          {actionFeed.map((a) => (
            <button
              key={a.id}
              onClick={() => openClassEntryModal(a.id)}
              className={`w-full text-left flex items-center justify-between rounded-xl border px-4 py-3 transition-colors ${
                a.pending > 0
                  ? "border-amber-200/80 dark:border-amber-900/50 border-l-4 border-l-amber-500 bg-amber-50/20 dark:bg-amber-950/20 hover:bg-amber-50/50 dark:hover:bg-amber-950/40"
                  : "border-emerald-200/80 dark:border-emerald-900/50 border-l-4 border-l-emerald-500 bg-emerald-50/20 dark:bg-emerald-950/20 hover:bg-emerald-50/50 dark:hover:bg-emerald-950/40"
              }`}
            >
              <div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 text-sm flex items-center gap-2">
                  <span>
                    {a.name} —{" "}
                    {a.pending > 0 ? "মূল্যায়ন প্রয়োজন" : "মূল্যায়ন সম্পন্ন"}
                  </span>
                  {a.pending === 0 && (
                    <CheckIcon
                      size={13}
                      className="text-emerald-700 shrink-0"
                    />
                  )}
                </div>
                <div className="text-xs text-slate-700 dark:text-slate-300 font-medium mt-0.5">
                  {a.pending > 0
                    ? "এখনও মার্ক এন্ট্রি শেষ হয়নি"
                    : "সব শিক্ষার্থীর মার্ক এন্ট্রি হয়েছে"}
                </div>
              </div>
              <div
                className={`text-base font-bold ${a.pending > 0 ? "text-amber-950 dark:text-amber-300" : "text-emerald-800 dark:text-emerald-400"}`}
              >
                {toBn(a.pending)}/{toBn(a.total)}
              </div>
            </button>
          ))}
          {actionFeed.length === 0 && (
            <p className="text-sm text-slate-700 dark:text-slate-300 font-medium">
              কোনো সক্রিয় শ্রেণি নেই
            </p>
          )}
        </div>
      </div>

      {/* Skill-Gap Analysis */}
      <div className="rounded-2xl md:rounded-3xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-5 md:p-6 shadow-sm">
        <h3 className="font-heading font-bold text-base text-slate-900 dark:text-slate-100 mb-3">
          স্কিল-গ্যাপ বিশ্লেষণ
        </h3>
        {weakestSkills.length === 0 ? (
          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed font-medium">
            তথ্য এন্ট্রি শুরু হলে এখানে সবচেয়ে দুর্বল বিষয় ও দক্ষতা মাত্রাগুলো দেখা যাবে।
          </p>
        ) : (
          <div className="space-y-3">
            {weakestSkills.map((w) => (
              <div key={w.name}>
                <div className="flex items-center justify-between text-sm mb-1.5">
                  <span className="text-slate-800 dark:text-slate-200 font-semibold">
                    {w.name}
                  </span>
                  <span className="font-bold text-emerald-800 dark:text-emerald-200">
                    {toBn(w.avg.toFixed(1))}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-500 to-emerald-600 transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, w.avg))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Attendance Widget */}
      <AttendanceWidget
        classes={activeClasses}
        students={students ?? []}
        schoolId={schoolId}
      />

      {/* Embedded Number Entry Section (reuses DataEntryConsole) */}
      <section
        aria-label="নম্বর এন্ট্রি"
        className="rounded-2xl md:rounded-3xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-5 md:p-6 shadow-sm space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-heading font-bold text-base text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 flex items-center justify-center border border-emerald-100 dark:border-emerald-900/50">
              <DataEntryIcon size={16} />
            </span>
            নম্বর এন্ট্রি
          </h3>
          <span className="text-xs px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-medium">
            টার্ম নম্বর এন্ট্রি ও অটো-সেভ
          </span>
        </div>
        <DataEntryConsole embedded />
      </section>
      {/* Action Buttons */}
      <div className="flex flex-col sm:flex-row gap-3">
        <button
          onClick={handleExport}
          disabled={exportBusy}
          className="flex-1 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 disabled:opacity-50 text-slate-800 dark:text-slate-200 py-3.5 px-4 flex items-center justify-center gap-2 text-sm font-semibold shadow-sm transition-colors"
        >
          <FileTextIcon
            size={16}
            className="text-slate-600 dark:text-slate-400"
          />
          <span>
            {exportBusy
              ? "এক্সপোর্ট হচ্ছে…"
              : "সাপ্তাহিক অ্যাকশন ব্রিফ এক্সপোর্ট (CSV)"}
          </span>
        </button>
        <button
          type="button"
          onClick={() => void handleClearCacheRefresh()}
          className="rounded-xl border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-900/20 text-sky-800 dark:text-sky-300 py-3 px-4 flex items-center justify-center gap-2 text-sm font-semibold transition-colors"
        >
          <span>ক্যাশ পরিষ্কার ও রিফ্রেশ</span>
        </button>
        <button
          onClick={handleReset}
          className="rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-900/20 text-rose-700 dark:text-rose-300 py-3 px-4 flex items-center justify-center gap-2 text-sm font-semibold transition-colors"
        >
          <TrashIcon size={16} className="text-rose-600 dark:text-rose-400" />
          <span>ডেটা রিসেট</span>
        </button>
      </div>

      {/* Footer Info */}
      <p className="text-center text-xs text-slate-700 dark:text-slate-300 font-medium py-2">
        ১০০% অফলাইন • স্থানীয় ব্রাউজার IndexedDB স্টোরেজ • ডেটা সুরক্ষিত
      </p>

      {entryModal && (
        <FLNMarkEntryModal
          initialClassId={entryModal.classId}
          initialStudentId={entryModal.studentId}
          students={students ?? []}
          classes={classes ?? []}
          schoolId={schoolId}
          onClose={() => setEntryModal(null)}
        />
      )}
    </div>
  );
}

import { useEscapeKey } from "../../hooks/useEscapeKey";
import { useMemo, useState } from "react";
import {
  calculateAnnualMeritRank,
  calculateAnnualSummary,
  calculateAverage,
  calculateMeritRank,
  calculateResult,
  calculateTotal,
  getActiveSubjects,
  lookupGpaAndGrade,
} from "../../lib/calculations";
import { toBn } from "../../lib/numerals";
import { validateLogoDataUrl } from "../../lib/sanitization";
import type {
  ClassConfig,
  GradingScaleRow,
  School,
  Student,
  TermKey,
} from "../../types";
import { CloseIcon, PrinterIcon } from "../atoms";
import { MeritListSheetPage, type MeritRow } from "./MeritListSheetPage";
import { RoomDoorSheetPages, type RoomAllocation } from "./RoomDoorSheetPages";

export interface MeritAndRoomDoorModalProps {
  readonly isOpen: boolean;
  readonly school: School | undefined;
  readonly classConfig: ClassConfig;
  readonly students: readonly Student[];
  readonly scale: readonly GradingScaleRow[];
  readonly activeTerm: TermKey | "annual";
  readonly onClose: () => void;
}

type SheetMode = "merit" | "door";
type MeritFilter = "all" | "top10" | "top20" | "passed";
type DoorDensity = "two" | "one";

function defaultExamTitle(term: TermKey | "annual"): string {
  switch (term) {
    case "term1":
      return "১ম প্রান্তিক মূল্যায়ন";
    case "term2":
      return "২য় প্রান্তিক মূল্যায়ন";
    case "term3":
      return "৩য় / বার্ষিক মূল্যায়ন";
    case "annual":
      return "বার্ষিক সমন্বিত ফলাফল";
  }
}

function padBn(n: number): string {
  return toBn(n < 10 ? `0${n}` : `${n}`);
}

function chunkItems<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

/**
 * 1-Click Printable A4 Notice-Board Merit List + Top-3 Honour Roll
 * & Automatic Exam Room-Door Seat-Range Sheet (2/A4 or 1/A4).
 */
export function MeritAndRoomDoorModal({
  isOpen,
  school,
  classConfig,
  students,
  scale,
  activeTerm,
  onClose,
}: MeritAndRoomDoorModalProps) {
  useEscapeKey(onClose, isOpen);
  const [mode, setMode] = useState<SheetMode>("merit");
  const [examTitle, setExamTitle] = useState<string>(() =>
    defaultExamTitle(activeTerm),
  );
  const [meritFilter, setMeritFilter] = useState<MeritFilter>("all");
  const [perRoom, setPerRoom] = useState<string>("25");
  const [startRoomNo, setStartRoomNo] = useState<string>("1");
  const [examSchedule, setExamSchedule] = useState<string>(
    "সকাল ১০:০০ – দুপুর ১২:০০",
  );
  const [doorDensity, setDoorDensity] = useState<DoorDensity>("two");

  const activeSubjects = useMemo(
    () => getActiveSubjects(classConfig),
    [classConfig],
  );
  const fullMarksTotal = useMemo(
    () => activeSubjects.reduce((sum, s) => sum + s.fullMarks, 0),
    [activeSubjects],
  );

  const meritRows = useMemo<MeritRow[]>(() => {
    const list = [...students];
    const scaleArr = [...scale];
    const weights = school?.termWeights ?? {
      term1: 34,
      term2: 33,
      term3: 33,
    };
    const rankMap =
      activeTerm === "annual"
        ? calculateAnnualMeritRank(list, classConfig, scaleArr, weights)
        : calculateMeritRank(list, classConfig, activeTerm);

    const rows: MeritRow[] = list.map((student) => {
      if (activeTerm === "annual") {
        const ann = calculateAnnualSummary(
          student,
          classConfig,
          scaleArr,
          weights,
        );
        return {
          student,
          rank: rankMap[student.id] ?? null,
          total: Math.round(ann.weightedAvgPct),
          fullMarks: 100,
          avgPct: ann.weightedAvgPct,
          gpa: ann.gpa,
          grade: ann.grade,
          result: ann.result,
        };
      }
      const total = calculateTotal(student, classConfig, activeTerm);
      const avgPct = calculateAverage(student, classConfig, activeTerm);
      const { gpa, grade } = lookupGpaAndGrade(avgPct, scaleArr);
      const result = calculateResult(
        student,
        classConfig,
        scaleArr,
        activeTerm,
      );
      return {
        student,
        rank: result === "Pass" ? (rankMap[student.id] ?? null) : null,
        total,
        fullMarks: fullMarksTotal,
        avgPct,
        gpa,
        grade,
        result,
      };
    });

    return rows.sort((a, b) => {
      const aRank = a.rank ?? Number.MAX_SAFE_INTEGER;
      const bRank = b.rank ?? Number.MAX_SAFE_INTEGER;
      if (aRank !== bRank) return aRank - bRank;
      if (b.avgPct !== a.avgPct) return b.avgPct - a.avgPct;
      return a.student.roll - b.student.roll;
    });
  }, [students, classConfig, scale, activeTerm, school, fullMarksTotal]);

  const displayedMeritRows = useMemo(() => {
    if (meritFilter === "passed") {
      return meritRows.filter((r) => r.result === "Pass");
    }
    if (meritFilter === "top10") {
      return meritRows.filter((r) => r.result === "Pass").slice(0, 10);
    }
    if (meritFilter === "top20") {
      return meritRows.filter((r) => r.result === "Pass").slice(0, 20);
    }
    return meritRows;
  }, [meritRows, meritFilter]);

  const topThree = useMemo(
    () =>
      meritRows
        .filter((r) => r.result === "Pass" && r.rank != null)
        .slice(0, 3),
    [meritRows],
  );

  const summaryStats = useMemo(() => {
    const total = meritRows.length;
    const passed = meritRows.filter((r) => r.result === "Pass").length;
    const failed = meritRows.filter((r) => r.result === "Fail").length;
    const passRate = total > 0 ? Math.round((passed / total) * 100) : 0;
    const highest = meritRows.reduce((m, r) => Math.max(m, r.total), 0);
    return { total, passed, failed, passRate, highest };
  }, [meritRows]);

  const roomAllocations = useMemo<RoomAllocation[]>(() => {
    const sortedByRoll = [...students].sort((a, b) => a.roll - b.roll);
    const capacity = Math.max(1, Math.min(100, Number(perRoom) || 25));
    const baseRoom = Math.max(1, Number(startRoomNo) || 1);
    return chunkItems(sortedByRoll, capacity).map((group, idx) => ({
      roomLabel: `কক্ষ-${padBn(baseRoom + idx)}`,
      students: group,
      firstRoll: group[0]?.roll ?? 0,
      lastRoll: group[group.length - 1]?.roll ?? 0,
    }));
  }, [students, perRoom, startRoomNo]);

  const doorPages = useMemo(
    () => chunkItems(roomAllocations, doorDensity === "two" ? 2 : 1),
    [roomAllocations, doorDensity],
  );

  if (!isOpen) return null;

  const schoolName = school?.name || "সরকারি প্রাথমিক বিদ্যালয়";
  const schoolLocation = [school?.upazila, school?.district]
    .filter(Boolean)
    .join(", ");
  const academicYear = toBn(
    school?.academicYear || String(new Date().getFullYear()),
  );
  const safeLogo = validateLogoDataUrl(school?.logoUrl);
  const safeHeadSig = validateLogoDataUrl(school?.headTeacherSignatureUrl);
  const safeSchoolSeal = validateLogoDataUrl(school?.schoolSealUrl);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="মেধাতালিকা ও কক্ষভিত্তিক রোল ম্যাপ প্রিন্ট"
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs overflow-y-auto print:static print:inset-auto print:bg-white print:backdrop-blur-none print:overflow-visible"
    >
      {/* Sticky Non-Print Toolbar */}
      <div className="no-print static md:sticky md:top-0 z-20 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 shadow-sm">
        <div className="max-w-5xl mx-auto px-4 py-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-heading font-extrabold text-bd-green-900 dark:text-emerald-200 truncate">
                নোটিশ বোর্ড মেধাতালিকা ও কক্ষের দরজার শিট (A4)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {classConfig.name} • মোট শিক্ষার্থী:{" "}
                <b className="text-slate-900 dark:text-slate-100 tabular-nums">
                  {toBn(students.length)} জন
                </b>{" "}
                •{" "}
                {mode === "merit"
                  ? `উত্তীর্ণ: ${toBn(summaryStats.passed)} জন (${toBn(summaryStats.passRate)}%)`
                  : `মোট কক্ষ: ${toBn(roomAllocations.length)} টি (${toBn(doorPages.length)} টি A4)`}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => window.print()}
                disabled={students.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs font-heading font-semibold shadow-xs transition-colors disabled:opacity-50"
              >
                <PrinterIcon size={14} className="shrink-0" />
                <span>প্রিন্ট করুন (A4)</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="বন্ধ করুন"
                className="inline-flex items-center justify-center p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <CloseIcon size={16} />
              </button>
            </div>
          </div>

          {/* Mode + Context Controls */}
          <div className="flex flex-wrap items-end gap-2.5">
            <div
              role="group"
              aria-label="শিট মোড নির্বাচন"
              className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 shrink-0"
            >
              <button
                type="button"
                aria-pressed={mode === "merit"}
                onClick={() => setMode("merit")}
                className={`px-3 py-1.5 rounded-lg text-xs font-heading font-semibold transition-all whitespace-nowrap ${
                  mode === "merit"
                    ? "bg-bd-green-800 text-white shadow-xs"
                    : "text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60"
                }`}
              >
                মেধাতালিকা ও সম্মাননা
              </button>
              <button
                type="button"
                aria-pressed={mode === "door"}
                onClick={() => setMode("door")}
                className={`px-3 py-1.5 rounded-lg text-xs font-heading font-semibold transition-all whitespace-nowrap ${
                  mode === "door"
                    ? "bg-bd-green-800 text-white shadow-xs"
                    : "text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60"
                }`}
              >
                কক্ষের দরজার শিট
              </button>
            </div>

            <div className="w-full sm:w-auto sm:flex-1 md:min-w-[170px]">
              <label
                htmlFor="merit-exam-title"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                পরীক্ষার শিরোনাম
              </label>
              <input
                id="merit-exam-title"
                type="text"
                value={examTitle}
                onChange={(e) => setExamTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            {mode === "merit" ? (
              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  তালিকা পরিসর
                </span>
                <div className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700">
                  {(
                    [
                      { k: "all", label: "সবাই" },
                      { k: "passed", label: "উত্তীর্ণ" },
                      { k: "top10", label: "শীর্ষ ১০" },
                      { k: "top20", label: "শীর্ষ ২০" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.k}
                      type="button"
                      aria-pressed={meritFilter === opt.k}
                      onClick={() => setMeritFilter(opt.k)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap transition-all ${
                        meritFilter === opt.k
                          ? "bg-bd-green-800 text-white"
                          : "text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="w-24">
                  <label
                    htmlFor="door-per-room"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    প্রতি কক্ষে
                  </label>
                  <input
                    id="door-per-room"
                    type="number"
                    min={1}
                    max={100}
                    value={perRoom}
                    onChange={(e) => setPerRoom(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div className="w-24">
                  <label
                    htmlFor="door-start-room"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    শুরুর কক্ষ
                  </label>
                  <input
                    id="door-start-room"
                    type="number"
                    min={1}
                    value={startRoomNo}
                    onChange={(e) => setStartRoomNo(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div className="w-full md:w-auto md:min-w-[150px] flex-1">
                  <label
                    htmlFor="door-schedule"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    সময় / তারিখ
                  </label>
                  <input
                    id="door-schedule"
                    type="text"
                    value={examSchedule}
                    onChange={(e) => setExamSchedule(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="inline-flex gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    aria-pressed={doorDensity === "two"}
                    onClick={() => setDoorDensity("two")}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap ${
                      doorDensity === "two"
                        ? "bg-bd-green-800 text-white"
                        : "text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    ২টি/A4
                  </button>
                  <button
                    type="button"
                    aria-pressed={doorDensity === "one"}
                    onClick={() => setDoorDensity("one")}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap ${
                      doorDensity === "one"
                        ? "bg-bd-green-800 text-white"
                        : "text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    ১টি/A4 (বড়)
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Printable A4 Sheets */}
      <div className="max-w-4xl mx-auto p-3 sm:p-6 space-y-6 print:max-w-none print:p-0 print:space-y-0 [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
        {mode === "merit" ? (
          <MeritListSheetPage
            schoolName={schoolName}
            schoolLocation={schoolLocation}
            examTitle={examTitle}
            academicYear={academicYear}
            classConfig={classConfig}
            safeLogo={safeLogo}
            safeHeadSig={safeHeadSig}
            safeSchoolSeal={safeSchoolSeal}
            topThree={topThree}
            displayedMeritRows={displayedMeritRows}
            summaryStats={summaryStats}
          />
        ) : (
          <RoomDoorSheetPages
            doorPages={doorPages}
            doorDensity={doorDensity}
            schoolName={schoolName}
            examTitle={examTitle}
            academicYear={academicYear}
            examSchedule={examSchedule}
            classConfig={classConfig}
            safeLogo={safeLogo}
          />
        )}
      </div>
    </div>
  );
}

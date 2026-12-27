import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { ClassConfig, Student, TermKey } from "../../types";
import {
  findMissingSubjectNames,
  findWeakestSubject,
  getTermLabel,
  type TermProgressSummary,
} from "../../lib/dashboardTermAnalytics";
import { toBn } from "../../lib/numerals";
import { CloseIcon, ArrowRightIcon } from "../atoms";

export type DashboardDrilldownMode =
  "achieved" | "atRisk" | "incomplete" | "progress";

export interface DashboardEvalItem {
  student: Student;
  classConfig: ClassConfig;
  className: string;
  avg: number;
  gpa: number;
  grade: string;
  result: "Pass" | "Fail" | "Incomplete";
}

interface DashboardDrilldownModalProps {
  mode: DashboardDrilldownMode;
  term: TermKey;
  classes: ClassConfig[];
  evaluations: DashboardEvalItem[];
  termProgress: TermProgressSummary;
  onClose: () => void;
}

const MODE_META: Record<
  DashboardDrilldownMode,
  { title: string; subtitle: string; badgeClass: string }
> = {
  achieved: {
    title: "অর্জিত শিক্ষার্থী (৮০%+)",
    subtitle: "সর্বোচ্চ গড় নম্বর অনুযায়ী সাজানো",
    badgeClass:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800",
  },
  atRisk: {
    title: "ঝুঁকিপূর্ণ শিক্ষার্থী (<৫০%)",
    subtitle: "সবচেয়ে দুর্বল ফলাফল ও দুর্বল বিষয়সহ তালিকা",
    badgeClass:
      "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800",
  },
  incomplete: {
    title: "মূল্যায়ন বাকি শিক্ষার্থী",
    subtitle: "কোন কোন বিষয়ের নম্বর বাকি আছে তা দেখে সরাসরি এন্ট্রি করুন",
    badgeClass:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800",
  },
  progress: {
    title: "১ম → ২য় প্রান্তিক অগ্রগতি",
    subtitle: "উভয় প্রান্তিকে পূর্ণ মূল্যায়িত শিক্ষার্থীদের তুলনা",
    badgeClass:
      "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800",
  },
};

export function DashboardDrilldownModal({
  mode,
  term,
  classes,
  evaluations,
  termProgress,
  onClose,
}: DashboardDrilldownModalProps) {
  const [selectedClassId, setSelectedClassId] = useState<number | "all">("all");
  const [progressFilter, setProgressFilter] = useState<
    "all" | "improved" | "declined"
  >("all");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const sortedClasses = useMemo(
    () => [...classes].sort((a, b) => a.id - b.id),
    [classes],
  );

  const filteredEvalItems = useMemo(() => {
    if (mode === "progress") return [];
    const base = evaluations.filter((item) => {
      if (
        selectedClassId !== "all" &&
        item.student.classId !== selectedClassId
      ) {
        return false;
      }
      if (mode === "incomplete") return item.result === "Incomplete";
      if (item.result === "Incomplete" || Number.isNaN(item.avg)) return false;
      if (mode === "achieved") return item.avg >= 80;
      return item.avg < 50;
    });

    if (mode === "achieved") {
      return [...base].sort((a, b) => b.avg - a.avg);
    }
    if (mode === "atRisk") {
      return [...base].sort((a, b) => a.avg - b.avg);
    }
    return [...base].sort((a, b) =>
      a.student.classId !== b.student.classId
        ? a.student.classId - b.student.classId
        : a.student.roll - b.student.roll,
    );
  }, [evaluations, mode, selectedClassId]);

  const filteredProgressRows = useMemo(() => {
    if (mode !== "progress") return [];
    const base = termProgress.rows.filter((row) => {
      if (selectedClassId !== "all" && row.classId !== selectedClassId) {
        return false;
      }
      if (progressFilter === "improved") return row.direction === "improved";
      if (progressFilter === "declined") return row.direction === "declined";
      return true;
    });

    return [...base].sort((a, b) =>
      progressFilter === "declined" ? a.delta - b.delta : b.delta - a.delta,
    );
  }, [mode, progressFilter, selectedClassId, termProgress.rows]);

  const meta = MODE_META[mode];
  const totalShown =
    mode === "progress"
      ? filteredProgressRows.length
      : filteredEvalItems.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-0 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dashboard-drilldown-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[88vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 py-3.5 sm:px-5 sm:py-4 border-b border-gray-200 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="dashboard-drilldown-title"
                className="text-base sm:text-lg font-heading font-bold text-slate-900 dark:text-slate-100"
              >
                {meta.title}
              </h2>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border tabular-nums ${meta.badgeClass}`}
              >
                {toBn(totalShown)} জন
              </span>
              {mode !== "progress" && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-gray-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {getTermLabel(term)}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              {meta.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="shrink-0 w-11 h-11 inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <CloseIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Filters */}
        <div className="px-4 py-2.5 sm:px-5 border-b border-gray-100 dark:border-slate-800/80 bg-gray-50/70 dark:bg-slate-950/40 space-y-2">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedClassId("all")}
              className={`shrink-0 min-h-[36px] px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                selectedClassId === "all"
                  ? "bg-bd-green-700 text-white"
                  : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-gray-200 dark:border-slate-700 hover:bg-gray-100 dark:hover:bg-slate-700"
              }`}
            >
              সব শ্রেণি
            </button>
            {sortedClasses.map((cc) => (
              <button
                key={cc.id}
                type="button"
                onClick={() => setSelectedClassId(cc.id)}
                className={`shrink-0 min-h-[36px] px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  selectedClassId === cc.id
                    ? "bg-bd-green-700 text-white"
                    : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-gray-200 dark:border-slate-700 hover:bg-gray-100 dark:hover:bg-slate-700"
                }`}
              >
                {cc.name}
              </button>
            ))}
          </div>

          {mode === "progress" && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  {
                    key: "all",
                    label: `সব (${toBn(termProgress.comparedCount)})`,
                  },
                  {
                    key: "improved",
                    label: `উন্নতি (${toBn(termProgress.improvedCount)})`,
                  },
                  {
                    key: "declined",
                    label: `কমেছে (${toBn(termProgress.declinedCount)})`,
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setProgressFilter(opt.key)}
                  className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    progressFilter === opt.key
                      ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                      : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-gray-200 dark:border-slate-700"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Body List */}
        <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-5 space-y-2.5">
          {totalShown === 0 ? (
            <div className="py-10 text-center text-sm text-slate-600 dark:text-slate-400">
              এই ফিল্টারে কোনো শিক্ষার্থী পাওয়া যায়নি।
            </div>
          ) : mode === "progress" ? (
            filteredProgressRows.map((row) => {
              const isUp = row.direction === "improved";
              const isDown = row.direction === "declined";
              const sign = row.delta > 0 ? "+" : "";
              return (
                <div
                  key={row.student.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900/70"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {row.student.name}
                      </span>
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                        {row.className} • রোল {toBn(row.student.roll)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 flex-wrap text-xs tabular-nums">
                      <span className="text-slate-600 dark:text-slate-400">
                        ১ম: {toBn(row.fromAvg.toFixed(1))}%
                      </span>
                      <span className="text-slate-400">→</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        ২য়: {toBn(row.toAvg.toFixed(1))}% ({row.toGrade})
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold ${
                          isUp
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : isDown
                              ? "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                              : "bg-gray-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        {sign}
                        {toBn(row.delta.toFixed(1))}%
                      </span>
                    </div>
                  </div>
                  <Link
                    to={`/app/report-card?classId=${row.classId}&studentId=${encodeURIComponent(row.student.id)}&term=term2`}
                    onClick={onClose}
                    className="shrink-0 min-h-[44px] px-3.5 py-2 rounded-xl border border-gray-200 dark:border-slate-700 text-xs font-semibold text-bd-green-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 inline-flex items-center justify-center gap-1 transition-colors"
                  >
                    <span>ফলাফল</span>
                    <ArrowRightIcon className="w-3.5 h-3.5" />
                  </Link>
                </div>
              );
            })
          ) : (
            filteredEvalItems.map((item) => {
              const weakest =
                mode === "atRisk"
                  ? findWeakestSubject(item.student, item.classConfig, term)
                  : null;
              const missing =
                mode === "incomplete"
                  ? findMissingSubjectNames(
                      item.student,
                      item.classConfig,
                      term,
                    )
                  : [];
              const phone =
                item.student.guardianPhone?.trim() ||
                item.student.phone?.trim();

              return (
                <div
                  key={item.student.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900/70"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {item.student.name}
                      </span>
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                        {item.className} • রোল {toBn(item.student.roll)}
                      </span>
                    </div>

                    {mode === "incomplete" ? (
                      <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                          বাকি বিষয়:
                        </span>
                        {missing.length > 0 ? (
                          missing.map((subjName) => (
                            <span
                              key={subjName}
                              className="px-2 py-0.5 rounded-md text-xs font-medium bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border border-amber-200/80 dark:border-amber-800/60"
                            >
                              {subjName}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-slate-500">
                            কোনো সক্রিয় বিষয় নেই
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="mt-1 flex items-center gap-2 flex-wrap text-xs tabular-nums">
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold ${
                            mode === "achieved"
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                          }`}
                        >
                          {toBn(item.avg.toFixed(1))}% • গ্রেড {item.grade}
                        </span>
                        {weakest && (
                          <span className="text-slate-600 dark:text-slate-400">
                            দুর্বল: {weakest.subjectName} (
                            {toBn(Math.round(weakest.pct))}%)
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {mode === "atRisk" && phone && (
                      <a
                        href={`tel:${phone}`}
                        className="min-h-[44px] px-3 py-2 rounded-xl border border-gray-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 transition-colors"
                      >
                        <span>কল করুন</span>
                      </a>
                    )}

                    {mode === "incomplete" ? (
                      <Link
                        to={`/app/data-entry?classId=${item.student.classId}&term=${term}&incomplete=1`}
                        onClick={onClose}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                      >
                        <span>নম্বর দিন</span>
                        <ArrowRightIcon className="w-3.5 h-3.5" />
                      </Link>
                    ) : (
                      <>
                        {mode === "atRisk" && (
                          <Link
                            to={`/app/data-entry?classId=${item.student.classId}&term=${term}`}
                            onClick={onClose}
                            className="min-h-[44px] px-3 py-2 rounded-xl border border-gray-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 transition-colors"
                          >
                            <span>নম্বর</span>
                          </Link>
                        )}
                        <Link
                          to={`/app/report-card?classId=${item.student.classId}&studentId=${encodeURIComponent(item.student.id)}&term=${term}`}
                          onClick={onClose}
                          className="min-h-[44px] px-3.5 py-2 rounded-xl border border-gray-200 dark:border-slate-700 text-xs font-semibold text-bd-green-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 inline-flex items-center gap-1 transition-colors"
                        >
                          <span>ফলাফল</span>
                          <ArrowRightIcon className="w-3.5 h-3.5" />
                        </Link>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

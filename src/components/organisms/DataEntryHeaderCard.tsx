import { Link } from "react-router-dom";
import { toBn } from "../../lib/numerals";
import type { ClassConfig, TermKey } from "../../types";
import {
  AlertCircleIcon,
  CheckCircleIcon,
  ClockIcon,
  CopyIcon,
  FilterIcon,
  ReportCardIcon,
  RosterIcon,
  UndoIcon,
} from "../atoms";

export interface TermOption {
  readonly k: TermKey;
  readonly label: string;
}

export interface DataEntryHeaderCardProps {
  readonly embedded?: boolean;
  readonly classes: readonly ClassConfig[];
  readonly classId: number | null;
  readonly classNameLabel: string;
  readonly term: TermKey;
  readonly terms: readonly TermOption[];
  readonly totalStudents: number;
  readonly filledSlots: number;
  readonly totalSlots: number;
  readonly globalSaveState: "idle" | "saving" | "saved" | "error";
  readonly globalSaveError: string | null;
  readonly showIncompleteOnly: boolean;
  readonly hasUndoSnapshot: boolean;
  readonly onSelectClass: (nextClassId: number | null) => void;
  readonly onSelectTerm: (nextTerm: TermKey) => void;
  readonly onCopyFromPreviousTerm: () => void;
  readonly onFillAbsentAsBlank: () => void;
  readonly onToggleIncompleteOnly: () => void;
  readonly onUndo: () => void;
}

/**
 * Royal Emerald-Gold Sovereign header, live completion progress bar, keyboard
 * shortcut legend, and unified controls card for DataEntryConsole.
 */
export function DataEntryHeaderCard({
  embedded = false,
  classes,
  classId,
  classNameLabel,
  term,
  terms,
  totalStudents,
  filledSlots,
  totalSlots,
  globalSaveState,
  globalSaveError,
  showIncompleteOnly,
  hasUndoSnapshot,
  onSelectClass,
  onSelectTerm,
  onCopyFromPreviousTerm,
  onFillAbsentAsBlank,
  onToggleIncompleteOnly,
  onUndo,
}: DataEntryHeaderCardProps) {
  const completionPct =
    totalSlots > 0 ? Math.round((filledSlots / totalSlots) * 100) : 0;

  return (
    <div className="no-print rounded-2xl md:rounded-3xl border border-emerald-900/15 dark:border-emerald-700/30 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
      <div
        aria-hidden="true"
        className="h-1.5 w-full bg-gradient-to-r from-bd-green-900 via-amber-500 to-bd-green-900"
      />

      <div className="p-4 sm:p-5 md:p-6 space-y-4">
        {/* Title, Live Completion Badge & Quick Links */}
        {!embedded && (
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-heading font-extrabold text-bd-green-900 dark:text-emerald-200 leading-tight">
                  ডেটা এন্ট্রি কনসোল
                </h1>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-bold tabular-nums">
                  {classNameLabel} • {toBn(totalStudents)} জন
                </span>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-300/70 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-bold tabular-nums">
                  পূর্ণতা {toBn(completionPct)}% ({toBn(filledSlots)}/
                  {toBn(totalSlots)})
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                শ্রেণি ও প্রান্তিক বেছে নেওয়ার পর শিক্ষার্থীদের টার্ম নম্বর এন্ট্রি করুন
                এবং অগ্রগতি দেখুন।
              </p>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
              <Link
                to="/app/roster"
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-10 text-xs font-heading font-semibold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/80 shadow-xs transition-all whitespace-nowrap"
              >
                <RosterIcon size={15} className="shrink-0" />
                <span>ক্লাস রোস্টার</span>
              </Link>
              {classId != null && (
                <Link
                  to={`/app/report-card?classId=${classId}&term=${term}`}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-10 text-xs font-heading font-semibold rounded-xl bg-bd-green-800 hover:bg-bd-green-900 text-white shadow-xs transition-all whitespace-nowrap"
                >
                  <ReportCardIcon size={15} className="shrink-0" />
                  <span>ফলাফল ও ট্যাবুলেশন</span>
                </Link>
              )}
            </div>
          </div>
        )}

        {/* Live Marks Completion Progress Bar */}
        <div className="space-y-1.5">
          <div className="w-full h-2 rounded-full bg-emerald-100/80 dark:bg-emerald-950/70 overflow-hidden">
            <div
              className="h-2 rounded-full bg-gradient-to-r from-bd-green-800 to-amber-500 transition-all duration-300"
              style={{ width: `${completionPct}%` }}
            />
          </div>
          <div className="hidden sm:flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span>
              কীবোর্ড শর্টকাট:{" "}
              <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200">
                Enter
              </kbd>{" "}
              পরবর্তী শিক্ষার্থী •{" "}
              <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200">
                Tab
              </kbd>{" "}
              পরবর্তী বিষয় •{" "}
              <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-semibold text-slate-700 dark:text-slate-200">
                ↑↓←→
              </kbd>{" "}
              দ্রুত নেভিগেশন
            </span>
            <span className="font-semibold tabular-nums text-emerald-900 dark:text-emerald-300">
              {toBn(completionPct)}% সম্পন্ন
            </span>
          </div>
        </div>

        {/* Class, Term & Action Controls */}
        <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 shrink-0">
              <label
                htmlFor="data-entry-class-select"
                className="text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0"
              >
                শ্রেণি:
              </label>
              <div className="relative flex-1 lg:flex-initial">
                <select
                  id="data-entry-class-select"
                  value={String(classId ?? "")}
                  onChange={(e) =>
                    onSelectClass(
                      e.target.value ? Number(e.target.value) : null,
                    )
                  }
                  className="w-full lg:min-w-[148px] appearance-none pl-3 pr-9 py-2 min-h-10 rounded-xl text-sm font-semibold border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-bd-green-700 focus:outline-none"
                  disabled={classes.length === 0}
                >
                  <option value="">শ্রেণি বেছে নিন</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500 dark:text-slate-400"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0">
                পরীক্ষা:
              </span>
              <div
                role="group"
                aria-label="পরীক্ষার প্রান্তিক নির্বাচন"
                className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 w-full sm:w-auto shrink-0"
              >
                {terms.map((t) => (
                  <button
                    key={t.k}
                    type="button"
                    aria-pressed={term === t.k}
                    onClick={() => onSelectTerm(t.k)}
                    className={`flex-1 sm:flex-initial min-w-fit px-2.5 sm:px-3 py-1.5 min-h-9 rounded-lg text-xs font-heading font-semibold transition-all whitespace-nowrap text-center ${
                      term === t.k
                        ? "bg-bd-green-800 text-white shadow-xs"
                        : "text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              role={globalSaveState === "error" ? "alert" : "status"}
              className={`inline-flex items-center justify-center gap-1 px-2.5 h-10 sm:min-w-[116px] rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors duration-150 ${
                globalSaveState === "saving"
                  ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800"
                  : globalSaveState === "saved"
                    ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                    : globalSaveState === "error"
                      ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                      : "bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"
              }`}
            >
              {globalSaveState === "saving" ? (
                <>
                  <ClockIcon size={12} className="shrink-0" /> সংরক্ষণ হচ্ছে…
                </>
              ) : globalSaveState === "saved" ? (
                <>
                  <CheckCircleIcon size={12} className="shrink-0" /> সংরক্ষিত
                </>
              ) : globalSaveState === "error" ? (
                <>
                  <AlertCircleIcon size={12} className="shrink-0" /> ত্রুটি
                  {globalSaveError ? `: ${globalSaveError}` : ""}
                </>
              ) : (
                <>
                  <CheckCircleIcon size={12} className="shrink-0" /> অটো-সেভ চালু
                </>
              )}
            </span>

            {term !== "term1" && (
              <button
                type="button"
                onClick={onCopyFromPreviousTerm}
                className="flex-1 sm:flex-initial min-w-fit max-w-full min-h-10 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-all shadow-xs text-center leading-snug whitespace-normal sm:whitespace-nowrap"
                title="পূর্ববর্তী প্রান্তিক থেকে নম্বর কপি করুন"
              >
                <CopyIcon size={13} />
                <span>পূর্ববর্তী প্রান্তিক থেকে কপি</span>
              </button>
            )}

            <button
              type="button"
              onClick={onFillAbsentAsBlank}
              className="flex-1 sm:flex-initial min-w-fit max-w-full min-h-10 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 transition-all shadow-xs text-center leading-snug whitespace-normal sm:whitespace-nowrap"
              title="অনুপস্থিত শিক্ষার্থীদের জন্য ফাঁকা চিহ্নিত করুন"
            >
              <span>অনুপস্থিত = ফাঁকা</span>
            </button>

            <button
              type="button"
              onClick={onToggleIncompleteOnly}
              aria-label="শুধু অসম্পূর্ণ (অসম্পূর্ণ শিক্ষার্থী)"
              title="অসম্পূর্ণ শিক্ষার্থী"
              className={`flex-1 sm:flex-initial min-w-fit max-w-full min-h-10 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all text-center leading-snug whitespace-normal sm:whitespace-nowrap ${
                showIncompleteOnly
                  ? "bg-rose-800 text-white shadow-xs"
                  : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700"
              }`}
            >
              <FilterIcon size={13} />
              <span>শুধু অসম্পূর্ণ</span>
            </button>

            {hasUndoSnapshot && (
              <button
                type="button"
                onClick={onUndo}
                className="flex-1 sm:flex-initial min-w-fit max-w-full min-h-10 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 transition-all text-center leading-snug whitespace-normal sm:whitespace-nowrap"
              >
                <UndoIcon size={13} />
                <span>পূর্বাবস্থায় আনুন</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

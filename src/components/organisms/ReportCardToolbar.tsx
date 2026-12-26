import type { RefObject } from "react";
import type { ReportTerm } from "../../hooks/useReportCardData";
import { toBn } from "../../lib/numerals";
import type { ClassConfig, Student } from "../../types";
import {
  AlertCircleIcon,
  DownloadIcon,
  PrinterIcon,
  ReportCardIcon,
  SmsIcon,
  WhatsAppIcon,
} from "../atoms";
import { StudentDocShortcuts } from "../molecules/StudentDocShortcuts";
import { ReportCardFilters } from "./ReportCardFilters";

export type ReportViewMode = "single" | "batch" | "tabulation";

export interface ReportCardToolbarProps {
  readonly allClasses: readonly ClassConfig[];
  readonly classId: number;
  readonly onClassChange: (id: number) => void;
  readonly sortedStudents: readonly Student[];
  readonly selectedStudent: Student | undefined;
  readonly onStudentChange: (id: string) => void;
  readonly term: ReportTerm;
  readonly onTermChange: (term: ReportTerm) => void;
  readonly batch: boolean;
  readonly onBatchChange: (batch: boolean) => void;
  readonly viewMode?: ReportViewMode;
  readonly onViewModeChange?: (mode: ReportViewMode) => void;
  readonly batchIncompleteCount: number;
  readonly targetsCount: number;
  readonly printInFlight: boolean;
  readonly onPrint: () => void;
  readonly exportingTabulation?: boolean;
  readonly onExportTabulation?: () => void;
  readonly waTriggerRef: RefObject<HTMLButtonElement>;
  readonly onOpenWhatsApp: () => void;
  readonly smsTriggerRef: RefObject<HTMLButtonElement>;
  readonly onOpenSms: () => void;
}

export function ReportCardToolbar({
  allClasses,
  classId,
  onClassChange,
  sortedStudents,
  selectedStudent,
  onStudentChange,
  term,
  onTermChange,
  batch,
  onBatchChange,
  viewMode,
  onViewModeChange,
  batchIncompleteCount,
  targetsCount,
  printInFlight,
  onPrint,
  exportingTabulation = false,
  onExportTabulation,
  waTriggerRef,
  onOpenWhatsApp,
  smsTriggerRef,
  onOpenSms,
}: ReportCardToolbarProps) {
  const activeMode: ReportViewMode = viewMode ?? (batch ? "batch" : "single");
  const isTabulation = activeMode === "tabulation";
  const showWhatsApp = Boolean(selectedStudent && activeMode === "single");

  const selectMode = (mode: ReportViewMode) => {
    if (onViewModeChange) {
      onViewModeChange(mode);
    } else {
      onBatchChange(mode === "batch");
    }
  };

  return (
    <div className="no-print space-y-3">
      <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-accent-subtle text-accent flex items-center justify-center shrink-0">
              <ReportCardIcon size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-heading font-extrabold text-text-primary leading-tight">
                {isTabulation
                  ? "শ্রেণিভিত্তিক ট্যাবুলেশন শিট"
                  : "ফলাফল কার্ড (Report Card)"}
              </h1>
              <p className="text-xs text-text-secondary mt-0.5">
                {isTabulation
                  ? "A4 ল্যান্ডস্কেপ প্রিন্ট ও DPE/ATEO ফলাফল রেজিস্টার"
                  : "A4 প্রিন্ট, WhatsApp ও SMS অভিভাবক প্রগ্রেস রিপোর্ট"}
              </p>
            </div>
          </div>

          <div
            className="grid grid-cols-1 sm:grid-cols-3 lg:inline-grid w-full lg:w-auto rounded-xl bg-surface-raised p-1 border border-border text-xs sm:text-sm font-heading font-semibold gap-1 shrink-0"
            role="group"
            aria-label="প্রিন্ট মোড"
          >
            <button
              type="button"
              onClick={() => selectMode("single")}
              className={`px-3 py-2 min-h-11 rounded-lg transition-colors touch-manipulation select-none active:scale-95 whitespace-nowrap flex items-center justify-center ${
                activeMode === "single"
                  ? "bg-surface text-accent shadow-xs font-bold"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              একজন শিক্ষার্থী
            </button>
            <button
              type="button"
              onClick={() => selectMode("batch")}
              aria-label="পুরো শ্রেণি প্রিন্ট"
              className={`px-3 py-2 min-h-11 rounded-lg transition-colors touch-manipulation select-none active:scale-95 whitespace-nowrap flex items-center justify-center ${
                activeMode === "batch"
                  ? "bg-bd-green-800 text-white shadow-xs font-bold"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              পুরো শ্রেণি প্রিন্ট ({toBn(sortedStudents.length)})
            </button>
            <button
              type="button"
              onClick={() => selectMode("tabulation")}
              aria-label="ট্যাবুলেশন শিট প্রিন্ট"
              className={`px-3 py-2 min-h-11 rounded-lg transition-colors touch-manipulation select-none active:scale-95 whitespace-nowrap flex items-center justify-center ${
                activeMode === "tabulation"
                  ? "bg-bd-green-800 text-white shadow-xs font-bold"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              ট্যাবুলেশন শিট
            </button>
          </div>
        </div>

        <div
          className={`grid grid-cols-1 gap-2.5 pt-3 border-t border-border ${
            showWhatsApp ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"
          }`}
        >
          {showWhatsApp && (
            <button
              ref={waTriggerRef}
              type="button"
              onClick={onOpenWhatsApp}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-11 rounded-xl bg-whatsapp hover:opacity-90 text-white text-xs sm:text-sm font-heading font-semibold shadow-sm transition-colors touch-manipulation select-none active:scale-95 whitespace-nowrap"
            >
              <WhatsAppIcon size={16} className="shrink-0" />
              <span>অভিভাবক বার্তা (WhatsApp)</span>
            </button>
          )}

          <button
            ref={smsTriggerRef}
            type="button"
            disabled={sortedStudents.length === 0}
            onClick={onOpenSms}
            aria-label={batch ? "বাল্ক SMS পাঠান" : "SMS পাঠান"}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-11 rounded-xl border border-bd-green-700/30 bg-accent-subtle hover:bg-bd-green-100 text-accent text-xs sm:text-sm font-heading font-semibold shadow-xs transition-all whitespace-nowrap disabled:opacity-50"
          >
            <SmsIcon size={16} className="shrink-0" />
            <span>{batch ? "বাল্ক SMS পাঠান" : "SMS পাঠান (একক / বাল্ক)"}</span>
          </button>

          {onExportTabulation && (
            <button
              type="button"
              disabled={exportingTabulation || sortedStudents.length === 0}
              onClick={onExportTabulation}
              aria-label="ট্যাবুলেশন শিট এক্সেল ডাউনলোড"
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-11 rounded-xl border border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/80 dark:hover:bg-amber-900/40 text-amber-900 dark:text-amber-200 text-xs sm:text-sm font-heading font-semibold shadow-xs transition-all whitespace-nowrap disabled:opacity-50"
            >
              <DownloadIcon size={16} className="shrink-0" />
              <span>
                {exportingTabulation ? "তৈরি হচ্ছে…" : "ট্যাবুলেশন (.xlsx)"}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={
              printInFlight ||
              (isTabulation ? sortedStudents.length === 0 : targetsCount === 0)
            }
            onClick={onPrint}
            aria-label="প্রিন্ট করুন"
            className="btn-primary w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-11 text-xs sm:text-sm font-heading font-semibold rounded-xl disabled:opacity-50 whitespace-nowrap"
          >
            <PrinterIcon size={16} className="shrink-0" />
            <span>
              {printInFlight
                ? "প্রস্তুত হচ্ছে…"
                : isTabulation
                  ? "ট্যাবুলেশন প্রিন্ট (A4)"
                  : "প্রিন্ট করুন"}
            </span>
          </button>
        </div>

        <ReportCardFilters
          allClasses={allClasses}
          classId={classId}
          onClassChange={onClassChange}
          sortedStudents={sortedStudents}
          selectedStudent={selectedStudent}
          onStudentChange={onStudentChange}
          term={term}
          onTermChange={onTermChange}
          batch={batch || isTabulation}
        />
        {showWhatsApp && selectedStudent && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-border text-xs">
            <span className="font-semibold text-text-secondary">
              দ্রুত সনদপত্র ({selectedStudent.name}):
            </span>
            <StudentDocShortcuts
              classId={selectedStudent.classId}
              studentId={selectedStudent.id}
            />
          </div>
        )}
      </div>

      {batchIncompleteCount > 0 && (
        <div
          role="alert"
          className="rounded-xl bg-warning-subtle border border-warning/50 px-4 py-3 text-xs sm:text-sm text-warning font-semibold flex items-center gap-2"
        >
          <AlertCircleIcon size={16} className="shrink-0" />
          <span>
            এই শ্রেণির {toBn(batchIncompleteCount)} জন শিক্ষার্থীর কিছু নম্বর এখনও
            অসম্পূর্ণ রয়েছে।
          </span>
        </div>
      )}
    </div>
  );
}

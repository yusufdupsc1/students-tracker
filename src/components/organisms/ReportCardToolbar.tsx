import type { RefObject } from "react";
import type { ReportTerm } from "../../hooks/useReportCardData";
import { toBn } from "../../lib/numerals";
import type { ClassConfig, Student } from "../../types";
import {
  AlertCircleIcon,
  PrinterIcon,
  ReportCardIcon,
  WhatsAppIcon,
} from "../atoms";
import { ReportCardFilters } from "./ReportCardFilters";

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
  readonly batchIncompleteCount: number;
  readonly targetsCount: number;
  readonly printInFlight: boolean;
  readonly onPrint: () => void;
  readonly waTriggerRef: RefObject<HTMLButtonElement>;
  readonly onOpenWhatsApp: () => void;
}

/**
 * Print toolbar, term switcher, student picker, and batch alert organism for ReportCard.
 */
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
  batchIncompleteCount,
  targetsCount,
  printInFlight,
  onPrint,
  waTriggerRef,
  onOpenWhatsApp,
}: ReportCardToolbarProps) {
  return (
    <div className="no-print space-y-3">
      <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-accent-subtle text-accent flex items-center justify-center shrink-0">
              <ReportCardIcon size={18} />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-heading font-extrabold text-text-primary">
                ফলাফল কার্ড (Report Card)
              </h1>
              <p className="text-xs text-text-secondary">
                A4 প্রিন্ট ও অভিভাবক WhatsApp প্রগ্রেস রিপোর্ট
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-xl bg-surface-raised p-1 border border-border text-xs font-semibold"
              role="group"
              aria-label="প্রিন্ট মোড"
            >
              <button
                type="button"
                onClick={() => onBatchChange(false)}
                className={`px-3 py-1.5 min-h-[44px] rounded-lg transition-all ${
                  !batch
                    ? "bg-surface text-accent shadow-xs font-bold"
                    : "text-text-secondary"
                }`}
              >
                একজন শিক্ষার্থী
              </button>
              <button
                type="button"
                onClick={() => onBatchChange(true)}
                aria-label="পুরো শ্রেণি প্রিন্ট"
                className={`px-3 py-1.5 min-h-[44px] rounded-lg transition-all ${
                  batch
                    ? "bg-bd-green-800 text-white shadow-xs font-bold"
                    : "text-text-secondary"
                }`}
              >
                পুরো শ্রেণি প্রিন্ট ({toBn(sortedStudents.length)})
              </button>
            </div>

            {selectedStudent && !batch && (
              <button
                ref={waTriggerRef}
                type="button"
                onClick={onOpenWhatsApp}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-whatsapp hover:opacity-90 text-white text-xs sm:text-sm font-semibold shadow-sm transition-all"
              >
                <WhatsAppIcon size={15} />
                <span>অভিভাবক বার্তা (WhatsApp)</span>
              </button>
            )}

            <button
              type="button"
              disabled={printInFlight || targetsCount === 0}
              onClick={onPrint}
              aria-label="প্রিন্ট করুন"
              className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] text-xs sm:text-sm font-semibold rounded-xl disabled:opacity-50"
            >
              <PrinterIcon size={15} />
              <span>{printInFlight ? "প্রস্তুত হচ্ছে…" : "প্রিন্ট করুন"}</span>
            </button>
          </div>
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
          batch={batch}
        />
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

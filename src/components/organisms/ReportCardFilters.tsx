import type { ReportTerm } from "../../hooks/useReportCardData";
import { toBn } from "../../lib/numerals";
import type { ClassConfig, Student } from "../../types";

const TERMS: { key: ReportTerm; label: string }[] = [
  { key: "term1", label: "১ম প্রান্তিক" },
  { key: "term2", label: "২য় প্রান্তিক" },
  { key: "term3", label: "৩য় প্রান্তিক" },
  { key: "annual", label: "বার্ষিক" },
];

export interface ReportCardFiltersProps {
  readonly allClasses: readonly ClassConfig[];
  readonly classId: number;
  readonly onClassChange: (id: number) => void;
  readonly sortedStudents: readonly Student[];
  readonly selectedStudent: Student | undefined;
  readonly onStudentChange: (id: string) => void;
  readonly term: ReportTerm;
  readonly onTermChange: (term: ReportTerm) => void;
  readonly batch: boolean;
}

/**
 * Class, student, and assessment term filter controls inside ReportCardToolbar.
 */
export function ReportCardFilters({
  allClasses,
  classId,
  onClassChange,
  sortedStudents,
  selectedStudent,
  onStudentChange,
  term,
  onTermChange,
  batch,
}: ReportCardFiltersProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-3 items-end pt-3 border-t border-border">
      <label className="block min-w-0 xl:col-span-3">
        <span className="text-xs font-semibold text-text-secondary">শ্রেণি</span>
        <div className="relative mt-1">
          <select
            aria-label="শ্রেণি বাছুন"
            value={classId}
            onChange={(e) => onClassChange(Number(e.target.value))}
            className="w-full appearance-none rounded-xl border border-border bg-surface pl-3 pr-9 py-2 min-h-11 text-sm font-semibold text-text-primary focus:border-accent focus:outline-none"
          >
            {allClasses.map((c) => (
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
      </label>

      {!batch && (
        <label className="block min-w-0 xl:col-span-4">
          <span className="text-xs font-semibold text-text-secondary">
            শিক্ষার্থী
          </span>
          <div className="relative mt-1">
            <select
              aria-label="শিক্ষার্থী বাছুন"
              value={selectedStudent?.id ?? ""}
              onChange={(e) => onStudentChange(e.target.value)}
              className="w-full appearance-none rounded-xl border border-border bg-surface pl-3 pr-9 py-2 min-h-11 text-sm font-semibold text-text-primary focus:border-accent focus:outline-none"
            >
              {sortedStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  রোল {toBn(s.roll)} — {s.name}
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
        </label>
      )}

      <div
        className={`min-w-0 sm:col-span-2 ${batch ? "xl:col-span-9" : "xl:col-span-5"}`}
      >
        <span className="text-xs font-semibold text-text-secondary block mb-1">
          মূল্যায়ন প্রান্তিক
        </span>
        <div className="flex flex-wrap items-stretch gap-1.5">
          {TERMS.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => onTermChange(t.key)}
              className={`flex-1 min-w-fit px-3 py-2 min-h-11 rounded-xl text-xs font-heading font-semibold transition-all whitespace-nowrap inline-flex items-center justify-center ${
                term === t.key
                  ? "bg-bd-green-800 text-white shadow-xs"
                  : "border border-border bg-surface-raised text-text-secondary hover:bg-bg-secondary"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

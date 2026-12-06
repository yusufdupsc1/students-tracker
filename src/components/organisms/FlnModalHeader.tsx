import type { FlnModalEntryMode } from "../../hooks/useFlnModalController";
import { CLASS_NAMES } from "../../lib/classes";
import { toBn } from "../../lib/numerals";
import type { ClassConfig, Student } from "../../types";
import { CloseIcon, DataEntryIcon, ReportCardIcon } from "../atoms";

export interface FlnModalHeaderProps {
  readonly selectedClassId: number;
  readonly student: Student | undefined;
  readonly classes: readonly ClassConfig[];
  readonly classStudents: readonly Student[];
  readonly entryMode: FlnModalEntryMode;
  readonly onClassChange: (id: number) => void;
  readonly onStudentChange: (id: string) => void;
  readonly onModeChange: (mode: FlnModalEntryMode) => void;
  readonly onOpenReportCard: (student: Student) => void;
  readonly onClose: () => void;
}

/**
 * Title header and class/student/mode selector controls for FLNMarkEntryModal.
 */
export function FlnModalHeader({
  selectedClassId,
  student,
  classes,
  classStudents,
  entryMode,
  onClassChange,
  onStudentChange,
  onModeChange,
  onOpenReportCard,
  onClose,
}: FlnModalHeaderProps) {
  return (
    <>
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-border bg-surface-raised shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-md bg-accent-subtle text-accent flex items-center justify-center shrink-0 border border-accent/20">
            <DataEntryIcon size={16} />
          </div>
          <div className="min-w-0">
            <h2
              id="fln-mark-modal-title"
              className="text-base sm:text-lg font-heading font-bold text-text-primary truncate"
            >
              FLN মার্ক এন্ট্রি ফর্ম
            </h2>
            <p className="text-caption text-text-secondary font-medium truncate">
              {CLASS_NAMES[selectedClassId] ?? `শ্রেণি ${selectedClassId}`}
              {student ? ` • রোল ${toBn(student.roll)} — ${student.name}` : ""}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {student && (
            <button
              type="button"
              onClick={() => onOpenReportCard(student)}
              className="inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg text-xs font-semibold border border-border bg-surface text-text-secondary hover:text-text-primary hover:bg-surface-raised"
            >
              <ReportCardIcon size={13} />
              <span className="hidden sm:inline">রিপোর্ট কার্ড</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-text-secondary hover:text-text-primary hover:bg-surface-raised"
            aria-label="বন্ধ করুন"
          >
            <CloseIcon size={18} />
          </button>
        </div>
      </div>

      <div className="px-5 pt-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-bold text-text-secondary">শ্রেণি</span>
            <select
              value={selectedClassId}
              onChange={(e) => onClassChange(Number(e.target.value))}
              aria-label="শ্রেণি নির্বাচন"
              className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 min-h-[44px] text-sm text-text-primary focus:border-accent focus:outline-none"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-bold text-text-secondary">
              শিক্ষার্থী
            </span>
            <select
              value={student?.id ?? ""}
              onChange={(e) => onStudentChange(e.target.value)}
              aria-label="শিক্ষার্থী নির্বাচন"
              className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 min-h-[44px] text-sm text-text-primary focus:border-accent focus:outline-none"
            >
              {classStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  রোল {toBn(s.roll)} — {s.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="inline-flex rounded-xl bg-surface-raised p-1 border border-border text-xs font-semibold">
          <button
            type="button"
            onClick={() => onModeChange("marks")}
            className={`px-3 py-1.5 min-h-[44px] rounded-lg transition-all ${
              entryMode === "marks"
                ? "bg-surface text-accent shadow-xs font-bold"
                : "text-text-secondary"
            }`}
          >
            বিষয়ভিত্তিক নম্বর
          </button>
          <button
            type="button"
            onClick={() => onModeChange("rubric")}
            className={`px-3 py-1.5 min-h-[44px] rounded-lg transition-all ${
              entryMode === "rubric"
                ? "bg-surface text-accent shadow-xs font-bold"
                : "text-text-secondary"
            }`}
          >
            FLN রুব্রিক দক্ষতা
          </button>
        </div>
      </div>
    </>
  );
}

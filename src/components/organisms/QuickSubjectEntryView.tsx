import { useEffect, useMemo, useRef, useState } from "react";
import { getStudentTermMarks } from "../../lib/calculations";
import { parseLocalizedNumber } from "../../lib/numerals";
import { toBn } from "../../lib/numerals";
import type { Student, SubjectSlot, TermKey } from "../../types";
import { CheckCircleIcon, AlertCircleIcon } from "../atoms";

interface QuickCellEdit {
  value: string;
  isDirty: boolean;
  validation: { isError: boolean; error?: string };
}

interface QuickRowSaveStatus {
  state: "idle" | "saving" | "saved" | "dirty" | "error";
  errorMessage?: string;
}

interface QuickSubjectEntryViewProps {
  students: Student[];
  subjects: SubjectSlot[];
  term: TermKey;
  cellEdits: Record<string, Record<string, QuickCellEdit>>;
  rowSaveStatus: Record<string, QuickRowSaveStatus>;
  onCellChange: (
    studentId: string,
    subjectName: string,
    rawValue: string,
    fullMarks: number,
  ) => void;
  onSaveRow: (studentId: string) => void;
}

export function QuickSubjectEntryView({
  students,
  subjects,
  term,
  cellEdits,
  rowSaveStatus,
  onCellChange,
  onSaveRow,
}: QuickSubjectEntryViewProps) {
  const [selectedSubjectName, setSelectedSubjectName] = useState<string>(
    () => subjects[0]?.name ?? "",
  );
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    if (
      subjects.length > 0 &&
      !subjects.some((s) => s.name === selectedSubjectName)
    ) {
      setSelectedSubjectName(subjects[0]?.name ?? "");
    }
  }, [subjects, selectedSubjectName]);

  const activeSubject = useMemo(
    () => subjects.find((s) => s.name === selectedSubjectName) ?? subjects[0],
    [subjects, selectedSubjectName],
  );

  const subjectCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const sub of subjects) {
      let filled = 0;
      for (const st of students) {
        const editVal = cellEdits[st.id]?.[sub.name]?.value;
        const saved = getStudentTermMarks(st, term)[sub.name];
        const raw = editVal !== undefined ? editVal : String(saved ?? "");
        if (parseLocalizedNumber(raw) != null) filled += 1;
      }
      counts[sub.name] = filled;
    }
    return counts;
  }, [subjects, students, cellEdits, term]);

  if (!activeSubject) {
    return (
      <div className="rounded-xl border border-dashed border-gray-200 dark:border-slate-800 p-8 text-center text-sm text-slate-600 dark:text-slate-400">
        এই শ্রেণিতে কোনো সক্রিয় বিষয় নেই।
      </div>
    );
  }

  const filledCount = subjectCounts[activeSubject.name] ?? 0;

  function focusStudentIndex(index: number) {
    const target = students[index];
    if (!target) return;
    const el = inputRefs.current[target.id];
    if (el) {
      el.focus();
      el.select();
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function jumpToFirstBlank() {
    if (!activeSubject) return;
    const idx = students.findIndex((st) => {
      const editVal = cellEdits[st.id]?.[activeSubject.name]?.value;
      const saved = getStudentTermMarks(st, term)[activeSubject.name];
      const raw = editVal !== undefined ? editVal : String(saved ?? "");
      return parseLocalizedNumber(raw) == null;
    });
    if (idx >= 0) focusStudentIndex(idx);
  }

  return (
    <div className="space-y-3.5">
      {/* Subject Selector Pills */}
      <div className="rounded-2xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-4 shadow-soft space-y-3">
        <div
          role="tablist"
          aria-label="বিষয় নির্বাচন"
          className="flex items-center gap-1.5 overflow-x-auto pb-1"
        >
          {subjects.map((sub) => {
            const isSelected = sub.name === activeSubject.name;
            const subFilled = subjectCounts[sub.name] ?? 0;
            const isComplete =
              students.length > 0 && subFilled === students.length;
            return (
              <button
                key={sub.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedSubjectName(sub.name)}
                className={`shrink-0 min-h-[44px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-heading font-semibold transition-all cursor-pointer inline-flex items-center gap-2 ${
                  isSelected
                    ? "bg-bd-green-800 text-white shadow-xs"
                    : "bg-gray-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-gray-200 dark:border-slate-700 hover:bg-gray-100 dark:hover:bg-slate-700"
                }`}
              >
                <span>{sub.name}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-micro font-bold tabular-nums ${
                    isSelected
                      ? "bg-white/20 text-white"
                      : isComplete
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300"
                        : "bg-gray-200/80 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                  }`}
                >
                  {toBn(subFilled)}/{toBn(students.length)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 dark:border-slate-800">
          <div className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 font-medium tabular-nums">
            <span className="font-heading font-bold text-slate-900 dark:text-slate-100">
              {activeSubject.name}
            </span>{" "}
            • পূর্ণমান {toBn(activeSubject.fullMarks)} • পূর্ণ{" "}
            <strong className="text-bd-green-800 dark:text-emerald-300">
              {toBn(filledCount)}/{toBn(students.length)}
            </strong>
          </div>
          {filledCount < students.length && (
            <button
              type="button"
              onClick={jumpToFirstBlank}
              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors cursor-pointer"
            >
              পরবর্তী খালি রোলে যান ›
            </button>
          )}
        </div>
      </div>

      {/* Vertical One-Handed Student Mark Cards */}
      <div className="space-y-2">
        {students.map((student, idx) => {
          const savedMarks = getStudentTermMarks(student, term);
          const edit = cellEdits[student.id]?.[activeSubject.name];
          const displayValue =
            edit !== undefined
              ? edit.value
              : savedMarks[activeSubject.name] != null
                ? String(savedMarks[activeSubject.name])
                : "";
          const isError = Boolean(edit?.validation.isError);
          const errorMessage = edit?.validation.error;
          const status = rowSaveStatus[student.id];

          return (
            <div
              key={student.id}
              className={`rounded-xl border p-3 sm:px-4 bg-white dark:bg-slate-900 transition-colors ${
                isError
                  ? "border-rose-400 dark:border-rose-700 bg-rose-50/40 dark:bg-rose-950/20"
                  : "border-gray-200 dark:border-slate-800"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="shrink-0 w-9 h-9 rounded-lg bg-bd-green-50 dark:bg-emerald-950/60 border border-bd-green-200 dark:border-emerald-800 text-bd-green-900 dark:text-emerald-200 font-heading font-bold text-sm inline-flex items-center justify-center tabular-nums">
                    {toBn(student.roll)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {student.name}
                    </p>
                    <div className="flex items-center gap-1.5 text-micro text-slate-500 dark:text-slate-400">
                      {status?.state === "saved" && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                          <CheckCircleIcon className="w-3 h-3" />
                          সংরক্ষিত
                        </span>
                      )}
                      {status?.state === "saving" && (
                        <span className="text-amber-700 dark:text-amber-400 font-semibold">
                          সংরক্ষণ হচ্ছে…
                        </span>
                      )}
                      {status?.state === "error" && (
                        <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 font-semibold">
                          <AlertCircleIcon className="w-3 h-3" />
                          {status.errorMessage || "ত্রুটি"}
                        </span>
                      )}
                      {(!status ||
                        status.state === "idle" ||
                        status.state === "dirty") && (
                        <span>পূর্ণমান {toBn(activeSubject.fullMarks)}</span>
                      )}
                    </div>
                  </div>
                </div>

                <input
                  ref={(el) => {
                    inputRefs.current[student.id] = el;
                  }}
                  type="text"
                  inputMode="decimal"
                  enterKeyHint={idx < students.length - 1 ? "next" : "done"}
                  aria-label={`রোল ${student.roll} ${student.name} — ${activeSubject.name}`}
                  value={displayValue}
                  placeholder="—"
                  onChange={(e) =>
                    onCellChange(
                      student.id,
                      activeSubject.name,
                      e.target.value,
                      activeSubject.fullMarks,
                    )
                  }
                  onBlur={() => onSaveRow(student.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === "ArrowDown") {
                      e.preventDefault();
                      onSaveRow(student.id);
                      if (idx < students.length - 1) {
                        focusStudentIndex(idx + 1);
                      }
                    } else if (e.key === "ArrowUp" && idx > 0) {
                      e.preventDefault();
                      onSaveRow(student.id);
                      focusStudentIndex(idx - 1);
                    }
                  }}
                  className={`shrink-0 w-24 sm:w-28 min-h-[44px] px-3 py-2 rounded-xl border text-center text-base font-bold tabular-nums outline-none transition-all ${
                    isError
                      ? "border-rose-500 bg-white dark:bg-slate-950 text-rose-700 dark:text-rose-300 focus:ring-2 focus:ring-rose-500/30"
                      : "border-gray-300 dark:border-slate-700 bg-gray-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:border-bd-green-700 focus:bg-white dark:focus:bg-slate-900 focus:ring-2 focus:ring-bd-green-700/20"
                  }`}
                />
              </div>

              {isError && errorMessage && (
                <p className="mt-1.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {errorMessage}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

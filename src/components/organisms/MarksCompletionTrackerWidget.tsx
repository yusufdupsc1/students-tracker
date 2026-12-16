import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { ClassConfig, Student, TermKey } from "../../types";
import { getActiveSubjects, getStudentTermMarks } from "../../lib/calculations";
import { toBn } from "../../lib/numerals";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  DataEntryIcon,
} from "../atoms";

export interface MarksCompletionTrackerWidgetProps {
  readonly classes: ClassConfig[];
  readonly students: Student[];
}

const TERM_OPTIONS: { id: TermKey; label: string }[] = [
  { id: "term1", label: "১ম প্রান্তিক" },
  { id: "term2", label: "২য় প্রান্তিক" },
  { id: "term3", label: "৩য় প্রান্তিক" },
];

interface SubjectProgress {
  name: string;
  entered: number;
  total: number;
  pct: number;
}

interface ClassProgress {
  classConfig: ClassConfig;
  studentCount: number;
  enteredCells: number;
  totalCells: number;
  pct: number;
  subjects: SubjectProgress[];
}

export function MarksCompletionTrackerWidget({
  classes,
  students,
}: MarksCompletionTrackerWidgetProps) {
  const [term, setTerm] = useState<TermKey>("term1");
  const [onlyIncomplete, setOnlyIncomplete] = useState(false);

  const { classRows, overallPct, completeClasses, totalActiveClasses } =
    useMemo(() => {
      const studentsByClass = new Map<number, Student[]>();
      for (const s of students) {
        const list = studentsByClass.get(s.classId) ?? [];
        list.push(s);
        studentsByClass.set(s.classId, list);
      }

      const sortedClasses = [...classes].sort((a, b) => a.id - b.id);
      const rows: ClassProgress[] = [];
      let grandEntered = 0;
      let grandTotal = 0;
      let doneClasses = 0;

      for (const cls of sortedClasses) {
        const clsStudents = studentsByClass.get(cls.id) ?? [];
        const activeSubjects = getActiveSubjects(cls);
        if (clsStudents.length === 0 || activeSubjects.length === 0) continue;

        let clsEntered = 0;
        const clsTotal = clsStudents.length * activeSubjects.length;
        const subjectProgress: SubjectProgress[] = [];

        for (const subj of activeSubjects) {
          let entered = 0;
          for (const st of clsStudents) {
            const marksMap = getStudentTermMarks(st, term);
            if (marksMap[subj.name] != null) {
              entered += 1;
            }
          }
          clsEntered += entered;
          subjectProgress.push({
            name: subj.name,
            entered,
            total: clsStudents.length,
            pct: Math.round((entered / clsStudents.length) * 100),
          });
        }

        const pct =
          clsTotal > 0 ? Math.round((clsEntered / clsTotal) * 100) : 0;
        if (pct === 100) doneClasses += 1;
        grandEntered += clsEntered;
        grandTotal += clsTotal;

        rows.push({
          classConfig: cls,
          studentCount: clsStudents.length,
          enteredCells: clsEntered,
          totalCells: clsTotal,
          pct,
          subjects: subjectProgress,
        });
      }

      return {
        classRows: rows,
        overallPct:
          grandTotal > 0 ? Math.round((grandEntered / grandTotal) * 100) : 0,
        completeClasses: doneClasses,
        totalActiveClasses: rows.length,
      };
    }, [classes, students, term]);

  if (totalActiveClasses === 0) return null;

  const visibleRows = onlyIncomplete
    ? classRows.filter((r) => r.pct < 100)
    : classRows;

  return (
    <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-4 sm:p-5 shadow-xs space-y-4">
      {/* Header & Term Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-bd-green-800 dark:text-emerald-300 flex items-center justify-center shrink-0">
            <DataEntryIcon size={18} />
          </div>
          <div className="min-w-0">
            <h3 className="font-heading font-bold text-slate-900 dark:text-slate-100 text-sm sm:text-base leading-snug">
              বিষয়ভিত্তিক নম্বর এন্ট্রি অগ্রগতি
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              সম্পূর্ণ শ্রেণি:{" "}
              <strong className="text-bd-green-800 dark:text-emerald-400">
                {toBn(completeClasses)}/{toBn(totalActiveClasses)}
              </strong>{" "}
              • মোট সম্পন্ন:{" "}
              <strong className="text-slate-900 dark:text-slate-100">
                {toBn(overallPct)}%
              </strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-semibold">
            {TERM_OPTIONS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTerm(t.id)}
                className={`px-2.5 py-1 rounded-md whitespace-nowrap transition-colors ${
                  term === t.id
                    ? "bg-white dark:bg-slate-700 text-bd-green-900 dark:text-emerald-200 shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setOnlyIncomplete((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors ${
              onlyIncomplete
                ? "bg-amber-50 dark:bg-amber-950/60 border-amber-400 dark:border-amber-700 text-amber-950 dark:text-amber-200"
                : "bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            }`}
          >
            {onlyIncomplete ? "✓ শুধু অসম্পূর্ণ" : "শুধু অসম্পূর্ণ"}
          </button>
        </div>
      </div>

      {/* School-wide Progress Bar */}
      <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            overallPct === 100
              ? "bg-bd-green-600"
              : overallPct >= 50
                ? "bg-emerald-500"
                : "bg-amber-500"
          }`}
          style={{ width: `${overallPct}%` }}
        />
      </div>

      {/* Class Cards Grid */}
      {visibleRows.length === 0 ? (
        <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 p-4 flex items-center justify-center gap-2 text-xs font-semibold text-bd-green-900 dark:text-emerald-200">
          <CheckCircleIcon size={16} className="shrink-0" />
          <span>এই প্রান্তিকের সকল শ্রেণি ও বিষয়ের নম্বর এন্ট্রি ১০০% সম্পন্ন!</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {visibleRows.map((row) => {
            const isComplete = row.pct === 100;
            const targetUrl = `/app/data-entry?classId=${row.classConfig.id}&term=${term}${
              isComplete ? "" : "&incomplete=1"
            }`;

            return (
              <div
                key={row.classConfig.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3 space-y-2.5 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="font-heading font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                        {row.classConfig.name}
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {toBn(row.studentCount)} জন শিক্ষার্থী
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold shrink-0 ${
                        isComplete
                          ? "bg-emerald-100 dark:bg-emerald-950/70 text-bd-green-900 dark:text-emerald-200"
                          : row.pct > 0
                            ? "bg-amber-100 dark:bg-amber-950/70 text-amber-950 dark:text-amber-200"
                            : "bg-red-100 dark:bg-red-950/70 text-red-900 dark:text-red-200"
                      }`}
                    >
                      {isComplete ? (
                        <CheckCircleIcon size={12} className="shrink-0" />
                      ) : (
                        <AlertCircleIcon size={12} className="shrink-0" />
                      )}
                      <span>{toBn(row.pct)}%</span>
                    </span>
                  </div>

                  {/* Subject Pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {row.subjects.map((subj) => {
                      const subjDone = subj.entered === subj.total;
                      const subjStarted = subj.entered > 0;
                      return (
                        <Link
                          key={subj.name}
                          to={targetUrl}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-xs font-medium transition-colors ${
                            subjDone
                              ? "bg-white dark:bg-slate-900 border-emerald-300 dark:border-emerald-800 text-bd-green-900 dark:text-emerald-300"
                              : subjStarted
                                ? "bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200"
                                : "bg-red-50/80 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-900 dark:text-red-300"
                          }`}
                        >
                          <span className="truncate max-w-28">{subj.name}</span>
                          <span className="font-bold tabular-nums">
                            {toBn(subj.entered)}/{toBn(subj.total)}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>

                <Link
                  to={targetUrl}
                  className="inline-flex items-center justify-between pt-2 border-t border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-bd-green-800 dark:text-emerald-400 hover:underline"
                >
                  <span>
                    {isComplete ? "নম্বর পর্যালোচনা করুন" : "বাকি নম্বর এন্ট্রি করুন"}
                  </span>
                  <ArrowRightIcon size={13} className="shrink-0" />
                </Link>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

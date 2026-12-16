import { useEscapeKey } from "../../hooks/useEscapeKey";
import { useMemo, useState, useEffect, useCallback } from "react";
import type {
  AttendanceRecord,
  ClassConfig,
  GradingScaleRow,
  MTRRecord,
  School,
  Student,
  TermKey,
} from "../../types";
import {
  calculateAverage,
  getActiveSubjects,
  getStudentTermMarks,
  passThreshold,
} from "../../lib/calculations";
import { toBn } from "../../lib/numerals";
import {
  AlertCircleIcon,
  CheckCircleIcon,
  CloseIcon,
  PrinterIcon,
  SparklesIcon,
} from "../atoms";
import { RemedialGuardianOutreach } from "../molecules/RemedialGuardianOutreach";
import {
  REMEDIAL_ACTION_OPTIONS,
  REMEDIAL_STATUS_OPTIONS,
  RemedialRegisterSheet,
  type RemedialActionTag,
  type RemedialEntry,
  type RemedialStatus,
  type WeakStudentRow,
} from "./RemedialRegisterSheet";

export interface RemedialRegisterModalProps {
  isOpen: boolean;
  school: School | undefined;
  classes: ClassConfig[];
  students: Student[];
  attendanceRecords: AttendanceRecord[];
  mtrRecords: MTRRecord[];
  scale: GradingScaleRow[];
  onClose: () => void;
}

const TERM_OPTIONS: { id: TermKey; label: string }[] = [
  { id: "term1", label: "১ম প্রান্তিক" },
  { id: "term2", label: "২য় প্রান্তিক" },
  { id: "term3", label: "৩য় প্রান্তিক" },
];

function getStorageKey(schoolId?: string) {
  return `bdgps_remedial_register_v1_${schoolId || "default"}`;
}

function loadEntries(schoolId?: string): Record<string, RemedialEntry> {
  try {
    const raw = localStorage.getItem(getStorageKey(schoolId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, RemedialEntry>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveEntries(
  schoolId: string | undefined,
  entries: Record<string, RemedialEntry>,
) {
  try {
    localStorage.setItem(getStorageKey(schoolId), JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function RemedialRegisterModal({
  isOpen,
  school,
  classes,
  students,
  attendanceRecords,
  mtrRecords,
  scale,
  onClose,
}: RemedialRegisterModalProps) {
  useEscapeKey(onClose, isOpen);
  const [selectedTerm, setSelectedTerm] = useState<TermKey>("term1");
  const [selectedClassId, setSelectedClassId] = useState<number | "all">("all");
  const [riskFilter, setRiskFilter] = useState<"all" | "high" | "medium">(
    "all",
  );
  const [viewMode, setViewMode] = useState<"assign" | "preview">("assign");
  const [entries, setEntries] = useState<Record<string, RemedialEntry>>(() =>
    loadEntries(school?.id),
  );

  useEffect(() => {
    if (isOpen) {
      setEntries(loadEntries(school?.id));
    }
  }, [isOpen, school?.id]);

  const updateEntry = useCallback(
    (studentId: string, updater: (prev: RemedialEntry) => RemedialEntry) => {
      setEntries((prev) => {
        const current: RemedialEntry = prev[studentId] ?? {
          actions: [],
          status: "planned",
          note: "",
          updatedAt: new Date().toISOString(),
        };
        const next = {
          ...prev,
          [studentId]: {
            ...updater(current),
            updatedAt: new Date().toISOString(),
          },
        };
        saveEntries(school?.id, next);
        return next;
      });
    },
    [school?.id],
  );

  const toggleAction = useCallback(
    (studentId: string, action: RemedialActionTag) => {
      updateEntry(studentId, (curr) => {
        const exists = curr.actions.includes(action);
        return {
          ...curr,
          actions: exists
            ? curr.actions.filter((a) => a !== action)
            : [...curr.actions, action],
        };
      });
    },
    [updateEntry],
  );

  const setStatus = useCallback(
    (studentId: string, status: RemedialStatus) => {
      updateEntry(studentId, (curr) => ({ ...curr, status }));
    },
    [updateEntry],
  );

  const setNote = useCallback(
    (studentId: string, note: string) => {
      updateEntry(studentId, (curr) => ({ ...curr, note }));
    },
    [updateEntry],
  );

  // Build attendance percentage map per student from live attendance records
  const attendanceMap = useMemo(() => {
    const totals = new Map<string, { present: number; total: number }>();
    for (const rec of attendanceRecords) {
      const bucket = totals.get(rec.studentId) ?? { present: 0, total: 0 };
      bucket.total += 1;
      if (rec.status === "present") {
        bucket.present += 1;
      }
      totals.set(rec.studentId, bucket);
    }
    const pctMap = new Map<string, number>();
    for (const [sid, b] of totals.entries()) {
      if (b.total > 0) {
        pctMap.set(sid, Math.round((b.present / b.total) * 100));
      }
    }
    return pctMap;
  }, [attendanceRecords]);

  // Build MTR competency gap map per student
  const mtrMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const rec of mtrRecords) {
      const gaps: string[] = [];
      if (rec.banglaReading === "no") gaps.push("বাংলা পঠন");
      if (rec.mathFourRules === "no") gaps.push("গণিত ৪ নিয়ম");
      if (rec.englishReading === "no") gaps.push("English পঠন");
      if (gaps.length > 0) {
        map.set(rec.studentId, gaps);
      }
    }
    return map;
  }, [mtrRecords]);

  // Auto-detect all weak/at-risk students across selected filters
  const allWeakRows = useMemo<WeakStudentRow[]>(() => {
    const classMap = new Map(classes.map((c) => [c.id, c]));
    const minPass = passThreshold(scale);
    const lowAvgCutoff = Math.max(40, minPass);
    const detected: WeakStudentRow[] = [];

    for (const student of students) {
      const cls = classMap.get(student.classId);
      if (!cls) continue;

      const subjects = getActiveSubjects(cls);
      const marksMap = getStudentTermMarks(student, selectedTerm);
      const threshold = student.specialNeeds ? Math.min(minPass, 33) : minPass;
      let enteredCount = 0;
      const failedSubjects: string[] = [];
      for (const s of subjects) {
        const mark = marksMap[s.name];
        if (mark == null) continue;
        enteredCount += 1;
        if ((mark / s.fullMarks) * 100 < threshold) {
          failedSubjects.push(s.name);
        }
      }
      const avg =
        enteredCount > 0 ? calculateAverage(student, cls, selectedTerm) : null;

      const attPct =
        attendanceMap.get(student.id) ??
        (typeof student.attendance === "number" ? student.attendance : null);
      const mtrGaps = mtrMap.get(student.id) ?? [];

      const reasons: string[] = [];
      let signalCount = 0;

      if (failedSubjects.length > 0) {
        signalCount += 1;
        reasons.push(
          `অকৃতকার্য (${failedSubjects.slice(0, 3).join(", ")}${
            failedSubjects.length > 3
              ? ` +${toBn(failedSubjects.length - 3)}`
              : ""
          })`,
        );
      } else if (avg !== null && subjects.length > 0 && avg < lowAvgCutoff) {
        signalCount += 1;
        reasons.push(`কম গড় (${toBn(Math.round(avg))}%)`);
      }

      if (attPct !== null && attPct < 80) {
        signalCount += 1;
        reasons.push(`কম উপস্থিতি (${toBn(attPct)}%)`);
      }

      if (mtrGaps.length > 0) {
        signalCount += 1;
        reasons.push(`MTR ঘাটতি: ${mtrGaps.join(", ")}`);
      }

      if (signalCount === 0) continue;

      const isHighRisk =
        signalCount >= 2 ||
        failedSubjects.length > 0 ||
        (avg !== null && avg < minPass);

      detected.push({
        student,
        className: cls.name,
        avg,
        failedSubjects,
        attendancePct: attPct,
        mtrGaps,
        riskLevel: isHighRisk ? "high" : "medium",
        reasons,
      });
    }

    return detected.sort((a, b) => {
      if (a.riskLevel !== b.riskLevel) {
        return a.riskLevel === "high" ? -1 : 1;
      }
      if (a.student.classId !== b.student.classId) {
        return a.student.classId - b.student.classId;
      }
      return a.student.roll - b.student.roll;
    });
  }, [classes, students, scale, selectedTerm, attendanceMap, mtrMap]);

  const filteredRows = useMemo(() => {
    return allWeakRows.filter((row) => {
      if (
        selectedClassId !== "all" &&
        row.student.classId !== selectedClassId
      ) {
        return false;
      }
      if (riskFilter !== "all" && row.riskLevel !== riskFilter) {
        return false;
      }
      return true;
    });
  }, [allWeakRows, selectedClassId, riskFilter]);

  const handleAutoSuggest = useCallback(() => {
    setEntries((prev) => {
      const next = { ...prev };
      const now = new Date().toISOString();
      for (const row of filteredRows) {
        const existing = next[row.student.id];
        if (existing && existing.actions.length > 0) continue;

        const suggested: RemedialActionTag[] = [];
        if (
          row.failedSubjects.length > 0 ||
          (row.avg !== null && row.avg < 40)
        ) {
          suggested.push("extra_class");
        }
        if (row.attendancePct !== null && row.attendancePct < 80) {
          suggested.push("guardian_meet");
          if (row.attendancePct < 65) suggested.push("home_visit");
        }
        if (
          row.mtrGaps.includes("বাংলা পঠন") ||
          row.mtrGaps.includes("English পঠন")
        ) {
          suggested.push("reading_drill");
        }
        if (row.mtrGaps.includes("গণিত ৪ নিয়ম")) {
          suggested.push("math_drill");
        }
        if (suggested.length === 0) {
          suggested.push("extra_class");
        }

        next[row.student.id] = {
          actions: suggested,
          status: existing?.status ?? "planned",
          note: existing?.note ?? "",
          updatedAt: now,
        };
      }
      saveEntries(school?.id, next);
      return next;
    });
  }, [filteredRows, school?.id]);

  if (!isOpen) return null;

  const termLabel =
    TERM_OPTIONS.find((t) => t.id === selectedTerm)?.label ?? "১ম প্রান্তিক";
  const classScopeLabel =
    selectedClassId === "all"
      ? "সকল শ্রেণি"
      : (classes.find((c) => c.id === selectedClassId)?.name ?? "নির্বাচিত");
  const printedDateBn = new Date().toLocaleDateString("bn-BD", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs overflow-y-auto print:static print:bg-white print:overflow-visible"
      role="dialog"
      aria-modal="true"
      aria-label="নিরাময়মূলক পাঠদান রেজিস্টার"
    >
      <div className="min-h-full p-3 sm:p-5 print:p-0 flex flex-col items-center">
        {/* Sticky Screen Toolbar */}
        <div className="no-print static md:sticky md:top-2 z-20 w-full max-w-5xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-3 sm:p-4 mb-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
                <AlertCircleIcon size={18} />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                  নিরাময়মূলক পাঠদান রেজিস্টার (ATEO)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  স্বয়ংক্রিয়ভাবে চিহ্নিত:{" "}
                  <strong className="text-bd-red-700 dark:text-red-400">
                    {toBn(filteredRows.length)} জন
                  </strong>{" "}
                  দুর্বল/ঝুঁকিপূর্ণ শিক্ষার্থী
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAutoSuggest}
                disabled={filteredRows.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-bd-green-900 dark:text-emerald-200 text-xs font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/60 disabled:opacity-50 transition-colors"
              >
                <SparklesIcon size={14} />
                <span>স্বয়ংক্রিয় পদক্ষেপ</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-bd-green-800 text-white text-xs font-semibold hover:bg-bd-green-900 transition-colors shadow-xs"
              >
                <PrinterIcon size={14} />
                <span>প্রিন্ট / PDF (A4)</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="বন্ধ করুন"
                className="w-11 h-11 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <CloseIcon size={18} />
              </button>
            </div>
          </div>

          {/* Filters & View Switcher */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <select
              aria-label="প্রান্তিক নির্বাচন"
              value={selectedTerm}
              onChange={(e) => setSelectedTerm(e.target.value as TermKey)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              {TERM_OPTIONS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>

            <select
              aria-label="শ্রেণি নির্বাচন"
              value={
                selectedClassId === "all" ? "all" : String(selectedClassId)
              }
              onChange={(e) =>
                setSelectedClassId(
                  e.target.value === "all" ? "all" : Number(e.target.value),
                )
              }
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              <option value="all">সকল শ্রেণি</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-semibold">
              {(
                [
                  { id: "all", label: "সকল" },
                  { id: "high", label: "অতি-ঝুঁকি" },
                  { id: "medium", label: "নজরদারি" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRiskFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-md whitespace-nowrap transition-colors ${
                    riskFilter === opt.id
                      ? "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="ml-auto inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setViewMode("assign")}
                className={`px-3 py-1 rounded-md whitespace-nowrap transition-colors ${
                  viewMode === "assign"
                    ? "bg-bd-green-800 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                পদক্ষেপ নির্ধারণ
              </button>
              <button
                type="button"
                onClick={() => setViewMode("preview")}
                className={`px-3 py-1 rounded-md whitespace-nowrap transition-colors ${
                  viewMode === "preview"
                    ? "bg-bd-green-800 text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                A4 প্রিন্ট প্রিভিউ
              </button>
            </div>
          </div>
        </div>

        {/* Interactive Action Assignment List (screen only) */}
        {viewMode === "assign" && (
          <div className="no-print w-full max-w-5xl space-y-3 mb-6">
            {filteredRows.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
                <CheckCircleIcon
                  size={32}
                  className="mx-auto text-emerald-600"
                />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  এই ফিল্টারে কোনো দুর্বল শিক্ষার্থী চিহ্নিত হয়নি!
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  নম্বর, উপস্থিতি (&lt;৮০%) বা MTR ঘাটতি থাকলে শিক্ষার্থীরা
                  স্বয়ংক্রিয়ভাবে এখানে তালিকাভুক্ত হবে।
                </p>
              </div>
            ) : (
              filteredRows.map((row) => {
                const entry = entries[row.student.id] ?? {
                  actions: [],
                  status: "planned" as RemedialStatus,
                  note: "",
                  updatedAt: "",
                };
                return (
                  <div
                    key={row.student.id}
                    className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 shadow-xs space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                            {row.student.name}
                          </span>
                          <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            {row.className} • রোল {toBn(row.student.roll)}
                          </span>
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                              row.riskLevel === "high"
                                ? "bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300"
                                : "bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300"
                            }`}
                          >
                            {row.riskLevel === "high"
                              ? "অতি-ঝুঁকিপূর্ণ"
                              : "নজরদারি প্রয়োজন"}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                          কারণ: {row.reasons.join(" • ")}
                        </p>
                      </div>

                      {/* Status Selector */}
                      <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-semibold shrink-0">
                        {REMEDIAL_STATUS_OPTIONS.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => setStatus(row.student.id, st.id)}
                            className={`px-2 py-1 rounded-md whitespace-nowrap transition-colors ${
                              entry.status === st.id
                                ? st.id === "improved"
                                  ? "bg-emerald-700 text-white"
                                  : "bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs"
                                : "text-slate-600 dark:text-slate-400"
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 1-Tap Action Chips */}
                    <div className="flex flex-wrap gap-1.5">
                      {REMEDIAL_ACTION_OPTIONS.map((opt) => {
                        const active = entry.actions.includes(opt.id);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => toggleAction(row.student.id, opt.id)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                              active
                                ? "bg-bd-green-800 border-bd-green-800 text-white"
                                : "bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-bd-green-700"
                            }`}
                          >
                            {active ? "✓ " : "+ "}
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Short Remark Input */}
                    <input
                      type="text"
                      value={entry.note}
                      onChange={(e) => setNote(row.student.id, e.target.value)}
                      placeholder="শিক্ষকের সংক্ষিপ্ত মন্তব্য / পরবর্তী তারিখ (ঐচ্ছিক)..."
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-bd-green-700"
                    />

                    <RemedialGuardianOutreach
                      schoolName={school?.name || "সরকারি প্রাথমিক বিদ্যালয়"}
                      studentName={row.student.name}
                      className={row.className}
                      roll={row.student.roll}
                      guardianPhone={
                        row.student.guardianPhone || row.student.phone
                      }
                      termLabel={termLabel}
                      reasons={row.reasons}
                      actionLabels={REMEDIAL_ACTION_OPTIONS.filter((o) =>
                        entry.actions.includes(o.id),
                      ).map((o) => o.shortLabel)}
                      note={entry.note}
                    />
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Printable A4 Sheet (always visible on print; visible on screen when preview mode is active) */}
        <div
          className={`w-full ${
            viewMode === "preview" ? "block" : "hidden print:block"
          }`}
        >
          <RemedialRegisterSheet
            school={school}
            rows={filteredRows}
            entries={entries}
            termLabel={termLabel}
            classScopeLabel={classScopeLabel}
            printedDateBn={printedDateBn}
          />
        </div>
      </div>
    </div>
  );
}

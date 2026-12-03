import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useNavigate } from "react-router-dom";
import { db } from "../db/schema";
import { getActiveSubjects, getStudentTermMarks } from "../lib/calculations";
import { CLASS_NAMES } from "../lib/classes";
import {
  getFLSkills,
  PHASE_LABELS,
  SUBJECT_LABELS,
  type FLNPhase,
  type FLNSubject,
} from "../lib/flnSkills";
import { type Actor } from "../auth/policy";
import { useOptionalVerifiedActor } from "../hooks/useVerifiedActor";
import { useInFlightAction } from "../hooks/useInFlightAction";
import { generateUuidV7 } from "../domain/ids";
import {
  saveFlnRubricAuthorized,
  saveStudentTermMarksAuthorized,
} from "../services";
import { validateMarkInput } from "../lib/marksEntry";
import { toBn } from "../lib/numerals";
import { useToast } from "./Toast";
import { CheckIcon, CloseIcon, DataEntryIcon, ReportCardIcon } from "./Icons";
import type { ClassConfig, Student, TermKey } from "../types";

const TERMS: { k: TermKey; label: string }[] = [
  { k: "term1", label: "১ম প্রান্তিক" },
  { k: "term2", label: "২য় প্রান্তিক" },
  { k: "term3", label: "৩য় প্রান্তিক" },
];

const FLN_SUBJECTS: FLNSubject[] = ["bangla", "math", "english"];
const FLN_PHASES: FLNPhase[] = ["baseline", "midline", "endline"];

export interface FLNMarkEntryModalProps {
  initialStudentId?: string;
  initialClassId: number;
  students: Student[];
  classes: ClassConfig[];
  schoolId?: string;
  onClose: () => void;
  actor?: Actor | null;
}

export function FLNMarkEntryModal({
  initialStudentId,
  initialClassId,
  students,
  classes,
  schoolId: _schoolId,
  onClose,
  actor,
}: FLNMarkEntryModalProps) {
  const { show } = useToast();
  const verifiedActor = useOptionalVerifiedActor(actor);
  const navigate = useNavigate();
  const modalRef = useRef<HTMLDivElement>(null);

  const [selectedClassId, setSelectedClassId] =
    useState<number>(initialClassId);
  const classStudents = useMemo(
    () =>
      students
        .filter((s) => s.classId === selectedClassId)
        .sort((a, b) => (a.roll || 0) - (b.roll || 0)),
    [students, selectedClassId],
  );

  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    () => initialStudentId || classStudents[0]?.id || "",
  );
  const [entryMode, setEntryMode] = useState<"marks" | "rubric">("marks");
  const [term, setTerm] = useState<TermKey>("term1");
  const [flnSubject, setFlnSubject] = useState<FLNSubject>("bangla");
  const [flnPhase, setFlnPhase] = useState<FLNPhase>("baseline");
  const [rawMarks, setRawMarks] = useState<Record<string, string>>({});
  const [rawRubric, setRawRubric] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const submitOpIdRef = useRef<string | null>(null);

  const classConfig = useMemo(
    () => classes.find((c) => c.id === selectedClassId),
    [classes, selectedClassId],
  );
  const activeSubjects = useMemo(
    () => (classConfig ? getActiveSubjects(classConfig) : []),
    [classConfig],
  );
  const student = useMemo(
    () =>
      classStudents.find((s) => s.id === selectedStudentId) ?? classStudents[0],
    [classStudents, selectedStudentId],
  );

  useEffect(() => {
    const firstStudent = classStudents[0];
    if (
      firstStudent &&
      !classStudents.some((s) => s.id === selectedStudentId)
    ) {
      setSelectedStudentId(firstStudent.id);
    }
  }, [classStudents, selectedStudentId]);

  const existingFlnRecord = useLiveQuery(
    () =>
      student
        ? db.flnPhases.get(
            `${student.classId}_${student.roll}_${flnPhase}_${flnSubject}`,
          )
        : undefined,
    [student?.id, student?.classId, student?.roll, flnPhase, flnSubject],
  );

  // Sync subject mark form state whenever student or term changes
  useEffect(() => {
    setError("");
    if (!student) {
      setRawMarks({});
      return;
    }
    const existing = getStudentTermMarks(student, term);
    const next: Record<string, string> = {};
    for (const sub of activeSubjects) {
      const m = existing[sub.name];
      next[sub.name] = m == null ? "" : String(m);
    }
    setRawMarks(next);
  }, [student, term, activeSubjects]);

  // Sync FLN rubric inputs whenever student, subject, phase, or live record changes
  useEffect(() => {
    setError("");
    const skills = getFLSkills(flnSubject);
    const next: Record<string, string> = {};
    for (const sk of skills) {
      const v = existingFlnRecord?.scores?.[sk.key];
      next[sk.key] = v == null ? "" : String(v);
    }
    setRawRubric(next);
  }, [student?.id, flnSubject, flnPhase, existingFlnRecord]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const getFocusable = () =>
      modalRef.current
        ? Array.from(
            modalRef.current.querySelectorAll<HTMLElement>(
              'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          )
        : [];
    getFocusable()[0]?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab" && modalRef.current) {
        const items = getFocusable();
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previouslyFocused?.focus();
    };
  }, []);

  const skills = useMemo(() => getFLSkills(flnSubject), [flnSubject]);

  const saveMarksAction = useInFlightAction(async () => {
    setError("");
    if (!student || !classConfig) return;
    if (!verifiedActor) {
      setError("নম্বর সংরক্ষণের জন্য লগইন প্রয়োজন");
      return;
    }
    try {
      const opId = submitOpIdRef.current ?? generateUuidV7();
      submitOpIdRef.current = opId;
      await saveStudentTermMarksAuthorized(verifiedActor, {
        studentId: student.id,
        classConfig,
        term,
        rawMarks,
        requireAtLeastOne: true,
        expectedVersion: student.version,
        opId,
      });
      submitOpIdRef.current = null;
      show(`${student.name} — নম্বর সংরক্ষিত হয়েছে ✓`, "success");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "সংরক্ষণে সমস্যা হয়েছে");
    }
  });

  const saveRubricAction = useInFlightAction(async () => {
    setError("");
    if (!student) return;
    if (!verifiedActor) {
      setError("রুব্রিক সংরক্ষণের জন্য লগইন প্রয়োজন");
      return;
    }
    try {
      const opId = submitOpIdRef.current ?? generateUuidV7();
      submitOpIdRef.current = opId;
      await saveFlnRubricAuthorized(verifiedActor, {
        student,
        phase: flnPhase,
        subject: flnSubject,
        rawScores: rawRubric,
        requireAtLeastOne: true,
        opId,
      });
      submitOpIdRef.current = null;
      show(`${student.name} — FLN রুব্রিক সংরক্ষিত হয়েছে ✓`, "success");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "সংরক্ষণে সমস্যা হয়েছে");
    }
  });

  const saving = saveMarksAction.inFlight || saveRubricAction.inFlight;

  function handleSaveMarks(e: React.FormEvent) {
    e.preventDefault();
    void saveMarksAction.run();
  }

  function handleSaveRubric(e: React.FormEvent) {
    e.preventDefault();
    void saveRubricAction.run();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="fln-mark-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-gray-950/60 backdrop-blur-sm p-0 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        className="bg-surface w-full max-w-2xl rounded-t-2xl sm:rounded-2xl shadow-xl border border-border flex flex-col max-h-[92dvh] overflow-hidden"
      >
        {/* Header */}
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
                {student
                  ? ` • রোল ${toBn(student.roll)} — ${student.name}`
                  : ""}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {student && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate(
                    `/app/report-card?classId=${student.classId}&studentId=${encodeURIComponent(student.id)}`,
                  );
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-border bg-surface text-text-secondary hover:text-text-primary hover:bg-surface-raised transition-colors"
              >
                <ReportCardIcon size={13} />
                <span className="hidden sm:inline">রিপোর্ট কার্ড</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-text-secondary hover:text-text-primary hover:bg-surface-raised transition-colors"
              aria-label="বন্ধ করুন"
            >
              <CloseIcon size={18} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-5 py-4 space-y-4">
          {/* Student & Class Switcher */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-bold text-text-secondary">
                শ্রেণি
              </span>
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(Number(e.target.value))}
                aria-label="শ্রেণি নির্বাচন"
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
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
                onChange={(e) => setSelectedStudentId(e.target.value)}
                aria-label="শিক্ষার্থী নির্বাচন"
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-text-primary focus:border-accent focus:outline-none"
              >
                {classStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    রোল {toBn(s.roll)} — {s.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Entry Mode Tabs */}
          <div className="inline-flex rounded-xl bg-gray-100 dark:bg-slate-800 p-1 border border-gray-200 dark:border-slate-700 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setEntryMode("marks")}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                entryMode === "marks"
                  ? "bg-white dark:bg-slate-900 text-bd-green-900 dark:text-emerald-300 shadow-xs font-bold"
                  : "text-slate-700 dark:text-slate-300"
              }`}
            >
              বিষয়ভিত্তিক নম্বর
            </button>
            <button
              type="button"
              onClick={() => setEntryMode("rubric")}
              className={`px-3 py-1.5 rounded-lg transition-all ${
                entryMode === "rubric"
                  ? "bg-white dark:bg-slate-900 text-bd-green-900 dark:text-emerald-300 shadow-xs font-bold"
                  : "text-slate-700 dark:text-slate-300"
              }`}
            >
              FLN রুব্রিক দক্ষতা
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-semibold p-3"
            >
              {error}
            </div>
          )}

          {!student ? (
            <p className="text-sm text-text-secondary py-6 text-center">
              এই শ্রেণিতে কোনো শিক্ষার্থী নেই।
            </p>
          ) : entryMode === "marks" ? (
            <form onSubmit={handleSaveMarks} className="space-y-4">
              {/* Term Selector */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-text-secondary">
                  প্রান্তিক:
                </span>
                {TERMS.map((t) => (
                  <button
                    key={t.k}
                    type="button"
                    onClick={() => setTerm(t.k)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      term === t.k
                        ? "bg-bd-green-800 text-white shadow-xs"
                        : "border border-border bg-surface text-text-secondary hover:bg-surface-raised"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {activeSubjects.length === 0 ? (
                <p className="text-sm text-text-secondary">
                  এই শ্রেণিতে কোনো সক্রিয় বিষয় নেই।
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeSubjects.map((sub) => {
                    const val = rawMarks[sub.name] ?? "";
                    const validation =
                      val.trim() === ""
                        ? { isValid: true, isError: false }
                        : validateMarkInput(val, sub.fullMarks, false);
                    return (
                      <div
                        key={sub.name}
                        className="rounded-xl border border-border bg-surface-raised p-3"
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <label
                            htmlFor={`cockpit-mark-${sub.name}`}
                            className="text-xs font-bold text-text-primary"
                          >
                            {sub.name}
                          </label>
                          <span className="text-xs font-semibold text-text-secondary bg-surface px-2 py-0.5 rounded border border-border">
                            পূর্ণমান: {toBn(sub.fullMarks)}
                          </span>
                        </div>
                        <input
                          id={`cockpit-mark-${sub.name}`}
                          type="text"
                          inputMode="decimal"
                          value={val}
                          onChange={(e) =>
                            setRawMarks((prev) => ({
                              ...prev,
                              [sub.name]: e.target.value,
                            }))
                          }
                          placeholder={`০ – ${toBn(sub.fullMarks)}`}
                          aria-label={`${sub.name} নম্বর`}
                          aria-invalid={validation.isError}
                          className={`w-full rounded-lg border px-3 py-2 text-sm bg-surface text-text-primary focus:outline-none ${
                            validation.isError
                              ? "border-rose-500 bg-rose-50/50 dark:bg-rose-950/30"
                              : "border-border focus:border-accent"
                          }`}
                        />
                        {validation.isError && validation.message && (
                          <p
                            role="alert"
                            className="mt-1 text-xs text-rose-600 dark:text-rose-400 font-medium"
                          >
                            {validation.message}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-border bg-surface text-sm font-semibold text-text-secondary hover:bg-surface-raised transition-colors"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={saving || activeSubjects.length === 0}
                  className="btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold rounded-xl disabled:opacity-50"
                >
                  <CheckIcon size={16} className="text-white" />
                  <span>{saving ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</span>
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSaveRubric} className="space-y-4">
              <div className="flex flex-wrap gap-3 items-center justify-between">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-text-secondary">
                    বিষয়:
                  </span>
                  {FLN_SUBJECTS.map((subj) => (
                    <button
                      key={subj}
                      type="button"
                      onClick={() => setFlnSubject(subj)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                        flnSubject === subj
                          ? "bg-bd-green-800 text-white"
                          : "border border-border bg-surface text-text-secondary"
                      }`}
                    >
                      {SUBJECT_LABELS[subj]}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-text-secondary">
                    পর্যায়:
                  </span>
                  {FLN_PHASES.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setFlnPhase(p)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${
                        flnPhase === p
                          ? "bg-bd-green-800 text-white"
                          : "border border-border bg-surface text-text-secondary"
                      }`}
                    >
                      {PHASE_LABELS[p]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {skills.map((sk) => {
                  const val = rawRubric[sk.key] ?? "";
                  const validation =
                    val.trim() === ""
                      ? { isValid: true, isError: false }
                      : validateMarkInput(val, sk.maxScore, false);
                  return (
                    <div
                      key={sk.key}
                      className="rounded-xl border border-border bg-surface-raised p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label
                          htmlFor={`cockpit-fln-${sk.key}`}
                          className="text-xs font-bold text-text-primary"
                        >
                          {sk.label}
                        </label>
                        <span className="text-micro font-semibold text-text-secondary shrink-0">
                          পূর্ণমান: {toBn(sk.maxScore)}
                        </span>
                      </div>
                      <input
                        id={`cockpit-fln-${sk.key}`}
                        type="text"
                        inputMode="decimal"
                        value={val}
                        onChange={(e) =>
                          setRawRubric((prev) => ({
                            ...prev,
                            [sk.key]: e.target.value,
                          }))
                        }
                        placeholder={`০ – ${toBn(sk.maxScore)}`}
                        aria-label={sk.label}
                        aria-invalid={validation.isError}
                        className={`w-full rounded-lg border px-2.5 py-1.5 text-sm bg-surface text-text-primary focus:outline-none ${
                          validation.isError
                            ? "border-rose-500 bg-rose-50/50 dark:bg-rose-950/30"
                            : "border-border focus:border-accent"
                        }`}
                      />
                      {validation.isError && validation.message && (
                        <p
                          role="alert"
                          className="mt-1 text-xs text-rose-600 dark:text-rose-400 font-medium"
                        >
                          {validation.message}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-border bg-surface text-sm font-semibold text-text-secondary hover:bg-surface-raised transition-colors"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold rounded-xl disabled:opacity-50"
                >
                  <CheckIcon size={16} className="text-white" />
                  <span>{saving ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

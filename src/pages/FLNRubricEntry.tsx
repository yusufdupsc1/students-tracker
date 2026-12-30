import {
  useCallback,
  useMemo,
  useRef,
  useState,
  useEffect,
  useLayoutEffect,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { DEFAULT_SCHOOL } from "../db/seed";
import { useDbFallbackTimeout } from "../hooks/useDbFallbackTimeout";
import { useDebouncedCallback } from "../hooks/useDebouncedCallback";
import { usePrintAction } from "../hooks/useInFlightAction";
import { useAuth } from "../contexts/AuthContext";
import { resolveVerifiedActor } from "../hooks/useVerifiedActor";
import {
  copyFlnPhaseScores,
  fillAbsentFlnAsBlank,
  restoreSnapshotById,
  saveFlnPhaseBatchAuthorized,
} from "../services";
import { type FlnStudentPatch } from "../lib/marksEntry";
import { parseAppSearchParams } from "../lib/lightweightParsers";
import { reportError } from "../lib/errorReporter";
import { useToast } from "../contexts/ToastContext";
import {
  DataEntryIcon,
  PrinterIcon,
  CheckCircleIcon,
  ArrowLeftIcon,
  AlertCircleIcon,
  CopyIcon,
  FilterIcon,
  UndoIcon,
  SaveIcon,
  ClockIcon,
  XCircleIcon,
} from "../components/atoms";
import { findFLNRecord } from "../lib/flnAnalytics";
import {
  getFLSkills,
  PHASE_LABELS,
  CLASS_NAMES_FLN,
  SUBJECT_LABELS,
  type FLNPhase,
} from "../lib/flnSkills";
import { toBn } from "../lib/numerals";
import {
  handleKeyboardNavigation,
  parseCellInput,
  validateCellValue,
  CellCoordinate,
  SpreadsheetDimensions,
  createCellId,
  setupBeforeUnloadWarning,
} from "../lib/spreadsheet";
import { SCHOOL_ID } from "../lib/schoolScope";

type SubjectTab = "bangla" | "math" | "english";

const DEBOUNCE_MS = 800;

const PHASES: { id: FLNPhase; label: string }[] = [
  { id: "baseline", label: "বেইজলাইন" },
  { id: "midline", label: "মিডলাইন" },
  { id: "endline", label: "এন্ডলাইন" },
];

interface CellEdit {
  value: string;
  isDirty: boolean;
  validation: ReturnType<typeof validateCellValue>;
}

interface RowSaveStatus {
  state: "idle" | "saving" | "saved" | "dirty" | "error";
  lastSavedAt?: Date;
  errorMessage?: string;
}

export default function FLNRubricEntry() {
  const { profile, actor } = useAuth();
  const verifiedActor = resolveVerifiedActor(actor, profile);
  const { show, showUndo } = useToast();
  const schoolId =
    verifiedActor?.scope.schoolId ||
    profile?.school?.id ||
    profile?.school_id ||
    SCHOOL_ID;
  const [searchParams, setSearchParams] = useSearchParams();
  const parsedUrlParams = useMemo(
    () => parseAppSearchParams(searchParams),
    [searchParams],
  );

  const [classId, setClassId] = useState<number | null>(
    parsedUrlParams.classId ?? null,
  );
  const [activeSubject, setActiveSubject] = useState<SubjectTab>(
    parsedUrlParams.subject ?? "bangla",
  );
  const [phase, setPhase] = useState<FLNPhase>(
    parsedUrlParams.phase ?? "baseline",
  );

  const [cellEdits, setCellEdits] = useState<
    Record<string, Record<string, CellEdit>>
  >({});
  const [rowSaveStatus, setRowSaveStatus] = useState<
    Record<string, RowSaveStatus>
  >({});
  const [saving, setSaving] = useState<boolean>(false);
  const [saved, setSaved] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showIncompleteOnly, setShowIncompleteOnly] = useState(false);
  const [lastSnapshotId, setLastSnapshotId] = useState<number | null>(null);
  const printAction = usePrintAction();

  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMounted = useRef(false);
  const focusedCell = useRef<CellCoordinate | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement>>({});
  const lastScopeRef = useRef<string>("");
  const cellEditsRef = useRef(cellEdits);
  const recentlyClearedRef = useRef<Map<string, Set<string>>>(new Map());
  useLayoutEffect(() => {
    cellEditsRef.current = cellEdits;
  }, [cellEdits]);
  const scopeRef = useRef<{
    classId: number | null;
    subject: SubjectTab;
    phase: FLNPhase;
    schoolId: string;
    clsStudents: NonNullable<typeof students>;
  }>({
    classId,
    subject: activeSubject,
    phase,
    schoolId,
    clsStudents: [],
  });

  const dbTimedOut = useDbFallbackTimeout(2500);
  const schoolRaw = useLiveQuery(() => db.school.get("school"));
  const school = schoolRaw ?? (dbTimedOut ? DEFAULT_SCHOOL : undefined);
  const classes = useLiveQuery(
    () =>
      schoolId
        ? db.classes.where("schoolId").equals(schoolId).toArray()
        : db.classes.toArray(),
    [schoolId],
  );
  const students = useLiveQuery(
    () =>
      schoolId
        ? db.students.where("schoolId").equals(schoolId).toArray()
        : db.students.toArray(),
    [schoolId],
  );
  const flnRecords = useLiveQuery(
    () =>
      schoolId
        ? db.flnPhases.where("schoolId").equals(schoolId).toArray()
        : db.flnPhases.toArray(),
    [schoolId],
  );

  const subtasks = useMemo(() => getFLSkills(activeSubject), [activeSubject]);

  const clsStudents = useMemo(() => {
    if (!students || classId == null) return [];
    return students
      .filter((s) => s.classId === classId)
      .sort((a, b) => (a.roll || 0) - (b.roll || 0));
  }, [students, classId]);

  scopeRef.current = {
    classId,
    subject: activeSubject,
    phase,
    schoolId,
    clsStudents,
  };

  const filteredStudents = useMemo(() => {
    if (!showIncompleteOnly) return clsStudents;
    return clsStudents.filter((s) => {
      const studentEdits = cellEdits[s.id] ?? {};
      // Keep rows with in-progress dirty edits visible until saved so typing doesn't unmount the row mid-entry
      if (Object.values(studentEdits).some((c) => c?.isDirty)) {
        return true;
      }
      const savedRecord = findFLNRecord(flnRecords, s, activeSubject, phase);
      const savedScores = savedRecord?.scores ?? {};
      return subtasks.some((st) => savedScores[st.key] == null);
    });
  }, [
    clsStudents,
    cellEdits,
    flnRecords,
    phase,
    activeSubject,
    subtasks,
    showIncompleteOnly,
  ]);

  const dims: SpreadsheetDimensions = useMemo(
    () => ({
      rowCount: filteredStudents.length,
      colCount: subtasks.length,
    }),
    [filteredStudents.length, subtasks.length],
  );

  useEffect(() => {
    const scopeKey = `${classId ?? ""}:${activeSubject}:${phase}`;
    const scopeChanged = lastScopeRef.current !== scopeKey;
    lastScopeRef.current = scopeKey;

    const next: Record<string, Record<string, CellEdit>> = {};
    if (classId != null && students && flnRecords) {
      for (const s of clsStudents) {
        const rec = findFLNRecord(flnRecords, s, activeSubject, phase);
        if (rec && rec.scores) {
          next[s.id] = {};
          for (const [k, v] of Object.entries(rec.scores)) {
            if (v != null) {
              next[s.id]![k] = {
                value: String(v),
                isDirty: false,
                validation: { isValid: true, severity: "info" },
              };
            }
          }
        }
      }
    }
    setCellEdits((prev) => {
      if (scopeChanged) {
        recentlyClearedRef.current.clear();
        return next;
      }
      const merged: Record<string, Record<string, CellEdit>> = { ...next };
      for (const [sId, clearedKeys] of recentlyClearedRef.current.entries()) {
        for (const k of [...clearedKeys]) {
          if (!next[sId]?.[k]) {
            clearedKeys.delete(k);
          } else {
            const dbRow = merged[sId];
            if (dbRow) {
              merged[sId] = { ...dbRow };
              delete merged[sId]![k];
            }
          }
        }
        if (clearedKeys.size === 0) recentlyClearedRef.current.delete(sId);
      }
      for (const [sId, row] of Object.entries(prev)) {
        for (const [k, cell] of Object.entries(row)) {
          if (cell?.isDirty) {
            if (!merged[sId]) merged[sId] = {};
            merged[sId]![k] = cell;
          }
        }
      }
      return merged;
    });
    setRowSaveStatus((prev) => {
      if (scopeChanged) return {};
      const prevKeys = Object.keys(prev);
      if (prevKeys.length === 0) return prev;
      let changed = false;
      const nextStatus: Record<string, RowSaveStatus> = {};
      for (const [sId, status] of Object.entries(prev)) {
        if (
          status.state === "dirty" ||
          status.state === "saving" ||
          status.state === "saved"
        ) {
          nextStatus[sId] = status;
        } else {
          changed = true;
        }
      }
      return changed ? nextStatus : prev;
    });
    if (scopeChanged) setSaveError(null);
  }, [classId, clsStudents, students, flnRecords, activeSubject, phase]);

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    if (classId != null) next.set("classId", String(classId));
    next.set("subject", activeSubject);
    next.set("phase", phase);
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [classId, activeSubject, phase, searchParams, setSearchParams]);

  const autosave = useCallback(async () => {
    const {
      classId: snapshotClassId,
      subject: snapshotSubject,
      phase: snapshotPhase,
      schoolId: snapshotSchoolId,
      clsStudents: snapshotStudents,
    } = scopeRef.current;
    if (!snapshotClassId || !snapshotSchoolId) return;

    const currentEdits = cellEditsRef.current;
    const patches: FlnStudentPatch[] = [];
    const savedValuesByStudent = new Map<string, Record<string, string>>();

    for (const s of snapshotStudents) {
      const studentEdits = currentEdits[s.id];
      if (!studentEdits) continue;
      const dirtyEntries = Object.entries(studentEdits).filter(
        ([, edit]) =>
          edit.isDirty &&
          edit.validation.isValid &&
          edit.validation.severity === "info",
      );
      if (dirtyEntries.length === 0) continue;

      const scoresPatch: Record<string, number | null> = {};
      const vals: Record<string, string> = {};
      for (const [k, edit] of dirtyEntries) {
        scoresPatch[k] =
          edit.value.trim() === "" ? null : parseCellInput(edit.value);
        vals[k] = edit.value;
      }
      patches.push({ student: s, scoresPatch });
      savedValuesByStudent.set(s.id, vals);
    }

    if (patches.length === 0) return;

    const sameScope = () =>
      isMounted.current &&
      scopeRef.current.classId === snapshotClassId &&
      scopeRef.current.subject === snapshotSubject &&
      scopeRef.current.phase === snapshotPhase;

    if (sameScope()) {
      setSaving(true);
      setSaveError(null);
      setRowSaveStatus((prev) => {
        const next = { ...prev };
        for (const { student } of patches) {
          next[student.id] = { state: "saving" };
        }
        return next;
      });
    }

    try {
      if (!verifiedActor) {
        throw new Error("FLN স্কোর সংরক্ষণের জন্য লগইন প্রয়োজন");
      }
      const savedIds = await saveFlnPhaseBatchAuthorized(verifiedActor, {
        classId: snapshotClassId,
        phase: snapshotPhase,
        subject: snapshotSubject,
        patches,
      });

      if (savedIds.length > 0 && sameScope()) {
        setRowSaveStatus((prev) => {
          const next = { ...prev };
          for (const sId of savedIds) {
            next[sId] = { state: "saved", lastSavedAt: new Date() };
          }
          return next;
        });

        setCellEdits((prev) => {
          const next = { ...prev };
          for (const sId of savedIds) {
            const row = next[sId];
            if (!row) continue;
            const savedVals = savedValuesByStudent.get(sId) ?? {};
            const cleaned: Record<string, CellEdit> = {};
            for (const [k, cell] of Object.entries(row)) {
              if (
                k in savedVals &&
                cell.value === savedVals[k] &&
                cell.validation.isValid &&
                cell.validation.severity === "info"
              ) {
                if (cell.value.trim() === "") {
                  let cleared = recentlyClearedRef.current.get(sId);
                  if (!cleared) {
                    cleared = new Set<string>();
                    recentlyClearedRef.current.set(sId, cleared);
                  }
                  cleared.add(k);
                }
                cleaned[k] = { ...cell, isDirty: false };
              } else {
                cleaned[k] = cell;
              }
            }
            next[sId] = cleaned;
          }
          return next;
        });

        setSaved(true);
        if (savedTimer.current) clearTimeout(savedTimer.current);
        savedTimer.current = setTimeout(() => {
          if (isMounted.current) setSaved(false);
        }, 1500);
      }
    } catch (err) {
      if (sameScope()) {
        const msg = err instanceof Error ? err.message : "সংরক্ষণে ত্রুটি";
        setSaveError(msg);
        setRowSaveStatus((prev) => {
          const next = { ...prev };
          for (const { student } of patches) {
            next[student.id] = { state: "error", errorMessage: msg };
          }
          return next;
        });
      }
    } finally {
      if (isMounted.current) setSaving(false);
    }
  }, [verifiedActor]);

  const debouncedSave = useDebouncedCallback(() => {
    void autosave();
  }, DEBOUNCE_MS);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      if (savedTimer.current) clearTimeout(savedTimer.current);
    };
  }, []);

  const anyDirty = useMemo(
    () =>
      Object.values(cellEdits).some((row) =>
        Object.values(row).some((cell) => cell.isDirty),
      ),
    [cellEdits],
  );

  useEffect(() => {
    const cleanup = setupBeforeUnloadWarning(anyDirty);
    return cleanup;
  }, [anyDirty]);

  async function saveAllScores() {
    if (!classId || !schoolId) return;
    debouncedSave.cancel();
    await autosave();
  }

  function handleCellChange(
    studentId: string,
    skillKey: string,
    rawValue: string,
    maxScore: number,
  ) {
    const validation = validateCellValue(rawValue, {
      min: 0,
      max: maxScore,
      allowEmpty: true,
    });

    const nextCell: CellEdit = {
      value: rawValue,
      isDirty: true,
      validation,
    };
    const nextRow = {
      ...(cellEditsRef.current[studentId] ?? {}),
      [skillKey]: nextCell,
    };
    cellEditsRef.current = {
      ...cellEditsRef.current,
      [studentId]: nextRow,
    };

    setCellEdits((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] ?? {}),
        [skillKey]: nextCell,
      },
    }));
    setRowSaveStatus((prev) => ({
      ...prev,
      [studentId]: { state: "dirty" },
    }));
    setSaveError(null);
    debouncedSave();
  }

  function handleKeyDown(
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    colIndex: number,
  ) {
    const current: CellCoordinate = { rowIndex, colIndex };
    const handled = handleKeyboardNavigation(
      e,
      current,
      dims,
      (coord) => {
        focusedCell.current = coord;
        const student = filteredStudents[coord.rowIndex];
        const skill = subtasks[coord.colIndex];
        if (student && skill) {
          const cellId = createCellId(coord.rowIndex, coord.colIndex, "fln");
          setTimeout(() => {
            inputRefs.current[cellId]?.focus();
          }, 0);
        }
      },
      () => {
        debouncedSave.flush();
      },
    );
    if (handled) {
      e.preventDefault();
    }
  }

  async function copyFromPreviousTerm() {
    if (!classId || !schoolId || !clsStudents.length) return;
    debouncedSave.flush();
    const phaseOrder: FLNPhase[] = ["baseline", "midline", "endline"];
    const currentIndex = phaseOrder.indexOf(phase);
    if (currentIndex === 0) {
      show("বেইজলাইনের আগের কোনো পর্যায় নেই", "info");
      return;
    }
    const prevPhase = phaseOrder[currentIndex - 1];
    if (!prevPhase || !verifiedActor || !classId) return;
    const outcome = await copyFlnPhaseScores(verifiedActor, {
      classId,
      fromPhase: prevPhase,
      toPhase: phase,
      subject: activeSubject,
      students: clsStudents,
      captureUndoSnapshot: true,
    });
    const snapId = outcome.snapshotId;
    if (snapId) setLastSnapshotId(snapId);
    setCellEdits({});
    setRowSaveStatus({});
    if (snapId) {
      showUndo(
        `${PHASE_LABELS[prevPhase]} থেকে নম্বর কপি করা হয়েছে`,
        async () => {
          await restoreSnapshotById(verifiedActor, snapId);
          setCellEdits({});
          setRowSaveStatus({});
          show("পরিবর্তন ফিরে আনা হয়েছে", "success");
        },
      );
    } else {
      show(`${PHASE_LABELS[prevPhase]} থেকে নম্বর কপি করা হয়েছে`, "success");
    }
  }

  async function fillAbsentAsBlank() {
    if (!verifiedActor || !classId || !schoolId || !clsStudents.length) return;
    debouncedSave.flush();
    const outcome = await fillAbsentFlnAsBlank(verifiedActor, {
      classId,
      phase,
      subject: activeSubject,
      students: clsStudents,
      subtaskKeys: subtasks.map((st) => st.key),
      captureUndoSnapshot: true,
    });
    const snapId = outcome.snapshotId;
    if (snapId) setLastSnapshotId(snapId);
    setCellEdits({});
    setRowSaveStatus({});
    if (snapId) {
      showUndo("অনুপস্থিত শিক্ষার্থীদের নম্বর খালি করা হয়েছে", async () => {
        await restoreSnapshotById(verifiedActor, snapId);
        setCellEdits({});
        setRowSaveStatus({});
        show("পরিবর্তন ফিরে আনা হয়েছে", "success");
      });
    } else {
      show("অনুপস্থিত শিক্ষার্থীদের নম্বর খালি করা হয়েছে", "success");
    }
  }

  async function handleUndo() {
    if (!lastSnapshotId || !verifiedActor) return;
    try {
      await restoreSnapshotById(verifiedActor, lastSnapshotId);
      show("পরিবর্তন ফিরে আনা হয়েছে", "success");
      setLastSnapshotId(null);
    } catch (err) {
      reportError(err, "FLNRubricEntry.handleUndo");
      show("বাতিল করতে সমস্যা হয়েছে", "error");
    }
  }

  const allEntered = filteredStudents.every((s) => {
    const studentEdits = cellEdits[s.id];
    if (!studentEdits) return false;
    return subtasks.every((st) => {
      const cell = studentEdits[st.key];
      return cell != null && cell.value.trim() !== "";
    });
  });

  const enteredCount = filteredStudents.reduce((acc, s) => {
    const studentEdits = cellEdits[s.id];
    if (!studentEdits) return acc;
    return (
      acc +
      subtasks.filter((st) => {
        const cell = studentEdits[st.key];
        return cell != null && cell.value.trim() !== "";
      }).length
    );
  }, 0);

  const totalExpected = filteredStudents.length * subtasks.length;

  if (!school) {
    return <p className="text-gray-500 p-4">লোড হচ্ছে…</p>;
  }

  const subjectLabel = SUBJECT_LABELS[activeSubject];
  const phaseLabel = PHASE_LABELS[phase];

  const completionPct =
    totalExpected > 0 ? Math.round((enteredCount / totalExpected) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Royal Emerald-Gold Sovereign Header Card */}
      <div className="no-print rounded-2xl md:rounded-3xl border border-emerald-900/15 dark:border-emerald-700/30 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-bd-green-900 via-amber-500 to-bd-green-900"
        />
        <div className="p-4 sm:p-5 md:p-6 space-y-4">
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3.5">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to="/app/data-entry"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/80 transition-all"
                >
                  <ArrowLeftIcon className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span>এন্ট্রি ককপিটে ফিরে যান</span>
                </Link>
                <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-bold tabular-nums">
                  {toBn(enteredCount)}/{toBn(totalExpected)} ঘর পূর্ণ
                </span>
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-heading font-extrabold text-bd-green-900 dark:text-emerald-200 leading-snug break-words">
                  FLN রুব্রিক নম্বর এন্ট্রি
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed break-words">
                  {school?.name || "বিদ্যালয়"} • {subjectLabel} • {phaseLabel} •
                  শ্রেণি {classId ?? ""}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-stretch gap-2 w-full xl:w-auto xl:shrink-0">
              <button
                type="button"
                disabled={printAction.inFlight}
                onClick={() => void printAction.run()}
                className="flex-1 xl:flex-initial min-w-fit inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-10 text-xs sm:text-sm font-heading font-semibold rounded-xl bg-bd-green-800 text-white hover:bg-bd-green-900 shadow-xs transition-all whitespace-nowrap print:hidden disabled:opacity-50"
              >
                <PrinterIcon className="w-4 h-4 shrink-0" />
                <span>প্রিন্ট করুন</span>
              </button>
              <Link
                to="/app/skill-gap"
                className="flex-1 xl:flex-initial min-w-fit inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-10 text-xs sm:text-sm font-heading font-semibold rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-500/40 text-amber-900 dark:text-amber-200 hover:bg-amber-100/80 dark:hover:bg-amber-900/40 shadow-xs transition-all whitespace-nowrap print:hidden"
              >
                <DataEntryIcon className="w-4 h-4 shrink-0" />
                <span>স্কিল-গ্যাপ হিটম্যাপ দেখুন</span>
              </Link>
            </div>
          </div>

          {/* Compact 2x2 / 4-col Sovereign KPI Strip */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3 pt-3.5 border-t border-slate-100 dark:border-slate-800">
            <div className="rounded-xl p-3 sm:p-3.5 border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
                <span>শ্রেণি</span>
                <DataEntryIcon
                  size={14}
                  className="text-slate-500 dark:text-slate-400"
                />
              </div>
              <div className="text-lg sm:text-xl font-heading font-extrabold text-slate-900 dark:text-slate-100 mt-1 truncate">
                {classId ? CLASS_NAMES_FLN[classId] : "—"}
              </div>
            </div>
            <div className="rounded-xl p-3 sm:p-3.5 border border-emerald-200/80 dark:border-emerald-800/50 bg-emerald-50/60 dark:bg-emerald-950/40">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                <span>বিষয়</span>
                <CheckCircleIcon
                  size={14}
                  className="text-emerald-700 dark:text-emerald-400"
                />
              </div>
              <div className="text-lg sm:text-xl font-heading font-extrabold text-emerald-950 dark:text-emerald-200 mt-1 truncate">
                {subjectLabel}
              </div>
            </div>
            <div className="rounded-xl p-3 sm:p-3.5 border border-amber-200/80 dark:border-amber-800/50 bg-amber-50/60 dark:bg-amber-950/30">
              <div className="flex items-center justify-between text-xs font-semibold text-amber-900 dark:text-amber-300">
                <span>পর্যায়</span>
                <AlertCircleIcon
                  size={14}
                  className="text-amber-700 dark:text-amber-400"
                />
              </div>
              <div className="text-lg sm:text-xl font-heading font-extrabold text-amber-950 dark:text-amber-200 mt-1 truncate">
                {phaseLabel}
              </div>
            </div>
            <div className="rounded-xl p-3 sm:p-3.5 border border-emerald-200/80 dark:border-emerald-800/50 bg-white dark:bg-slate-900/80">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-900 dark:text-emerald-300">
                <span>এন্ট্রি পূর্ণতা</span>
                <span className="font-extrabold tabular-nums">
                  {toBn(completionPct)}%
                </span>
              </div>
              <div className="w-full bg-emerald-100 dark:bg-emerald-950 rounded-full h-2 mt-2.5 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-bd-green-800 to-amber-500 h-2 rounded-full transition-all duration-500"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bulk Actions Toolbar */}
      <div className="glass-card p-3 sm:p-3.5 border border-gray-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2.5 no-print">
        <div className="flex flex-wrap items-stretch gap-2 w-full xl:w-auto">
          <button
            onClick={() => void copyFromPreviousTerm()}
            disabled={phase === "baseline" || !clsStudents.length}
            className="flex-1 lg:flex-initial min-w-fit inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-semibold rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 disabled:opacity-50 disabled:cursor-not-allowed transition-all whitespace-nowrap"
          >
            <CopyIcon size={14} className="shrink-0" />
            <span>গত পর্যায় থেকে কপি</span>
          </button>
          <button
            onClick={() => void fillAbsentAsBlank()}
            disabled={!clsStudents.length}
            className="flex-1 lg:flex-initial min-w-fit inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-semibold rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 disabled:opacity-50 disabled:cursor-not-allowed transition-all whitespace-nowrap"
          >
            <XCircleIcon size={14} className="shrink-0" />
            <span>অনুপস্থিত = খালি</span>
          </button>
          <label className="flex-1 lg:flex-initial min-w-fit inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-semibold rounded-lg bg-gray-50 dark:bg-slate-800 text-gray-800 dark:text-slate-200 border border-gray-200 dark:border-slate-700 hover:bg-gray-100 dark:hover:bg-slate-700 cursor-pointer transition-all whitespace-nowrap">
            <FilterIcon size={14} className="shrink-0" />
            <input
              type="checkbox"
              checked={showIncompleteOnly}
              onChange={(e) => setShowIncompleteOnly(e.target.checked)}
              className="w-4 h-4 accent-bd-green-600"
            />
            <span>অসম্পূর্ণ শিক্ষার্থী</span>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {lastSnapshotId && (
            <button
              onClick={() => void handleUndo()}
              className="flex-1 sm:flex-initial min-w-fit inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[36px] text-xs font-semibold rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-all whitespace-nowrap"
            >
              <UndoIcon size={14} className="shrink-0" />
              <span>বাতিল করুন</span>
            </button>
          )}
          <span
            aria-live="polite"
            className={`min-h-[36px] sm:min-w-[138px] inline-flex items-center justify-center gap-1 text-xs font-medium whitespace-nowrap transition-opacity duration-150 ${
              anyDirty
                ? "text-amber-700 dark:text-amber-400 opacity-100"
                : "text-emerald-700 dark:text-emerald-400 opacity-80"
            }`}
          >
            {anyDirty ? (
              <>
                <ClockIcon size={12} className="shrink-0" /> অসংরক্ষিত পরিবর্তন
              </>
            ) : (
              <>
                <CheckCircleIcon size={12} className="shrink-0" /> সব সংরক্ষিত
              </>
            )}
          </span>
        </div>
      </div>

      {/* Controls */}
      <div className="glass-card p-3.5 sm:p-4 border border-gray-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl flex flex-wrap items-stretch gap-3 no-print overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 flex-[2] basis-[310px] max-w-full lg:flex-initial min-w-0">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
            বিষয়:
          </span>
          <div className="flex flex-wrap items-stretch gap-1.5 flex-1 min-w-0">
            {[
              { id: "bangla", label: "বাংলা রুব্রিক" },
              { id: "math", label: "গণিত রুব্রিক" },
              { id: "english", label: "ইংরেজি রুব্রিক" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  debouncedSave.flush();
                  setActiveSubject(tab.id as SubjectTab);
                }}
                className={`flex-1 min-w-fit px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold transition-all text-center whitespace-nowrap ${
                  activeSubject === tab.id
                    ? "bg-bd-green-800 text-white shadow-sm"
                    : "text-gray-600 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800 border border-gray-200 dark:border-slate-700"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 flex-1 basis-[250px] max-w-full lg:flex-initial min-w-0">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
            পর্যায়:
          </span>
          <div className="flex flex-wrap items-stretch gap-1.5 flex-1 min-w-0">
            {PHASES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  debouncedSave.flush();
                  setPhase(p.id);
                }}
                className={`flex-1 min-w-fit px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold transition-all text-center whitespace-nowrap ${
                  phase === p.id
                    ? "bg-bd-green-800 text-white shadow-sm"
                    : "text-gray-600 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800 border border-gray-200 dark:border-slate-700"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <label className="flex items-center justify-between gap-2 flex-1 basis-[175px] max-w-full lg:flex-initial min-w-0">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
            শ্রেণি:
          </span>
          <select
            value={classId ?? ""}
            onChange={(e) => {
              debouncedSave.flush();
              setClassId(e.target.value ? Number(e.target.value) : null);
            }}
            className="flex-1 min-w-0 px-3 py-1.5 min-h-[36px] rounded-lg text-xs sm:text-sm font-medium border border-bd-green-300 bg-white dark:bg-slate-800 dark:border-slate-700 dark:text-slate-100 focus:border-bd-green-600 focus:outline-none cursor-pointer"
            disabled={!classes || classes.length === 0}
          >
            <option value="">শ্রেণি বেছে নিন</option>
            {classes?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.id})
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Entry Grid */}
      {classId == null ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <DataEntryIcon className="w-16 h-16 text-gray-300 dark:text-slate-600 mb-4" />
          <h2 className="text-lg font-heading font-bold text-gray-900 dark:text-slate-100 mb-2">
            একটি শ্রেণি নির্বাচন করুন
          </h2>
          <p className="text-gray-500 dark:text-slate-400 max-w-md">
            উপরে ড্রপডাউন থেকে শ্রেণি বেছে নেওয়ার পর শিক্ষার্থীদের FLN রুব্রিক নম্বর
            এন্ট্রি করতে পারবেন।
          </p>
        </div>
      ) : filteredStudents.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          {showIncompleteOnly ? (
            <>
              <CheckCircleIcon className="w-12 h-12 text-emerald-500 mb-4" />
              <h2 className="text-lg font-heading font-bold text-gray-900 dark:text-slate-100 mb-2">
                সব শিক্ষার্থীর নম্বর পূর্ণ
              </h2>
              <p className="text-gray-500 dark:text-slate-400 max-w-md">
                এই ফিল্টারের অধীনে কোনো অসম্পূর্ণ শিক্ষার্থী নেই।
              </p>
            </>
          ) : (
            <>
              <AlertCircleIcon className="w-12 h-12 text-amber-500 mb-4" />
              <h2 className="text-lg font-heading font-bold text-gray-900 dark:text-slate-100 mb-2">
                এই শ্রেণিতে কোনো শিক্ষার্থী নেই
              </h2>
              <p className="text-gray-500 dark:text-slate-400 max-w-md">
                প্রথমে{" "}
                <Link
                  to="/app/data-entry"
                  className="text-amber-600 dark:text-amber-400 underline"
                >
                  ডেটা এন্ট্রি ককপিটে
                </Link>{" "}
                গিয়ে শিক্ষার্থী যোগ করুন, তারিখে ফিরে এসে নম্বর এন্ট্রি করুন।
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto pb-2">
          <table
            className="w-full text-center border-collapse text-sm border border-gray-200 dark:border-slate-700 rounded-xl overflow-hidden"
            role="grid"
            aria-label={`${subjectLabel} ${phaseLabel} রুব্রিক নম্বর এন্ট্রি টেবিল`}
          >
            <thead className="bg-bd-green-800 text-white sticky top-0 z-10">
              <tr>
                <th
                  className="py-3 px-3 text-left font-semibold min-w-[125px] align-middle"
                  scope="col"
                >
                  শিক্ষার্থী (রোল)
                </th>
                {subtasks.map((st) => (
                  <th
                    key={st.key}
                    className="py-3 px-2 font-semibold min-w-[100px] sm:min-w-[108px] align-top"
                    scope="col"
                  >
                    <div className="text-micro sm:text-xs leading-snug break-words">
                      {st.label}
                    </div>
                    <div className="text-micro opacity-85 mt-1 tabular-nums whitespace-nowrap">
                      পূর্ণমান: {st.maxScore}
                    </div>
                  </th>
                ))}
                <th
                  className="py-3 px-2.5 font-semibold min-w-[72px] align-middle"
                  scope="col"
                >
                  মোট
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
              {filteredStudents.map((s, rowIndex) => {
                const studentEdits = cellEdits[s.id] ?? {};
                const rowStatus = rowSaveStatus[s.id] ?? { state: "idle" };
                const subtaskRows = subtasks.map((st, colIndex) => {
                  const edit = studentEdits[st.key];
                  const val = edit?.value ?? "";
                  const validation = edit?.validation ?? {
                    isValid: true,
                    severity: "info",
                  };
                  const cellId = createCellId(rowIndex, colIndex, "fln");
                  return (
                    <td key={st.key} className="py-2 px-1">
                      <input
                        ref={(el) => {
                          if (el) inputRefs.current[cellId] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        value={val}
                        onChange={(e) =>
                          handleCellChange(
                            s.id,
                            st.key,
                            e.target.value,
                            st.maxScore,
                          )
                        }
                        onKeyDown={(e) => handleKeyDown(e, rowIndex, colIndex)}
                        onBlur={() => debouncedSave.flush()}
                        onFocus={() => {
                          focusedCell.current = { rowIndex, colIndex };
                        }}
                        className={`w-full px-1.5 py-1 text-xs text-center rounded border focus:border-bd-green-600 focus:ring-1 focus:ring-bd-green-600 outline-none transition-colors ${
                          validation.severity === "error"
                            ? "border-rose-400 bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200"
                            : validation.severity === "warning"
                              ? "border-amber-400 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200"
                              : "border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100"
                        }`}
                        aria-label={`${s.name} — ${st.label}`}
                        aria-invalid={validation.severity === "error"}
                      />
                      {validation.severity !== "info" && (
                        <div
                          className={`text-micro mt-0.5 ${
                            validation.severity === "error"
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-amber-600 dark:text-amber-400"
                          }`}
                          role="alert"
                        >
                          {validation.message}
                        </div>
                      )}
                    </td>
                  );
                });
                const total = subtasks.reduce(
                  (a, st) =>
                    a +
                    (parseCellInput(studentEdits[st.key]?.value ?? "") ?? 0),
                  0,
                );
                return (
                  <tr
                    key={s.id}
                    className={`hover:bg-gray-50 dark:hover:bg-slate-800/50 transition-colors ${
                      rowStatus.state === "error"
                        ? "bg-rose-50 dark:bg-rose-950/40"
                        : ""
                    }`}
                  >
                    <td className="py-2 px-3 text-left font-medium text-gray-900 dark:text-slate-100">
                      <div>{s.name}</div>
                      <div className="flex items-center gap-2 mt-0.5 min-h-[18px] whitespace-nowrap">
                        <span className="text-overline text-gray-500 dark:text-slate-400 tabular-nums shrink-0">
                          রোল {toBn(s.roll)}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-micro font-medium min-w-[82px] transition-opacity duration-150 ${
                            rowStatus.state === "idle"
                              ? "opacity-0 pointer-events-none"
                              : rowStatus.state === "saving"
                                ? "text-blue-600 opacity-100"
                                : rowStatus.state === "saved"
                                  ? "text-emerald-600 opacity-100"
                                  : rowStatus.state === "dirty"
                                    ? "text-amber-600 opacity-100"
                                    : "text-rose-600 opacity-100"
                          }`}
                          aria-live="polite"
                        >
                          {rowStatus.state === "saving" && (
                            <>
                              <span className="inline-flex w-3 h-3 items-center justify-center animate-spin shrink-0">
                                ⟳
                              </span>
                              সংরক্ষণ হচ্ছে…
                            </>
                          )}
                          {rowStatus.state === "saved" && (
                            <>
                              <CheckCircleIcon size={10} className="shrink-0" />
                              সংরক্ষিত
                            </>
                          )}
                          {rowStatus.state === "dirty" && (
                            <>
                              <ClockIcon size={10} className="shrink-0" />{" "}
                              অপেক্ষমান
                            </>
                          )}
                          {rowStatus.state === "error" && (
                            <>
                              <XCircleIcon size={10} className="shrink-0" />{" "}
                              ত্রুটি
                            </>
                          )}
                        </span>
                      </div>
                    </td>
                    {subtaskRows}
                    <td className="py-2 px-2 font-bold text-bd-green-800 dark:text-emerald-300 bg-gray-50 dark:bg-slate-800/60">
                      {total || "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Save Bar */}
      {classId != null && filteredStudents.length > 0 && (
        <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3 bg-bd-green-50 dark:bg-emerald-950/40 border border-bd-green-200 dark:border-emerald-800/50 rounded-xl">
          <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-gray-600 dark:text-slate-300">
            <span>
              {enteredCount} / {totalExpected} নম্বর এন্ট্রি করা হয়েছে
            </span>
            {allEntered && (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-bold">
                <CheckCircleIcon size={14} /> সব সম্পন্ন
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end">
            <span
              role={saveError ? "alert" : "status"}
              className={`sm:min-w-[144px] min-h-[20px] inline-flex items-center sm:justify-end gap-1 text-xs font-bold whitespace-nowrap transition-opacity duration-150 ${
                saving
                  ? "text-blue-700 dark:text-blue-300 opacity-100"
                  : saveError
                    ? "text-rose-700 dark:text-rose-300 opacity-100"
                    : saved
                      ? "text-emerald-700 dark:text-emerald-300 opacity-100"
                      : "opacity-0 pointer-events-none"
              }`}
            >
              {saving ? (
                <>
                  <ClockIcon size={12} className="shrink-0" /> সংরক্ষণ হচ্ছে…
                </>
              ) : saveError ? (
                <>
                  <AlertCircleIcon size={12} className="shrink-0" /> ত্রুটি:{" "}
                  {saveError}
                </>
              ) : (
                <>
                  <CheckCircleIcon size={12} className="shrink-0" /> স্বয়ংক্রিয়
                  সংরক্ষিত
                </>
              )}
            </span>
            <button
              type="button"
              onClick={() => void saveAllScores()}
              disabled={saving || !anyDirty}
              className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2 min-h-[38px] rounded-lg text-xs sm:text-sm font-bold transition-all whitespace-nowrap ${
                saving || !anyDirty
                  ? "opacity-50 cursor-not-allowed bg-gray-200 dark:bg-slate-800 text-gray-500 dark:text-slate-400"
                  : "bg-bd-green-800 text-white hover:bg-bd-green-900 shadow-md shadow-bd-green-900/15"
              }`}
            >
              <SaveIcon size={14} className="shrink-0" />
              <span>{saving ? "সংরক্ষণ হচ্ছে…" : "এখন সংরক্ষণ করুন"}</span>
            </button>
          </div>
        </div>
      )}

      <div className="mt-4 text-xs text-gray-400 dark:text-slate-400 text-center print:hidden">
        এন্টার: নিচের সারি • ট্যাব: ডান দিক • তীর কী (Arrow): যেকোনো দিক •
        বাংলা/ইংরেজি সংখ্যা উভয়ই গ্রহণযোগ্য • প্রতিটি পরিবর্তন {DEBOUNCE_MS / 1000}{" "}
        সেকেন্ডে স্বয়ংক্রিয় সংরক্ষিত
      </div>
    </div>
  );
}

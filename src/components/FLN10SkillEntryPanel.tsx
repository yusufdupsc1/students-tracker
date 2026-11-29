import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link } from "react-router-dom";
import { useDebouncedCallback } from "../hooks/useDebouncedCallback";
import {
  getFLSkills,
  PHASE_LABELS,
  SUBJECT_LABELS,
  type FLNPhase,
  type FLNSubject,
} from "../lib/flnSkills";
import { findFLNRecord } from "../lib/flnAnalytics";
import { type FlnStudentPatch } from "../lib/marksEntry";
import { type Actor } from "../auth/policy";
import { useOptionalVerifiedActor } from "../hooks/useVerifiedActor";
import { saveFlnPhaseBatchAuthorized } from "../services";
import { SCHOOL_ID } from "../lib/schoolScope";
import { toBn } from "../lib/numerals";
import {
  createCellId,
  handleKeyboardNavigation,
  parseCellInput,
  setupBeforeUnloadWarning,
  validateCellValue,
  type CellCoordinate,
  type SpreadsheetDimensions,
} from "../lib/spreadsheet";
import type { ClassConfig, FLNPhaseRecord, Student } from "../types";
import {
  CheckCircleIcon,
  ClockIcon,
  DataEntryIcon,
  FilterIcon,
  SaveIcon,
  SearchIcon,
  XCircleIcon,
} from "./Icons";

const DEBOUNCE_MS = 500;

interface CellEdit {
  value: string;
  isDirty: boolean;
  validation: ReturnType<typeof validateCellValue>;
}

interface RowSaveStatus {
  state: "idle" | "saving" | "saved" | "dirty" | "error";
}

export interface FLN10SkillEntryPanelProps {
  classId: number | null;
  onClassChange: (id: number) => void;
  subject: FLNSubject;
  onSubjectChange: (s: FLNSubject) => void;
  phase: FLNPhase;
  onPhaseChange: (p: FLNPhase) => void;
  selectedSkillKeys: string[];
  onSelectedSkillKeysChange: (keys: string[]) => void;
  classes: ClassConfig[];
  students: Student[];
  flnRecords: FLNPhaseRecord[];
  schoolId?: string;
  actor?: Actor | null;
}

const SUBJECT_TABS: { id: FLNSubject; label: string }[] = [
  { id: "bangla", label: "বাংলা (১০ দক্ষতা)" },
  { id: "math", label: "গণিত (১০ দক্ষতা)" },
  { id: "english", label: "ইংরেজি (১০ দক্ষতা)" },
];

const PHASES: { id: FLNPhase; label: string }[] = [
  { id: "baseline", label: "বেইজলাইন" },
  { id: "midline", label: "মিডলাইন" },
  { id: "endline", label: "এন্ডলাইন" },
];

const FLNStudentRow = memo(function FLNStudentRow({
  student,
  rowIndex,
  activeSkills,
  studentEdits,
  rowStatus,
  onCellChange,
  onKeyDown,
  onBlurFlush,
  registerInputRef,
}: {
  student: Student;
  rowIndex: number;
  activeSkills: ReturnType<typeof getFLSkills>;
  studentEdits: Record<string, CellEdit> | undefined;
  rowStatus: RowSaveStatus | undefined;
  onCellChange: (
    studentId: string,
    skillKey: string,
    rawValue: string,
    maxScore: number,
  ) => void;
  onKeyDown: (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    colIndex: number,
  ) => void;
  onBlurFlush: () => void;
  registerInputRef: (cellId: string, el: HTMLInputElement | null) => void;
}) {
  const edits = studentEdits ?? {};
  const status = rowStatus ?? { state: "idle" };
  let rowSum = 0;
  let hasAnyVal = false;
  for (const sk of activeSkills) {
    const v = parseCellInput(edits[sk.key]?.value ?? "");
    if (v != null && v >= 0 && v <= sk.maxScore) {
      rowSum += v;
      hasAnyVal = true;
    }
  }
  return (
    <tr className="hover:bg-emerald-50/30 dark:hover:bg-slate-800/40 transition-colors">
      <td className="py-2 px-3 text-left">
        <div className="font-semibold text-slate-900 dark:text-slate-100 text-xs sm:text-sm">
          {student.name}
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-overline text-slate-500 dark:text-slate-400 tabular-nums">
            রোল {toBn(student.roll)}
          </span>
          {status.state === "saving" && (
            <span className="text-micro text-blue-600 dark:text-blue-400 font-medium">
              সংরক্ষণ হচ্ছে…
            </span>
          )}
          {status.state === "saved" && (
            <span className="inline-flex items-center gap-0.5 text-micro text-emerald-700 dark:text-emerald-400 font-semibold">
              <CheckCircleIcon size={10} /> সংরক্ষিত
            </span>
          )}
          {status.state === "dirty" && (
            <span className="inline-flex items-center gap-0.5 text-micro text-amber-700 dark:text-amber-400 font-medium">
              <ClockIcon size={10} /> অপেক্ষমান
            </span>
          )}
          {status.state === "error" && (
            <span className="inline-flex items-center gap-0.5 text-micro text-rose-600 dark:text-rose-400 font-medium">
              <XCircleIcon size={10} /> ত্রুটি
            </span>
          )}
        </div>
      </td>

      {activeSkills.map((st, colIndex) => {
        const cell = edits[st.key];
        const val = cell?.value ?? "";
        const validation = cell?.validation ?? {
          isValid: true,
          severity: "info",
        };
        const cellId = createCellId(rowIndex, colIndex, "cockpit-fln");
        return (
          <td key={st.key} className="py-1.5 px-1">
            <input
              ref={(el) => registerInputRef(cellId, el)}
              type="text"
              inputMode="numeric"
              value={val}
              onChange={(e) =>
                onCellChange(student.id, st.key, e.target.value, st.maxScore)
              }
              onKeyDown={(e) => onKeyDown(e, rowIndex, colIndex)}
              onBlur={onBlurFlush}
              aria-label={`${student.name} — ${st.label}`}
              aria-invalid={!validation.isValid}
              maxLength={4}
              placeholder="—"
              className={`w-full px-1.5 py-1.5 text-xs text-center rounded-lg border outline-none transition-colors tabular-nums ${
                !validation.isValid
                  ? "border-rose-500 bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200"
                  : cell?.isDirty
                    ? "border-amber-400 bg-amber-50/70 dark:bg-amber-950/40 text-slate-900 dark:text-slate-100"
                    : val !== ""
                      ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50/40 dark:bg-emerald-950/30 text-slate-900 dark:text-slate-100 font-semibold"
                      : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              }`}
            />
            {!validation.isValid && validation.message && (
              <div
                role="alert"
                className="text-micro text-rose-600 dark:text-rose-400 mt-0.5 leading-tight"
              >
                {validation.message}
              </div>
            )}
          </td>
        );
      })}

      <td className="py-2 px-2 font-bold text-bd-green-900 dark:text-emerald-300 tabular-nums bg-slate-50/70 dark:bg-slate-800/40">
        {hasAnyVal ? toBn(rowSum) : "—"}
      </td>
      <td className="py-2 px-2">
        <Link
          to={`/app/report-card?classId=${student.classId}&studentId=${encodeURIComponent(student.id)}`}
          className="inline-flex items-center px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-micro font-semibold transition-colors whitespace-nowrap"
        >
          রিপোর্ট →
        </Link>
      </td>
    </tr>
  );
});

export function FLN10SkillEntryPanel({
  classId,
  onClassChange,
  subject,
  onSubjectChange,
  phase,
  onPhaseChange,
  selectedSkillKeys,
  onSelectedSkillKeysChange,
  classes,
  students,
  flnRecords,
  schoolId,
  actor,
}: FLN10SkillEntryPanelProps) {
  const verifiedActor = useOptionalVerifiedActor(actor);
  const effectiveSchoolId =
    verifiedActor?.scope.schoolId || schoolId || SCHOOL_ID;
  const [studentQuery, setStudentQuery] = useState("");
  const [showIncompleteOnly, setShowIncompleteOnly] = useState(false);
  const [cellEdits, setCellEdits] = useState<
    Record<string, Record<string, CellEdit>>
  >({});
  const [rowSaveStatus, setRowSaveStatus] = useState<
    Record<string, RowSaveStatus>
  >({});
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const isMounted = useRef(true);
  const inputRefs = useRef<Record<string, HTMLInputElement>>({});
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const cellEditsRef = useRef(cellEdits);
  useLayoutEffect(() => {
    cellEditsRef.current = cellEdits;
  }, [cellEdits]);
  const lastScopeRef = useRef<string | null>(null);

  const allSkills = useMemo(() => getFLSkills(subject), [subject]);

  const activeSkills = useMemo(() => {
    if (!selectedSkillKeys || selectedSkillKeys.length === 0) return allSkills;
    const filtered = allSkills.filter((s) => selectedSkillKeys.includes(s.key));
    return filtered.length > 0 ? filtered : allSkills;
  }, [allSkills, selectedSkillKeys]);

  const classStudents = useMemo(() => {
    if (classId == null) return [];
    return students
      .filter((s) => s.classId === classId)
      .sort((a, b) => (a.roll || 0) - (b.roll || 0));
  }, [students, classId]);

  const scopeRef = useRef({
    classId,
    subject,
    phase,
    classStudents,
    schoolId: effectiveSchoolId,
  });

  // Flush pending dirty edits before switching scope (even on external prop changes),
  // then advance scopeRef and clear local drafts for the newly active scope.
  useLayoutEffect(() => {
    const scopeKey = classId == null ? null : `${classId}:${subject}:${phase}`;
    scopeRef.current.classId = classId;
    scopeRef.current.subject = subject;
    scopeRef.current.phase = phase;

    if (lastScopeRef.current !== null && lastScopeRef.current !== scopeKey) {
      cellEditsRef.current = {};
      setCellEdits({});
      setRowSaveStatus({});
      setSaveError(null);
    }
    lastScopeRef.current = scopeKey;

    return () => {
      debouncedSaveRef.current.flush();
    };
  }, [classId, subject, phase]);

  // Keep student list and schoolId synced in scopeRef without flushing on unrelated updates.
  useLayoutEffect(() => {
    scopeRef.current.classStudents = classStudents;
    scopeRef.current.schoolId = effectiveSchoolId;
  }, [classStudents, effectiveSchoolId]);

  // Hydrate cellEdits from live flnRecords, keeping only active dirty cells
  useEffect(() => {
    if (classId == null) return;
    const nextFromDb: Record<string, Record<string, CellEdit>> = {};
    for (const s of classStudents) {
      const rec = findFLNRecord(flnRecords, s, subject, phase);
      if (rec?.scores) {
        nextFromDb[s.id] = {};
        for (const [k, v] of Object.entries(rec.scores)) {
          if (v != null) {
            nextFromDb[s.id]![k] = {
              value: String(v),
              isDirty: false,
              validation: { isValid: true, severity: "info" },
            };
          }
        }
      }
    }
    setCellEdits((prev) => {
      const merged: Record<string, Record<string, CellEdit>> = {
        ...nextFromDb,
      };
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
  }, [classId, classStudents, flnRecords, subject, phase]);

  const filteredStudents = useMemo(() => {
    let list = classStudents;
    if (studentQuery.trim()) {
      const q = studentQuery.trim().normalize("NFC").toLowerCase();
      const qDigits = parseCellInput(q);
      list = list.filter(
        (s) =>
          s.name.normalize("NFC").toLowerCase().includes(q) ||
          String(s.roll).includes(q) ||
          toBn(s.roll).includes(q) ||
          (qDigits !== null && s.roll === qDigits),
      );
    }
    if (showIncompleteOnly) {
      list = list.filter((s) => {
        const edits = cellEdits[s.id] ?? {};
        return activeSkills.some((sk) => {
          const val = edits[sk.key]?.value;
          return val === undefined || val === "";
        });
      });
    }
    return list;
  }, [
    classStudents,
    studentQuery,
    showIncompleteOnly,
    cellEdits,
    activeSkills,
  ]);

  const dims: SpreadsheetDimensions = useMemo(
    () => ({
      rowCount: filteredStudents.length,
      colCount: activeSkills.length,
    }),
    [filteredStudents.length, activeSkills.length],
  );

  const persistDirtyCells = useCallback(async () => {
    const {
      classId: snapshotClassId,
      subject: snapshotSubject,
      phase: snapshotPhase,
      classStudents: snapshotStudents,
    } = scopeRef.current;
    if (snapshotClassId == null) return;

    const currentEdits = cellEditsRef.current;
    const patches: FlnStudentPatch[] = [];
    const savedValuesByStudent = new Map<string, Record<string, string>>();

    for (const s of snapshotStudents) {
      const row = currentEdits[s.id];
      if (!row) continue;
      const dirtyEntries = Object.entries(row).filter(
        ([, cell]) => cell.isDirty && cell.validation.isValid,
      );
      if (dirtyEntries.length === 0) continue;

      const scoresPatch: Record<string, number | null> = {};
      const valSnapshot: Record<string, string> = {};
      for (const [skillKey, cell] of dirtyEntries) {
        scoresPatch[skillKey] =
          cell.value.trim() === "" ? null : parseCellInput(cell.value);
        valSnapshot[skillKey] = cell.value;
      }
      patches.push({ student: s, scoresPatch });
      savedValuesByStudent.set(s.id, valSnapshot);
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
      const savedStudentIds = await saveFlnPhaseBatchAuthorized(verifiedActor, {
        classId: snapshotClassId,
        phase: snapshotPhase,
        subject: snapshotSubject,
        patches,
      });

      if (savedStudentIds.length > 0 && sameScope()) {
        setRowSaveStatus((prev) => {
          const next = { ...prev };
          for (const sId of savedStudentIds) {
            next[sId] = { state: "saved" };
          }
          return next;
        });

        setCellEdits((prev) => {
          const next = { ...prev };
          for (const sId of savedStudentIds) {
            const row = next[sId];
            if (!row) continue;
            const savedVals = savedValuesByStudent.get(sId) ?? {};
            const cleaned: Record<string, CellEdit> = {};
            for (const [k, cell] of Object.entries(row)) {
              if (
                k in savedVals &&
                cell.value === savedVals[k] &&
                cell.validation.isValid
              ) {
                if (cell.value.trim() !== "") {
                  cleaned[k] = { ...cell, isDirty: false };
                }
              } else {
                cleaned[k] = cell;
              }
            }
            next[sId] = cleaned;
          }
          return next;
        });

        setJustSaved(true);
        if (savedTimerRef.current !== undefined) {
          clearTimeout(savedTimerRef.current);
        }
        savedTimerRef.current = setTimeout(() => {
          if (isMounted.current) setJustSaved(false);
        }, 1800);
      }
    } catch (err) {
      if (sameScope()) {
        setSaveError(err instanceof Error ? err.message : "সংরক্ষণে ত্রুটি");
        setRowSaveStatus((prev) => {
          const next = { ...prev };
          for (const { student } of patches) {
            next[student.id] = { state: "error" };
          }
          return next;
        });
      }
    } finally {
      if (isMounted.current) setSaving(false);
    }
  }, [verifiedActor]);

  const debouncedSave = useDebouncedCallback(() => {
    void persistDirtyCells();
  }, DEBOUNCE_MS);

  const anyDirty = useMemo(
    () =>
      Object.values(cellEdits).some((row) =>
        Object.values(row).some((c) => c.isDirty),
      ),
    [cellEdits],
  );

  useEffect(() => {
    const cleanup = setupBeforeUnloadWarning(anyDirty);
    return cleanup;
  }, [anyDirty]);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      if (savedTimerRef.current !== undefined) {
        clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  const dimsRef = useRef(dims);
  dimsRef.current = dims;
  const debouncedSaveRef = useRef(debouncedSave);
  debouncedSaveRef.current = debouncedSave;

  const registerInputRef = useCallback(
    (cellId: string, el: HTMLInputElement | null) => {
      if (el) inputRefs.current[cellId] = el;
      else delete inputRefs.current[cellId];
    },
    [],
  );

  const handleCellChange = useCallback(
    (
      studentId: string,
      skillKey: string,
      rawValue: string,
      maxScore: number,
    ) => {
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
      debouncedSaveRef.current();
    },
    [],
  );

  const handleKeyDown = useCallback(
    (
      e: React.KeyboardEvent<HTMLInputElement>,
      rowIndex: number,
      colIndex: number,
    ) => {
      const current: CellCoordinate = { rowIndex, colIndex };
      const handled = handleKeyboardNavigation(
        e,
        current,
        dimsRef.current,
        (coord) => {
          const cellId = createCellId(
            coord.rowIndex,
            coord.colIndex,
            "cockpit-fln",
          );
          setTimeout(() => {
            inputRefs.current[cellId]?.focus();
          }, 0);
        },
        () => {
          debouncedSaveRef.current.flush();
        },
      );
      if (handled) {
        e.preventDefault();
      }
    },
    [],
  );

  const handleBlurFlush = useCallback(() => {
    debouncedSaveRef.current.flush();
  }, []);

  function toggleSkillSelection(skillKey: string) {
    const current =
      selectedSkillKeys.length > 0
        ? selectedSkillKeys
        : allSkills.map((s) => s.key);
    if (current.includes(skillKey)) {
      if (current.length <= 1) return; // keep at least 1 skill visible
      onSelectedSkillKeysChange(current.filter((k) => k !== skillKey));
    } else {
      onSelectedSkillKeysChange([...current, skillKey]);
    }
  }

  function selectAllTenSkills() {
    onSelectedSkillKeysChange(allSkills.map((s) => s.key));
  }

  const enteredCellsCount = useMemo(() => {
    let count = 0;
    for (const s of filteredStudents) {
      const row = cellEdits[s.id] ?? {};
      for (const sk of activeSkills) {
        const val = row[sk.key]?.value;
        if (val != null && val.trim() !== "") count++;
      }
    }
    return count;
  }, [filteredStudents, cellEdits, activeSkills]);

  const totalExpectedCells = filteredStudents.length * activeSkills.length;
  const completionPct =
    totalExpectedCells > 0
      ? Math.round((enteredCellsCount / totalExpectedCells) * 100)
      : 0;

  return (
    <section
      aria-label="FLN ১০-দক্ষতা ডেটা এন্ট্রি প্যানেল"
      className="rounded-2xl md:rounded-3xl border border-emerald-200/80 dark:border-emerald-800/60 bg-white dark:bg-slate-900 shadow-sm overflow-hidden"
    >
      {/* Top Header */}
      <div className="p-4 sm:p-5 xl:p-6 border-b border-slate-100 dark:border-slate-800 bg-gradient-to-r from-emerald-50/70 via-white to-teal-50/40 dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-900">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-900 dark:text-emerald-200 text-xs font-bold mb-2 max-w-full">
              <DataEntryIcon size={14} className="shrink-0" />
              <span className="truncate">FLN ১০টি দক্ষতা সরাসরি ডেটা এন্ট্রি</span>
            </div>
            <h2 className="text-lg md:text-xl font-heading font-bold text-slate-900 dark:text-slate-100 leading-snug break-words">
              নির্বাচিত ১০টি FLN দক্ষতার নম্বর এন্ট্রি ({SUBJECT_LABELS[subject]} •{" "}
              {PHASE_LABELS[phase]})
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed break-words">
              এখানে এন্ট্রি করা নম্বর স্বয়ংক্রিয়ভাবে নিচের{" "}
              <b className="text-emerald-800 dark:text-emerald-300">
                স্কিল-গ্যাপ হিটম্যাপ
              </b>{" "}
              ও শিক্ষার্থীর{" "}
              <b className="text-emerald-800 dark:text-emerald-300">
                রিপোর্ট কার্ডে
              </b>{" "}
              তাৎক্ষণিক প্রতিফলিত হয়।
            </p>
          </div>

          <div className="flex flex-wrap items-stretch gap-2 w-full lg:w-auto lg:shrink-0">
            <div className="flex-1 lg:flex-initial min-w-fit inline-flex items-center justify-center px-3 py-2 min-h-[38px] rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/60 text-xs font-bold text-blue-900 dark:text-blue-200 tabular-nums whitespace-nowrap">
              পূর্ণতা: {toBn(enteredCellsCount)}/{toBn(totalExpectedCells)} (
              {toBn(completionPct)}%)
            </div>
            <button
              type="button"
              onClick={() => debouncedSave.flush()}
              disabled={saving || !anyDirty}
              className={`flex-1 lg:flex-initial min-w-fit inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg text-xs sm:text-sm font-bold transition-all whitespace-nowrap ${
                saving || !anyDirty
                  ? "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed"
                  : "bg-bd-green-800 hover:bg-bd-green-900 text-white shadow-sm"
              }`}
            >
              <SaveIcon size={14} className="shrink-0" />
              <span>{saving ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</span>
            </button>
            <Link
              to={`/app/fln-entry?classId=${classId ?? ""}&subject=${subject}&phase=${phase}`}
              className="flex-1 lg:flex-initial min-w-fit inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
            >
              <span>পূর্ণ-স্ক্রিন এন্ট্রি ↗</span>
            </Link>
          </div>
        </div>

        {/* Controls Bar: Class + Subject + Phase */}
        <div className="mt-4 flex flex-wrap items-stretch gap-2.5">
          {/* Class Selector */}
          <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-1.5 min-h-[38px] flex-1 basis-[140px] min-w-0 lg:flex-initial max-w-full">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
              শ্রেণি:
            </span>
            <select
              aria-label="FLN এন্ট্রির শ্রেণি নির্বাচন"
              value={classId ?? ""}
              onChange={(e) => {
                if (e.target.value) {
                  debouncedSave.flush();
                  onClassChange(Number(e.target.value));
                }
              }}
              className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          {/* Subject Switcher */}
          <div
            className="flex flex-wrap items-stretch rounded-lg bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 flex-[2] basis-[360px] min-w-0 max-w-full lg:flex-initial gap-1"
            role="group"
            aria-label="FLN বিষয় নির্বাচন"
          >
            {SUBJECT_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  debouncedSave.flush();
                  onSubjectChange(t.id);
                }}
                className={`flex-1 min-w-fit px-2.5 sm:px-3 py-1.5 min-h-[30px] rounded-md text-xs font-semibold transition-all text-center whitespace-nowrap ${
                  subject === t.id
                    ? "bg-bd-green-800 text-white shadow-xs"
                    : "text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Phase Switcher */}
          <div
            className="flex flex-wrap items-stretch rounded-lg bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 flex-1 basis-[230px] min-w-0 max-w-full lg:flex-initial gap-1"
            role="group"
            aria-label="FLN পর্যায় নির্বাচন"
          >
            {PHASES.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  debouncedSave.flush();
                  onPhaseChange(p.id);
                }}
                className={`flex-1 min-w-fit px-2.5 sm:px-3 py-1.5 min-h-[30px] rounded-md text-xs font-semibold transition-all text-center whitespace-nowrap ${
                  phase === p.id
                    ? "bg-white dark:bg-slate-900 text-bd-green-900 dark:text-emerald-300 shadow-xs"
                    : "text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {saving && (
            <span
              role="status"
              className="inline-flex items-center justify-center gap-1 text-xs font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0"
            >
              <ClockIcon size={13} />
              <span>সংরক্ষণ হচ্ছে…</span>
            </span>
          )}
          {!saving && saveError && (
            <span
              role="alert"
              className="inline-flex items-center justify-center gap-1 text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0"
            >
              <XCircleIcon size={13} />
              <span>ত্রুটি: {saveError}</span>
            </span>
          )}
          {!saving && !saveError && justSaved && (
            <span
              role="status"
              className="inline-flex items-center justify-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0"
            >
              <CheckCircleIcon size={13} />
              <span>সংরক্ষিত ও সিঙ্ক হয়েছে</span>
            </span>
          )}
        </div>

        {/* Selected 10 Skills Filter Chips */}
        <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
              নির্বাচিত ১০টি দক্ষতা ({toBn(activeSkills.length)}/১০ সক্রিয়):
            </span>
            {activeSkills.length < allSkills.length && (
              <button
                type="button"
                onClick={selectAllTenSkills}
                className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:underline"
              >
                সব ১০টি দক্ষতা দেখান
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2">
            {allSkills.map((sk, idx) => {
              const isSelected = activeSkills.some((a) => a.key === sk.key);
              return (
                <button
                  key={sk.key}
                  type="button"
                  onClick={() => toggleSkillSelection(sk.key)}
                  aria-pressed={isSelected}
                  className={`w-full text-left px-2.5 py-2 rounded-lg text-xs border transition-all flex items-start justify-between gap-1.5 min-w-0 ${
                    isSelected
                      ? "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 font-semibold"
                      : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 font-medium"
                  }`}
                >
                  <span className="leading-snug break-words min-w-0">
                    {toBn(idx + 1)}. {sk.label}
                  </span>
                  <span
                    className={`shrink-0 text-micro font-bold px-1.5 py-0.5 rounded tabular-nums ${
                      isSelected
                        ? "bg-emerald-100/80 dark:bg-emerald-900/70 text-emerald-900 dark:text-emerald-200"
                        : "bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    /{toBn(sk.maxScore)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Search & Incomplete Filter Toolbar */}
      <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-stretch justify-between gap-2.5 bg-slate-50/50 dark:bg-slate-900/50">
        <div className="relative flex-1 min-w-[200px]">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">
            <SearchIcon size={14} />
          </span>
          <input
            type="text"
            value={studentQuery}
            onChange={(e) => setStudentQuery(e.target.value)}
            placeholder="শিক্ষার্থীর নাম বা রোল খুঁজুন…"
            aria-label="FLN এন্ট্রি শিক্ষার্থী খুঁজুন"
            className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 pl-9 pr-3 py-1.5 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-600 focus:outline-none"
          />
        </div>
        <label className="flex-1 lg:flex-initial min-w-fit inline-flex items-center justify-center gap-2 px-3 py-1.5 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap">
          <FilterIcon size={13} className="shrink-0" />
          <input
            type="checkbox"
            checked={showIncompleteOnly}
            onChange={(e) => setShowIncompleteOnly(e.target.checked)}
            className="w-3.5 h-3.5 accent-bd-green-700"
          />
          <span>অসম্পূর্ণ শিক্ষার্থী</span>
        </label>
      </div>

      {/* Entry Matrix */}
      {classId == null || filteredStudents.length === 0 ? (
        <div className="p-10 text-center text-sm text-slate-600 dark:text-slate-400">
          {classStudents.length === 0
            ? "এই শ্রেণিতে কোনো শিক্ষার্থী নেই — শ্রেণি তালিকা থেকে শিক্ষার্থী যোগ করুন।"
            : "ফিল্টার অনুযায়ী কোনো শিক্ষার্থী পাওয়া যায়নি।"}
        </div>
      ) : (
        <div
          className="overflow-x-auto max-h-[520px] overflow-y-auto pb-2"
          tabIndex={0}
          role="region"
          aria-label="FLN ১০টি দক্ষতা নম্বর এন্ট্রি টেবিল"
        >
          <table
            className="w-full text-center border-collapse text-xs sm:text-sm"
            role="grid"
          >
            <thead className="bg-bd-green-900 text-white sticky top-0 z-10">
              <tr>
                <th
                  scope="col"
                  className="py-2.5 px-3 text-left font-semibold min-w-[140px] sm:min-w-[155px] align-middle"
                >
                  শিক্ষার্থী (রোল)
                </th>
                {activeSkills.map((st, idx) => (
                  <th
                    key={st.key}
                    scope="col"
                    className="py-2.5 px-2 font-semibold min-w-[96px] sm:min-w-[108px] align-top"
                  >
                    <div className="text-micro sm:text-xs leading-snug break-words">
                      {toBn(idx + 1)}. {st.label}
                    </div>
                    <div className="text-micro text-emerald-100/85 mt-1 font-normal tabular-nums whitespace-nowrap">
                      পূর্ণমান: {toBn(st.maxScore)}
                    </div>
                  </th>
                ))}
                <th
                  scope="col"
                  className="py-2.5 px-2.5 font-semibold min-w-[74px] align-middle whitespace-nowrap"
                >
                  মোট
                </th>
                <th
                  scope="col"
                  className="py-2.5 px-2.5 font-semibold min-w-[86px] align-middle whitespace-nowrap"
                >
                  কার্ড
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredStudents.map((s, rowIndex) => (
                <FLNStudentRow
                  key={s.id}
                  student={s}
                  rowIndex={rowIndex}
                  activeSkills={activeSkills}
                  studentEdits={cellEdits[s.id]}
                  rowStatus={rowSaveStatus[s.id]}
                  onCellChange={handleCellChange}
                  onKeyDown={handleKeyDown}
                  onBlurFlush={handleBlurFlush}
                  registerInputRef={registerInputRef}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="px-5 py-2.5 bg-slate-50/80 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
        <span>
          বাংলা (০-৯) ও ইংরেজি (0-9) সংখ্যা গ্রহণযোগ্য • এন্টার/তীর কী দিয়ে দ্রুত
          নেভিগেট করুন
        </span>
        <span>স্বয়ংক্রিয় সংরক্ষণ সক্রিয় ({DEBOUNCE_MS}ms)</span>
      </div>
    </section>
  );
}

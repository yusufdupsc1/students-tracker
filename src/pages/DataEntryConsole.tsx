import {
  useCallback,
  useMemo,
  useRef,
  useState,
  useEffect,
  useLayoutEffect,
} from "react";
import { Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { useDebouncedCallback } from "../hooks/useDebouncedCallback";
import {
  computeSplitTotal,
  getClassAssessmentPolicy,
  getStudentTermSplit,
  getSubjectMarkSplit,
} from "../lib/assessmentSplit";
import {
  calculateResult,
  getActiveSubjects,
  getStudentTermMarks,
} from "../lib/calculations";
import { parseLocalizedNumber, toBn } from "../lib/numerals";
import {
  handleKeyboardNavigation,
  CellCoordinate,
  SpreadsheetDimensions,
  createCellId,
  setupBeforeUnloadWarning,
} from "../lib/spreadsheet";
import { resolveVerifiedActor } from "../hooks/useVerifiedActor";
import {
  copyTermMarks,
  fillAbsentMarksAsBlank,
  restoreSnapshotById,
  saveClassesAuthorized,
  saveClassMarksBatch,
  saveMarks,
} from "../services";
import {
  validateMarkInput,
  type MarkValidation,
  type RawAssessmentSplit,
} from "../lib/marksEntry";
import {
  DataEntryIcon,
  FilterIcon,
  ClockIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  RosterIcon,
  CopyIcon,
  UndoIcon,
} from "../components/atoms";
import type {
  ClassConfig,
  GradingScaleRow,
  SubjectSlot,
  TermKey,
} from "../types";

const DEBOUNCE_MS = 800;

const TERMS: { k: TermKey; label: string }[] = [
  { k: "term1", label: "১ম প্রান্তিক" },
  { k: "term2", label: "২য় প্রান্তিক" },
  { k: "term3", label: "৩য় প্রান্তিক" },
];

const RESULT_STYLE: Record<"Pass" | "Fail" | "Incomplete", string> = {
  Pass: "bg-bd-green-100 dark:bg-emerald-950/60 text-bd-green-800 dark:text-emerald-200 border-bd-green-300 dark:border-emerald-800",
  Fail: "bg-bd-red-100 dark:bg-rose-950/60 text-bd-red-800 dark:text-rose-200 border-bd-red-300 dark:border-rose-800",
  Incomplete:
    "bg-amber-100 dark:bg-amber-950/60 text-amber-950 dark:text-amber-200 border-amber-300 dark:border-amber-800",
};
const RESULT_LABEL: Record<"Pass" | "Fail" | "Incomplete", string> = {
  Pass: "উত্তীর্ণ",
  Fail: "অনুত্তীর্ণ",
  Incomplete: "অসম্পূর্ণ",
};

interface CellEdit {
  value: string;
  isDirty: boolean;
  validation: MarkValidation;
}

interface RowSaveStatus {
  state: "idle" | "saving" | "saved" | "dirty" | "error";
  lastSavedAt?: Date;
  errorMessage?: string;
}

export default function DataEntryConsole({
  embedded = false,
}: { embedded?: boolean } = {}) {
  const { profile, actor } = useAuth();
  const verifiedActor = resolveVerifiedActor(actor, profile);
  const { show, showUndo } = useToast();
  const schoolId =
    verifiedActor?.scope.schoolId || profile?.school?.id || profile?.school_id;
  const [classId, setClassId] = useState<number | null>(null);
  const [term, setTerm] = useState<TermKey>("term1");
  const [entryMode, setEntryMode] = useState<"split" | "total">("split");
  const [showIncompleteOnly, setShowIncompleteOnly] = useState(false);
  const [lastSnapshotId, setLastSnapshotId] = useState<number | null>(null);
  const [cellEdits, setCellEdits] = useState<
    Record<string, Record<string, CellEdit>>
  >({});
  const [rowSaveStatus, setRowSaveStatus] = useState<
    Record<string, RowSaveStatus>
  >({});
  const [globalSaveState, setGlobalSaveState] = useState<
    "idle" | "saving" | "saved" | "error"
  >("idle");
  const [globalSaveError, setGlobalSaveError] = useState<string | null>(null);
  const cellEditsRef = useRef(cellEdits);
  useLayoutEffect(() => {
    cellEditsRef.current = cellEdits;
  }, [cellEdits]);
  const lastScopeRef = useRef<string | null>(null);
  const globalSavedTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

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
  const scale = useLiveQuery(
    () =>
      schoolId
        ? db.gradingScale.where("schoolId").equals(schoolId).toArray()
        : db.gradingScale.toArray(),
    [schoolId],
  );

  useEffect(() => {
    const firstClass = classes?.[0];
    if (firstClass && classId == null) {
      setClassId(firstClass.id);
    }
  }, [classes, classId]);

  useEffect(() => {
    if (classId == null) {
      lastScopeRef.current = null;
      return;
    }
    const scopeKey = `${classId}:${term}`;
    if (lastScopeRef.current !== null && lastScopeRef.current !== scopeKey) {
      cellEditsRef.current = {};
      setCellEdits({});
      setRowSaveStatus({});
      setGlobalSaveState("idle");
      setGlobalSaveError(null);
    }
    lastScopeRef.current = scopeKey;
  }, [classId, term]);

  const classConfig = useMemo<ClassConfig | undefined>(
    () => classes?.find((c) => c.id === classId),
    [classes, classId],
  );
  const scaleRows: GradingScaleRow[] = scale ?? [];

  const clsStudents = useMemo(() => {
    if (!students || classId == null) return [];
    return [...students]
      .filter((s) => s.classId === classId)
      .sort((a, b) => (a.roll || 0) - (b.roll || 0));
  }, [students, classId]);

  const scopeRef = useRef({
    classId,
    term,
    classConfig,
    clsStudents,
  });
  scopeRef.current = {
    classId,
    term,
    classConfig,
    clsStudents,
  };

  const active: SubjectSlot[] = useMemo(
    () => (classConfig ? getActiveSubjects(classConfig) : []),
    [classConfig],
  );

  // Reconcile optimistic saved edits once Dexie useLiveQuery reflects the committed value
  useEffect(() => {
    setCellEdits((prev) => {
      const studentIds = Object.keys(prev);
      if (studentIds.length === 0) return prev;
      let changed = false;
      const next: Record<string, Record<string, CellEdit>> = {};
      for (const sid of studentIds) {
        const row = prev[sid];
        if (!row) continue;
        const st = clsStudents.find((item) => item.id === sid);
        const savedMarks = st ? getStudentTermMarks(st, term) : {};
        const savedSplits = st ? getStudentTermSplit(st, term) : {};
        const remaining: Record<string, CellEdit> = {};
        for (const [k, edit] of Object.entries(row)) {
          if (edit.isDirty || edit.validation.isError) {
            remaining[k] = edit;
            continue;
          }
          let persisted = "";
          if (k.endsWith("::formative") || k.endsWith("::summative")) {
            const base = k.slice(0, k.lastIndexOf("::"));
            const part = k.endsWith("::formative") ? "formative" : "summative";
            const val = savedSplits[base]?.[part];
            persisted = val != null ? String(val) : "";
          } else {
            const val = savedMarks[k];
            persisted = val != null ? String(val) : "";
          }
          const editNorm = parseLocalizedNumber(edit.value);
          const persistedNorm = parseLocalizedNumber(persisted);
          const matches =
            edit.value.trim() === persisted.trim() ||
            (editNorm != null && persistedNorm != null && editNorm === persistedNorm);
          if (matches) {
            changed = true;
          } else {
            remaining[k] = edit;
          }
        }
        if (Object.keys(remaining).length > 0) {
          next[sid] = remaining;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [clsStudents, term]);

  const filteredStudents = useMemo(() => {
    if (!showIncompleteOnly) return clsStudents;
    return clsStudents.filter((s) => {
      // Keep rows with pending active edits visible so typing doesn't unmount the focused input mid-entry
      const rowEdits = cellEdits[s.id];
      if (rowEdits && Object.keys(rowEdits).length > 0) {
        return true;
      }
      const saved = getStudentTermMarks(s, term);
      return active.some((sub) => {
        return parseLocalizedNumber(String(saved[sub.name] ?? "")) == null;
      });
    });
  }, [clsStudents, cellEdits, active, term, showIncompleteOnly]);

  const dims: SpreadsheetDimensions = useMemo(
    () => ({
      rowCount: filteredStudents.length,
      colCount: entryMode === "split" ? active.length * 2 : active.length,
    }),
    [filteredStudents.length, active.length, entryMode],
  );

  const focusedCell = useRef<CellCoordinate | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement>>({});
  const isMounted = useRef(false);

  function validateMark(rawValue: string, fullMarks: number): MarkValidation {
    return validateMarkInput(rawValue, fullMarks, true);
  }

  const activeTermRef = useRef(term);
  activeTermRef.current = term;
  const activeClassIdRef = useRef(classId);
  activeClassIdRef.current = classId;

  const saveRowForSnapshot = useCallback(
    async (
      studentId: string,
      snapshotTerm: TermKey,
      snapshotClassId: number | null,
      snapshotConfig: ClassConfig,
      rawMarks: Record<string, string>,
      rawSplits?: Record<string, RawAssessmentSplit>,
    ) => {
      const sameScope = () =>
        isMounted.current &&
        activeTermRef.current === snapshotTerm &&
        activeClassIdRef.current === snapshotClassId;

      if (sameScope()) {
        setGlobalSaveState("saving");
        setGlobalSaveError(null);
        setRowSaveStatus((prev) => ({
          ...prev,
          [studentId]: { state: "saving" },
        }));
      }

      try {
        if (!verifiedActor) {
          throw new Error("নম্বর সংরক্ষণের জন্য লগইন প্রয়োজন");
        }
        const loadedVersion = scopeRef.current.clsStudents.find(
          (st) => st.id === studentId,
        )?.version;
        await saveMarks(verifiedActor, {
          studentId,
          classConfig: snapshotConfig,
          term: snapshotTerm,
          rawMarks,
          rawSplits,
          requireAtLeastOne: false,
          expectedVersion: loadedVersion,
        });
        if (!sameScope()) return;

        setCellEdits((prev) => {
          const row = prev[studentId];
          if (!row) return prev;
          const remaining: Record<string, CellEdit> = {};
          for (const [k, v] of Object.entries(row)) {
            const isSplitKey =
              k.endsWith("::formative") || k.endsWith("::summative");
            const splitBase = isSplitKey ? k.slice(0, k.lastIndexOf("::")) : "";
            const splitPart = k.endsWith("::formative")
              ? "formative"
              : "summative";
            const savedVal = isSplitKey
              ? rawSplits?.[splitBase]?.[splitPart]
              : rawMarks[k];
            if (
              v.validation.isError ||
              (savedVal !== undefined && v.value !== savedVal)
            ) {
              remaining[k] = v;
            } else {
              // Keep optimistic value until Dexie useLiveQuery reflects the write (prevents 1-frame value flash)
              remaining[k] = v.isDirty ? { ...v, isDirty: false } : v;
            }
          }
          return { ...prev, [studentId]: remaining };
        });
        setRowSaveStatus((prev) => ({
          ...prev,
          [studentId]: { state: "saved", lastSavedAt: new Date() },
        }));
        setGlobalSaveState("saved");
        if (globalSavedTimerRef.current !== undefined) {
          clearTimeout(globalSavedTimerRef.current);
        }
        globalSavedTimerRef.current = setTimeout(() => {
          if (isMounted.current) setGlobalSaveState("idle");
        }, 1800);
      } catch (err) {
        if (!sameScope()) return;
        const msg = err instanceof Error ? err.message : "সংরক্ষণে ত্রুটি";
        setGlobalSaveState("error");
        setGlobalSaveError(msg);
        setRowSaveStatus((prev) => ({
          ...prev,
          [studentId]: {
            state: "error",
            errorMessage: msg,
            lastSavedAt: new Date(),
          },
        }));
      }
    },
    [verifiedActor],
  );

  const saveDirtyRows = useCallback(async () => {
    const {
      classId: snapshotClassId,
      term: snapshotTerm,
      classConfig: snapshotConfig,
      clsStudents: snapshotStudents,
    } = scopeRef.current;
    if (!snapshotConfig) return;

    const currentEdits = cellEditsRef.current;
    const rows: Array<{
      studentId: string;
      rawMarks: Record<string, string>;
      rawSplits?: Record<string, RawAssessmentSplit> | undefined;
      expectedVersion?: number | undefined;
    }> = [];
    for (const s of snapshotStudents) {
      const rowEdits = currentEdits[s.id];
      if (!rowEdits) continue;
      const rawMarks: Record<string, string> = {};
      const splitSubjects = new Set<string>();
      for (const [key, edit] of Object.entries(rowEdits)) {
        if (!edit.isDirty || edit.validation.isError) continue;
        if (key.endsWith("::formative") || key.endsWith("::summative")) {
          splitSubjects.add(key.slice(0, key.lastIndexOf("::")));
        } else {
          rawMarks[key] = edit.value;
        }
      }
      const rawSplits: Record<string, RawAssessmentSplit> = {};
      const savedSplitMap = getStudentTermSplit(s, snapshotTerm);
      for (const subName of splitSubjects) {
        const fEdit = rowEdits[`${subName}::formative`];
        const sEdit = rowEdits[`${subName}::summative`];
        if (fEdit?.validation.isError || sEdit?.validation.isError) continue;
        const savedPair = savedSplitMap[subName];
        rawSplits[subName] = {
          formative:
            fEdit != null
              ? fEdit.value
              : savedPair?.formative != null
                ? String(savedPair.formative)
                : "",
          summative:
            sEdit != null
              ? sEdit.value
              : savedPair?.summative != null
                ? String(savedPair.summative)
                : "",
        };
      }
      const hasSplits = Object.keys(rawSplits).length > 0;
      if (Object.keys(rawMarks).length === 0 && !hasSplits) continue;
      rows.push({
        studentId: s.id,
        rawMarks,
        rawSplits: hasSplits ? rawSplits : undefined,
        expectedVersion: s.version,
      });
    }
    if (rows.length === 0) return;

    const sameScope = () =>
      isMounted.current &&
      activeTermRef.current === snapshotTerm &&
      activeClassIdRef.current === snapshotClassId;

    if (sameScope()) {
      setGlobalSaveState("saving");
      setGlobalSaveError(null);
      setRowSaveStatus((prev) => {
        const next = { ...prev };
        for (const r of rows) next[r.studentId] = { state: "saving" };
        return next;
      });
    }

    try {
      if (!verifiedActor) {
        throw new Error("নম্বর সংরক্ষণের জন্য লগইন প্রয়োজন");
      }
      await saveClassMarksBatch(verifiedActor, {
        classConfig: snapshotConfig,
        term: snapshotTerm,
        rows,
      });
      if (!sameScope()) return;

      setCellEdits((prev) => {
        const next = { ...prev };
        for (const r of rows) {
          const row = next[r.studentId];
          if (!row) continue;
          const remaining: Record<string, CellEdit> = {};
          for (const [k, v] of Object.entries(row)) {
            const isSplitKey =
              k.endsWith("::formative") || k.endsWith("::summative");
            const splitBase = isSplitKey ? k.slice(0, k.lastIndexOf("::")) : "";
            const splitPart = k.endsWith("::formative")
              ? "formative"
              : "summative";
            const savedVal = isSplitKey
              ? r.rawSplits?.[splitBase]?.[splitPart]
              : r.rawMarks[k];
            if (
              v.validation.isError ||
              (savedVal !== undefined && v.value !== savedVal)
            ) {
              remaining[k] = v;
            } else {
              remaining[k] = v.isDirty ? { ...v, isDirty: false } : v;
            }
          }
          next[r.studentId] = remaining;
        }
        return next;
      });
      setRowSaveStatus((prev) => {
        const next = { ...prev };
        const now = new Date();
        for (const r of rows) {
          next[r.studentId] = { state: "saved", lastSavedAt: now };
        }
        return next;
      });
      setGlobalSaveState("saved");
      if (globalSavedTimerRef.current !== undefined) {
        clearTimeout(globalSavedTimerRef.current);
      }
      globalSavedTimerRef.current = setTimeout(() => {
        if (isMounted.current) setGlobalSaveState("idle");
      }, 1800);
    } catch (err) {
      if (!sameScope()) return;
      const msg = err instanceof Error ? err.message : "সংরক্ষণে ত্রুটি";
      setGlobalSaveState("error");
      setGlobalSaveError(msg);
      setRowSaveStatus((prev) => {
        const next = { ...prev };
        const now = new Date();
        for (const r of rows) {
          next[r.studentId] = {
            state: "error",
            errorMessage: msg,
            lastSavedAt: now,
          };
        }
        return next;
      });
    }
  }, [verifiedActor]);

  const debouncedSave = useDebouncedCallback(() => {
    void saveDirtyRows();
  }, DEBOUNCE_MS);

  const saveRowEdits = useCallback(
    async (studentId: string) => {
      const {
        classId: snapshotClassId,
        term: snapshotTerm,
        classConfig: snapshotConfig,
      } = scopeRef.current;
      if (!snapshotConfig) return;
      const rowEdits = cellEditsRef.current[studentId];
      if (!rowEdits) return;
      const rawMarks: Record<string, string> = {};
      const splitSubjects = new Set<string>();
      for (const [key, edit] of Object.entries(rowEdits)) {
        if (!edit.isDirty || edit.validation.isError) continue;
        if (key.endsWith("::formative") || key.endsWith("::summative")) {
          splitSubjects.add(key.slice(0, key.lastIndexOf("::")));
        } else {
          rawMarks[key] = edit.value;
        }
      }
      const rawSplits: Record<string, RawAssessmentSplit> = {};
      const studentObj = scopeRef.current.clsStudents.find(
        (st) => st.id === studentId,
      );
      const savedSplitMap = studentObj
        ? getStudentTermSplit(studentObj, snapshotTerm)
        : {};
      for (const subName of splitSubjects) {
        const fEdit = rowEdits[`${subName}::formative`];
        const sEdit = rowEdits[`${subName}::summative`];
        if (fEdit?.validation.isError || sEdit?.validation.isError) continue;
        const savedPair = savedSplitMap[subName];
        rawSplits[subName] = {
          formative:
            fEdit != null
              ? fEdit.value
              : savedPair?.formative != null
                ? String(savedPair.formative)
                : "",
          summative:
            sEdit != null
              ? sEdit.value
              : savedPair?.summative != null
                ? String(savedPair.summative)
                : "",
        };
      }
      const hasSplits = Object.keys(rawSplits).length > 0;
      if (Object.keys(rawMarks).length === 0 && !hasSplits) return;
      await saveRowForSnapshot(
        studentId,
        snapshotTerm,
        snapshotClassId,
        snapshotConfig,
        rawMarks,
        hasSplits ? rawSplits : undefined,
      );
    },
    [saveRowForSnapshot],
  );

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      if (globalSavedTimerRef.current !== undefined) {
        clearTimeout(globalSavedTimerRef.current);
      }
    };
  }, []);

  const anyDirty = useMemo(() => {
    return Object.values(cellEdits).some((row) =>
      Object.values(row).some((cell) => cell.isDirty),
    );
  }, [cellEdits]);

  useEffect(() => {
    const cleanup = setupBeforeUnloadWarning(anyDirty);
    return cleanup;
  }, [anyDirty]);

  async function copyFromPreviousTerm() {
    if (
      !verifiedActor ||
      term === "term1" ||
      !classConfig ||
      !filteredStudents.length
    )
      return;
    debouncedSave.flush();
    const prevTerm: TermKey = term === "term2" ? "term1" : "term2";
    const outcome = await copyTermMarks(verifiedActor, {
      classConfig,
      fromTerm: prevTerm,
      toTerm: term,
      studentIds: filteredStudents.map((s) => s.id),
      captureUndoSnapshot: true,
    });
    const snapId = outcome.snapshotId;
    if (snapId) setLastSnapshotId(snapId);
    cellEditsRef.current = {};
    setCellEdits({});
    const now = new Date();
    setRowSaveStatus((prev) => {
      const next = { ...prev };
      for (const s of filteredStudents) {
        next[s.id] = { state: "saved", lastSavedAt: now };
      }
      return next;
    });

    if (snapId) {
      showUndo(
        `${prevTerm === "term1" ? "১ম" : "২য়"} প্রান্তিক থেকে নম্বর কপি করা হয়েছে`,
        async () => {
          await restoreSnapshotById(verifiedActor, snapId);
          cellEditsRef.current = {};
          setCellEdits({});
          setRowSaveStatus({});
          show("পরিবর্তন ফিরে আনা হয়েছে", "success");
        },
      );
    } else {
      show(
        `${prevTerm === "term1" ? "১ম" : "২য়"} প্রান্তিক থেকে নম্বর কপি করা হয়েছে`,
        "success",
      );
    }
  }

  async function fillAbsentAsBlank() {
    if (!verifiedActor || !classConfig || !filteredStudents.length) return;
    debouncedSave.flush();
    const outcome = await fillAbsentMarksAsBlank(verifiedActor, {
      classConfig,
      term,
      studentIds: filteredStudents.map((s) => s.id),
      captureUndoSnapshot: true,
    });
    const snapId = outcome.snapshotId;
    if (snapId) setLastSnapshotId(snapId);
    cellEditsRef.current = {};
    setCellEdits({});
    setRowSaveStatus({});

    if (snapId) {
      showUndo("অনুপস্থিত শিক্ষার্থীদের নম্বর খালি করা হয়েছে", async () => {
        await restoreSnapshotById(verifiedActor, snapId);
        cellEditsRef.current = {};
        setCellEdits({});
        setRowSaveStatus({});
        show("পরিবর্তন ফিরে আনা হয়েছে", "success");
      });
    } else {
      show("অনুপস্থিত শিক্ষার্থীদের নম্বর খালি করা হয়েছে", "success");
    }
  }

  function handleCellChange(
    studentId: string,
    subjectName: string,
    rawValue: string,
    fullMarks: number,
  ) {
    const validation = validateMark(rawValue, fullMarks);

    const nextCell: CellEdit = { value: rawValue, isDirty: true, validation };
    const nextRow = {
      ...(cellEditsRef.current[studentId] ?? {}),
      [subjectName]: nextCell,
    };
    cellEditsRef.current = {
      ...cellEditsRef.current,
      [studentId]: nextRow,
    };

    setCellEdits((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] ?? {}),
        [subjectName]: nextCell,
      },
    }));
    setRowSaveStatus((prev) => ({
      ...prev,
      [studentId]: { state: "dirty" },
    }));
    setGlobalSaveState("idle");
    setGlobalSaveError(null);
    debouncedSave();
  }

  function focusAndSelectCell(coord: CellCoordinate, fallbackDeltaCol: number) {
    let targetCol = coord.colIndex;
    let cellId = createCellId(coord.rowIndex, targetCol, "grid");
    let el = inputRefs.current[cellId];
    // Skip non-applicable split summative slots (e.g. formativeOnly subjects) when navigating horizontally
    if (!el && fallbackDeltaCol !== 0) {
      const nextCol = targetCol + fallbackDeltaCol;
      if (nextCol >= 0 && nextCol < dims.colCount) {
        targetCol = nextCol;
        cellId = createCellId(coord.rowIndex, targetCol, "grid");
        el = inputRefs.current[cellId];
      }
    }
    focusedCell.current = { rowIndex: coord.rowIndex, colIndex: targetCol };
    if (el) {
      el.focus();
      el.select();
    } else {
      requestAnimationFrame(() => {
        const retryEl = inputRefs.current[cellId];
        if (retryEl) {
          retryEl.focus();
          retryEl.select();
        }
      });
    }
  }

  function handleKeyDown(
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    colIndex: number,
  ) {
    const current: CellCoordinate = { rowIndex, colIndex };
    const horizontalDir =
      e.key === "ArrowRight" || (e.key === "Tab" && !e.shiftKey)
        ? 1
        : e.key === "ArrowLeft" || (e.key === "Tab" && e.shiftKey)
          ? -1
          : 0;
    const handled = handleKeyboardNavigation(
      e,
      current,
      dims,
      (coord) => {
        focusAndSelectCell(coord, horizontalDir);
      },
      () => {
        if (focusedCell.current) {
          const student = filteredStudents[focusedCell.current.rowIndex];
          if (student) void saveRowEdits(student.id);
        }
      },
    );
    if (handled) {
      e.preventDefault();
    }
  }

  const hasNon100Subject = active.some((sub) => sub.fullMarks !== 100);

  async function normalizeClassSubjectsTo100() {
    if (!verifiedActor || !classConfig || !classes) return;
    debouncedSave.flush();
    const updatedClasses = classes.map((cls) =>
      cls.id === classConfig.id
        ? {
            ...cls,
            subjects: cls.subjects.map((sub) =>
              sub.fullMarks > 0 ? { ...sub, fullMarks: 100 } : sub,
            ),
          }
        : cls,
    );
    await saveClassesAuthorized(verifiedActor, updatedClasses);
    show(
      `${classConfig.name} শ্রেণির সব বিষয়ের পূর্ণমান ১০০ নম্বরে আপডেট হয়েছে`,
      "success",
    );
  }

  if (!classId || !classConfig || !classes) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <DataEntryIcon className="w-16 h-16 text-gray-300 dark:text-slate-600 mb-4" />
        <h2 className="text-lg font-heading font-bold text-gray-900 dark:text-slate-100 mb-2">
          একটি শ্রেণি নির্বাচন করুন
        </h2>
        <p className="text-gray-500 dark:text-slate-400 max-w-md">
          ডেটা এন্ট্রি শুরু করার জন্য উপরে একটি শ্রেণি বেছে নিন।
        </p>
      </div>
    );
  }

  const currentTermLabel = TERMS.find((t) => t.k === term)?.label ?? term;

  return (
    <div className="space-y-6">
      {/* Header */}
      {!embedded && (
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-heading font-bold text-gray-900 dark:text-slate-100">
              ডেটা এন্ট্রি কনসোল
            </h1>
            <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
              শ্রেণি ও প্রান্তিক বেছে নেওয়ার পর শিক্ষার্থীদের টার্ম নম্বর এন্ট্রি করুন এবং
              অগ্রগতি দেখুন।
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/app/roster"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800/50 shadow-sm transition-all"
            >
              <RosterIcon
                size={16}
                className="text-gray-500 dark:text-slate-400"
              />
              <span>ক্লাস রোস্টার</span>
            </Link>
          </div>
        </div>
      )}

      {/* Controls */}
      <div className="p-3 sm:p-4 border border-gray-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl shadow-xs no-print flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <label
              htmlFor="data-entry-class-select"
              className="text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0"
            >
              শ্রেণি:
            </label>
            <select
              id="data-entry-class-select"
              value={String(classId ?? "")}
              onChange={(e) => {
                debouncedSave.flush();
                const nextClassId = e.target.value
                  ? Number(e.target.value)
                  : null;
                lastScopeRef.current =
                  nextClassId != null ? `${nextClassId}:term1` : null;
                cellEditsRef.current = {};
                setCellEdits({});
                setRowSaveStatus({});
                setGlobalSaveState("idle");
                setGlobalSaveError(null);
                setClassId(nextClassId);
                setTerm("term1");
              }}
              className="flex-1 lg:flex-initial lg:min-w-[140px] px-3 py-2 rounded-lg text-sm font-semibold border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-bd-green-700 focus:outline-none"
              disabled={classes.length === 0}
            >
              <option value="">শ্রেণি বেছে নিন</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 shrink-0">
              পরীক্ষা:
            </span>
            <div
              role="group"
              aria-label="পরীক্ষার প্রান্তিক নির্বাচন"
              className="grid grid-cols-3 lg:inline-flex gap-1 p-1 rounded-lg bg-gray-100 dark:bg-slate-800 border border-gray-200/80 dark:border-slate-700 w-full lg:w-auto"
            >
              {TERMS.map((t) => (
                <button
                  key={t.k}
                  type="button"
                  aria-pressed={term === t.k}
                  onClick={() => {
                    debouncedSave.flush();
                    if (classId != null) {
                      lastScopeRef.current = `${classId}:${t.k}`;
                    }
                    cellEditsRef.current = {};
                    setCellEdits({});
                    setRowSaveStatus({});
                    setGlobalSaveState("idle");
                    setGlobalSaveError(null);
                    setTerm(t.k);
                  }}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap text-center ${
                    term === t.k
                      ? "bg-bd-green-800 text-white shadow-xs"
                      : "text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            role={globalSaveState === "error" ? "alert" : "status"}
            className={`inline-flex items-center justify-center gap-1 px-2.5 h-[40px] sm:min-w-[116px] rounded-lg text-xs font-semibold border whitespace-nowrap transition-colors duration-150 ${
              globalSaveState === "saving"
                ? "bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800"
                : globalSaveState === "saved"
                  ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                  : globalSaveState === "error"
                    ? "bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                    : "bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"
            }`}
          >
            {globalSaveState === "saving" ? (
              <>
                <ClockIcon size={12} className="shrink-0" /> সংরক্ষণ হচ্ছে…
              </>
            ) : globalSaveState === "saved" ? (
              <>
                <CheckCircleIcon size={12} className="shrink-0" /> সংরক্ষিত
              </>
            ) : globalSaveState === "error" ? (
              <>
                <AlertCircleIcon size={12} className="shrink-0" /> ত্রুটি
                {globalSaveError ? `: ${globalSaveError}` : ""}
              </>
            ) : (
              <>
                <CheckCircleIcon size={12} className="shrink-0" /> অটো-সেভ চালু
              </>
            )}
          </span>
          {term !== "term1" && (
            <button
              type="button"
              onClick={() => void copyFromPreviousTerm()}
              className="flex-1 sm:flex-initial min-w-fit max-w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 border border-gray-200 dark:border-slate-700 transition-all shadow-xs text-center leading-snug whitespace-normal sm:whitespace-nowrap"
              title="পূর্ববর্তী প্রান্তিক থেকে নম্বর কপি করুন"
            >
              <CopyIcon size={13} />
              <span>পূর্ববর্তী প্রান্তিক থেকে কপি</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void fillAbsentAsBlank()}
            className="flex-1 sm:flex-initial min-w-fit max-w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 border border-gray-200 dark:border-slate-700 transition-all shadow-xs text-center leading-snug whitespace-normal sm:whitespace-nowrap"
            title="অনুপস্থিত শিক্ষার্থীদের জন্য ফাঁকা চিহ্নিত করুন"
          >
            <span>অনুপস্থিত = ফাঁকা</span>
          </button>
          <button
            type="button"
            onClick={() => setShowIncompleteOnly((prev) => !prev)}
            aria-label="শুধু অসম্পূর্ণ (অসম্পূর্ণ শিক্ষার্থী)"
            title="অসম্পূর্ণ শিক্ষার্থী"
            className={`flex-1 sm:flex-initial min-w-fit max-w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all text-center leading-snug whitespace-normal sm:whitespace-nowrap ${
              showIncompleteOnly
                ? "bg-rose-800 text-white shadow-xs"
                : "text-slate-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 border border-gray-200 dark:border-slate-700"
            }`}
          >
            <FilterIcon size={13} />
            <span>শুধু অসম্পূর্ণ</span>
          </button>
          {lastSnapshotId && (
            <button
              type="button"
              onClick={() =>
                void (async () => {
                  if (!verifiedActor) return;
                  await restoreSnapshotById(verifiedActor, lastSnapshotId);
                  cellEditsRef.current = {};
                  setCellEdits({});
                  setRowSaveStatus({});
                  setLastSnapshotId(null);
                  show("পরিবর্তন ফিরে আনা হয়েছে", "success");
                })()
              }
              className="flex-1 sm:flex-initial min-w-fit max-w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 transition-all text-center leading-snug whitespace-normal sm:whitespace-nowrap"
            >
              <UndoIcon size={13} />
              <span>পূর্বাবস্থায় আনুন</span>
            </button>
          )}
        </div>
      </div>

      {/* Bangladesh Primary Education (NCTB/DPE) Assessment Split Bar */}
      <div className="no-print px-3.5 py-2.5 rounded-xl border border-bd-green-200 dark:border-emerald-900/60 bg-bd-green-50/70 dark:bg-emerald-950/30 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="text-xs sm:text-sm font-heading font-semibold text-bd-green-950 dark:text-emerald-200 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-bd-green-800 text-white text-xs font-bold">
            এনসিটিবি মূল্যায়ন
          </span>
          <span>{getClassAssessmentPolicy(classConfig.id).labelBn}</span>
          {hasNon100Subject && verifiedActor?.role === "admin" && (
            <button
              type="button"
              onClick={() => void normalizeClassSubjectsTo100()}
              className="inline-flex items-center px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-950 dark:text-amber-200 border border-amber-300 dark:border-amber-700 text-xs font-bold hover:bg-amber-200 dark:hover:bg-amber-900/60 transition-colors"
            >
              সব বিষয় ১০০ নম্বরে সেট করুন
            </button>
          )}
        </div>
        <div
          role="group"
          aria-label="নম্বর এন্ট্রি মোড"
          className="grid grid-cols-2 sm:inline-flex gap-1 p-1 rounded-lg bg-white dark:bg-slate-900 border border-bd-green-200 dark:border-slate-700"
        >
          <button
            type="button"
            aria-pressed={entryMode === "split"}
            onClick={() => {
              debouncedSave.flush();
              setEntryMode("split");
            }}
            className={`px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-md text-xs font-heading font-semibold transition-all text-center leading-snug whitespace-normal sm:whitespace-nowrap ${
              entryMode === "split"
                ? "bg-bd-green-800 text-white shadow-xs"
                : "text-slate-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800"
            }`}
          >
            ধারাবাহিক + সামষ্টিক
          </button>
          <button
            type="button"
            aria-pressed={entryMode === "total"}
            onClick={() => {
              debouncedSave.flush();
              setEntryMode("total");
            }}
            className={`px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-md text-xs font-heading font-semibold transition-all text-center leading-snug whitespace-normal sm:whitespace-nowrap ${
              entryMode === "total"
                ? "bg-bd-green-800 text-white shadow-xs"
                : "text-slate-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800"
            }`}
          >
            একক মোট নম্বর
          </button>
        </div>
      </div>

      {/* Entry Grid */}
      {filteredStudents.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center border border-dashed border-gray-200 dark:border-slate-800 rounded-xl bg-gray-50 dark:bg-slate-900/60">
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
            </>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-soft">
          <table
            className="w-full text-center border-collapse text-sm"
            role="grid"
            aria-label={`${classConfig.name} — ${currentTermLabel} নম্বর এন্ট্রি টেবিল`}
          >
            <caption className="sr-only">
              {classConfig.name} — {currentTermLabel} নম্বর এন্ট্রি
            </caption>
            <thead className="bg-gradient-to-r from-bd-green-900 via-bd-green-800 to-emerald-800 text-white sticky top-0 z-20">
              <tr>
                <th className="hidden sm:table-cell px-3 py-3 text-center font-heading font-semibold text-xs sm:text-sm whitespace-nowrap w-20">
                  রোল
                </th>
                <th className="sticky left-0 z-20 bg-bd-green-900 px-3 sm:px-3.5 py-3 text-left font-heading font-semibold text-xs sm:text-sm whitespace-nowrap min-w-32 sm:min-w-44 border-r border-white/10">
                  <span className="sm:hidden">রোল ও নাম</span>
                  <span className="hidden sm:inline">নাম</span>
                </th>
                {active.map((sub) => {
                  const limits = getSubjectMarkSplit(
                    sub.fullMarks,
                    classConfig.id,
                    sub.name,
                  );
                  if (entryMode === "split") {
                    return (
                      <th
                        key={sub.name}
                        className="px-2 py-2.5 text-center align-middle min-w-44 sm:min-w-48 border-l border-white/10"
                      >
                        <div className="flex items-center justify-center gap-1.5">
                          <span
                            title={sub.name}
                            className="font-heading font-semibold text-xs sm:text-sm leading-tight truncate max-w-32"
                          >
                            {sub.name}
                          </span>
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-white/15 text-micro font-medium tabular-nums">
                            /{toBn(sub.fullMarks)}
                          </span>
                        </div>
                        {limits.formativeOnly ? (
                          <div className="mt-1.5 text-micro font-medium text-amber-100">
                            <span className="block rounded bg-white/10 py-0.5 tabular-nums">
                              ১০০% ধারাবাহিক ({toBn(limits.formativeFull)}) •
                              সামষ্টিক নেই
                            </span>
                          </div>
                        ) : (
                          <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-micro font-medium text-emerald-100">
                            <span className="rounded bg-white/10 py-0.5 tabular-nums">
                              গাঠনিক ({toBn(limits.formativeFull)})
                            </span>
                            <span className="rounded bg-white/10 py-0.5 tabular-nums">
                              সামষ্টিক ({toBn(limits.summativeFull)})
                            </span>
                          </div>
                        )}
                      </th>
                    );
                  }
                  return (
                    <th
                      key={sub.name}
                      className="px-2.5 py-3 text-center align-middle w-24 min-w-24 sm:w-28 sm:min-w-28"
                    >
                      <div
                        title={sub.name}
                        className="font-heading font-semibold text-xs sm:text-sm leading-tight truncate max-w-24 sm:max-w-28 mx-auto"
                      >
                        {sub.name}
                      </div>
                      <div className="mt-1 inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-white/15 text-micro font-medium tabular-nums">
                        / {sub.fullMarks}
                      </div>
                    </th>
                  );
                })}
                <th className="px-3.5 py-3 text-center font-heading font-bold text-xs sm:text-sm whitespace-nowrap w-20">
                  মোট
                </th>
                <th className="px-3.5 py-3 text-center font-heading font-bold text-xs sm:text-sm whitespace-nowrap w-24">
                  ফলাফল
                </th>
                <th className="no-print px-3.5 py-3 text-center font-heading font-bold text-xs sm:text-sm whitespace-nowrap w-28">
                  স্ট্যাটাস
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-slate-800/90">
              {filteredStudents.map((s, rowIndex) => {
                const studentMarks = getStudentTermMarks(s, term);
                const studentSplits = getStudentTermSplit(s, term);
                const studentEdits = cellEdits[s.id] ?? {};
                const rowStatus = rowSaveStatus[s.id] ?? { state: "idle" };

                const rowTotal = active.reduce((sum, sub) => {
                  if (entryMode === "split") {
                    const fEdit = studentEdits[`${sub.name}::formative`];
                    const sEdit = studentEdits[`${sub.name}::summative`];
                    const savedPair = studentSplits[sub.name];
                    const fNum =
                      fEdit != null
                        ? parseLocalizedNumber(fEdit.value)
                        : (savedPair?.formative ?? null);
                    const sNum =
                      sEdit != null
                        ? parseLocalizedNumber(sEdit.value)
                        : (savedPair?.summative ?? null);
                    const subTotal =
                      fNum != null || sNum != null
                        ? computeSplitTotal(fNum, sNum)
                        : (studentMarks[sub.name] ?? null);
                    return subTotal != null && Number.isFinite(subTotal)
                      ? sum + subTotal
                      : sum;
                  }
                  const edit = studentEdits[sub.name];
                  const raw =
                    edit != null
                      ? edit.value
                      : String(studentMarks[sub.name] ?? "");
                  const parsed = parseLocalizedNumber(raw);
                  return parsed != null && Number.isFinite(parsed)
                    ? sum + parsed
                    : sum;
                }, 0);

                const result = calculateResult(s, classConfig, scaleRows, term);

                return (
                  <tr
                    key={s.id}
                    className="group hover:bg-bd-green-50/30 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <td className="hidden sm:table-cell px-3 py-3 text-center align-middle whitespace-nowrap">
                      <span className="inline-flex items-center justify-center whitespace-nowrap px-2.5 py-1 rounded-lg bg-bd-green-50 dark:bg-slate-800 border border-bd-green-200/70 dark:border-slate-700 text-bd-green-900 dark:text-emerald-300 font-heading font-semibold text-xs tabular-nums">
                        রোল {toBn(s.roll)}
                      </span>
                    </td>
                    <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 group-hover:bg-bd-green-50/40 dark:group-hover:bg-slate-800 px-3 sm:px-3.5 py-2.5 sm:py-3 text-left align-middle font-heading font-semibold text-sm text-gray-900 dark:text-slate-100 border-r border-gray-100 dark:border-slate-800">
                      <div className="flex flex-col sm:block min-w-0">
                        <span className="sm:hidden text-micro font-bold text-bd-green-800 dark:text-emerald-300 tabular-nums leading-tight">
                          রোল {toBn(s.roll)}
                        </span>
                        <span className="truncate max-w-[120px] sm:max-w-none block">
                          {s.name}
                        </span>
                      </div>
                    </td>
                    {active.map((sub, colIndex) => {
                      if (entryMode === "split") {
                        const limits = getSubjectMarkSplit(
                          sub.fullMarks,
                          classConfig.id,
                          sub.name,
                        );
                        const savedPair = studentSplits[sub.name];
                        const fKey = `${sub.name}::formative`;
                        const sKey = `${sub.name}::summative`;
                        const fEdit = studentEdits[fKey];
                        const sEdit = studentEdits[sKey];
                        const fDisplay =
                          fEdit != null
                            ? fEdit.value
                            : savedPair?.formative == null
                              ? ""
                              : String(savedPair.formative);
                        const sDisplay =
                          sEdit != null
                            ? sEdit.value
                            : savedPair?.summative == null
                              ? ""
                              : String(savedPair.summative);
                        const fVal = fEdit
                          ? fEdit.validation
                          : validateMark(
                              String(savedPair?.formative ?? ""),
                              limits.formativeFull,
                            );
                        const sVal = sEdit
                          ? sEdit.validation
                          : validateMark(
                              String(savedPair?.summative ?? ""),
                              limits.summativeFull,
                            );
                        const fNum = parseLocalizedNumber(fDisplay);
                        const sNum = parseLocalizedNumber(sDisplay);
                        const subTotal = computeSplitTotal(fNum, sNum);
                        const legacyTotal =
                          subTotal == null ? studentMarks[sub.name] : null;
                        const fColIdx = colIndex * 2;
                        const sColIdx = colIndex * 2 + 1;
                        const fCellId = createCellId(rowIndex, fColIdx, "grid");
                        const sCellId = createCellId(rowIndex, sColIdx, "grid");
                        return (
                          <td
                            key={sub.name}
                            className="px-2 py-2 text-center align-middle relative min-w-44 sm:min-w-48 border-l border-gray-100 dark:border-slate-800/80"
                          >
                            <div className="grid grid-cols-2 gap-1.5 items-center justify-items-center">
                              <input
                                ref={(el) => {
                                  if (el) inputRefs.current[fCellId] = el;
                                }}
                                type="text"
                                inputMode="decimal"
                                value={fDisplay}
                                placeholder="—"
                                onChange={(e) =>
                                  handleCellChange(
                                    s.id,
                                    fKey,
                                    e.target.value,
                                    limits.formativeFull,
                                  )
                                }
                                onKeyDown={(e) =>
                                  handleKeyDown(e, rowIndex, fColIdx)
                                }
                                onBlur={() => debouncedSave.flush()}
                                onFocus={() => {
                                  focusedCell.current = {
                                    rowIndex,
                                    colIndex: fColIdx,
                                  };
                                }}
                                className={`w-16 sm:w-20 h-10 px-1.5 text-sm font-semibold text-center tabular-nums rounded-xl border outline-none transition-all placeholder:text-gray-400/60 dark:placeholder:text-slate-500 focus:border-bd-green-600 focus:ring-2 focus:ring-bd-green-600/25 ${
                                  fVal.isError
                                    ? "border-red-500 dark:border-rose-600 bg-red-50 dark:bg-rose-950/60 text-red-900 dark:text-rose-200"
                                    : fEdit != null && fEdit.isDirty && fEdit.value !== ""
                                      ? "border-bd-green-500 dark:border-emerald-600 bg-bd-green-50 dark:bg-emerald-950/50 text-bd-green-900 dark:text-emerald-200"
                                      : "border-gray-300 dark:border-slate-700 bg-gray-50/60 dark:bg-slate-800/80 text-gray-900 dark:text-slate-100 hover:border-bd-green-400 dark:hover:border-slate-500"
                                }`}
                                aria-label={`${s.name} — ${sub.name} ধারাবাহিক`}
                                aria-invalid={fVal.isError}
                              />
                              {limits.formativeOnly ? (
                                <span className="w-16 sm:w-20 h-10 inline-flex items-center justify-center rounded-xl border border-dashed border-gray-200 dark:border-slate-700 bg-gray-50/50 dark:bg-slate-800/40 text-micro font-medium text-slate-500 dark:text-slate-400">
                                  প্রযোজ্য নয়
                                </span>
                              ) : (
                                <input
                                  ref={(el) => {
                                    if (el) inputRefs.current[sCellId] = el;
                                  }}
                                  type="text"
                                  inputMode="decimal"
                                  value={sDisplay}
                                  placeholder="—"
                                  onChange={(e) =>
                                    handleCellChange(
                                      s.id,
                                      sKey,
                                      e.target.value,
                                      limits.summativeFull,
                                    )
                                  }
                                  onKeyDown={(e) =>
                                    handleKeyDown(e, rowIndex, sColIdx)
                                  }
                                  onBlur={() => debouncedSave.flush()}
                                  onFocus={() => {
                                    focusedCell.current = {
                                      rowIndex,
                                      colIndex: sColIdx,
                                    };
                                  }}
                                  className={`w-16 sm:w-20 h-10 px-1.5 text-sm font-semibold text-center tabular-nums rounded-xl border outline-none transition-all placeholder:text-gray-400/60 dark:placeholder:text-slate-500 focus:border-bd-green-600 focus:ring-2 focus:ring-bd-green-600/25 ${
                                    sVal.isError
                                      ? "border-red-500 dark:border-rose-600 bg-red-50 dark:bg-rose-950/60 text-red-900 dark:text-rose-200"
                                      : sEdit != null && sEdit.isDirty && sEdit.value !== ""
                                        ? "border-bd-green-500 dark:border-emerald-600 bg-bd-green-50 dark:bg-emerald-950/50 text-bd-green-900 dark:text-emerald-200"
                                        : "border-gray-300 dark:border-slate-700 bg-gray-50/60 dark:bg-slate-800/80 text-gray-900 dark:text-slate-100 hover:border-bd-green-400 dark:hover:border-slate-500"
                                  }`}
                                  aria-label={`${s.name} — ${sub.name} সামষ্টিক`}
                                  aria-invalid={sVal.isError}
                                />
                              )}
                            </div>
                            <div className="mt-1 text-micro font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                              {subTotal != null
                                ? `মোট: ${toBn(subTotal)}/${toBn(sub.fullMarks)}`
                                : legacyTotal != null
                                  ? `পূর্বের মোট: ${toBn(legacyTotal)}`
                                  : "মোট: —"}
                            </div>
                            {(fVal.isError || sVal.isError) && (
                              <div
                                className="mt-0.5 text-micro font-semibold text-red-600 dark:text-rose-400"
                                role="alert"
                              >
                                {fVal.isError ? fVal.message : sVal.message}
                              </div>
                            )}
                          </td>
                        );
                      }
                      const edit = studentEdits[sub.name];
                      const savedMark = studentMarks[sub.name];
                      const displayValue =
                        edit != null
                          ? edit.value
                          : savedMark == null
                            ? ""
                            : String(savedMark);
                      const validation = edit
                        ? edit.validation
                        : validateMark(String(savedMark ?? ""), sub.fullMarks);
                      const cellId = createCellId(rowIndex, colIndex, "grid");
                      return (
                        <td
                          key={sub.name}
                          className="px-2 py-2.5 text-center align-middle relative w-24 min-w-24 sm:w-28 sm:min-w-28"
                        >
                          <input
                            ref={(el) => {
                              if (el) inputRefs.current[cellId] = el;
                            }}
                            type="text"
                            inputMode="decimal"
                            value={displayValue}
                            placeholder="—"
                            onChange={(e) =>
                              handleCellChange(
                                s.id,
                                sub.name,
                                e.target.value,
                                sub.fullMarks,
                              )
                            }
                            onKeyDown={(e) =>
                              handleKeyDown(e, rowIndex, colIndex)
                            }
                            onBlur={() => debouncedSave.flush()}
                            onFocus={() => {
                              focusedCell.current = {
                                rowIndex,
                                colIndex,
                              };
                            }}
                            className={`w-16 sm:w-20 h-11 mx-auto block px-2 text-sm font-semibold text-center tabular-nums rounded-xl border outline-none transition-all placeholder:text-gray-400/60 dark:placeholder:text-slate-500 focus:border-bd-green-600 focus:ring-2 focus:ring-bd-green-600/25 ${
                              validation.isError
                                ? "border-red-500 dark:border-rose-600 bg-red-50 dark:bg-rose-950/60 text-red-900 dark:text-rose-200"
                                : edit != null && edit.isDirty && edit.value !== ""
                                  ? "border-bd-green-500 dark:border-emerald-600 bg-bd-green-50 dark:bg-emerald-950/50 text-bd-green-900 dark:text-emerald-200"
                                  : "border-gray-300 dark:border-slate-700 bg-gray-50/60 dark:bg-slate-800/80 text-gray-900 dark:text-slate-100 hover:border-bd-green-400 dark:hover:border-slate-500"
                            }`}
                            aria-label={`${s.name} — ${sub.name}`}
                            aria-invalid={validation.isError}
                          />
                          {validation.isError && edit != null && (
                            <div
                              className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 px-2 py-0.5 rounded bg-red-600 text-white text-micro font-medium whitespace-nowrap shadow-sm z-30"
                              role="alert"
                            >
                              {validation.message}
                            </div>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3.5 py-3 align-middle whitespace-nowrap font-heading font-bold text-sm text-gray-900 dark:text-slate-100 tabular-nums">
                      {toBn(rowTotal)}
                    </td>
                    <td className="px-3.5 py-3 text-center align-middle whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-heading font-semibold border ${RESULT_STYLE[result]}`}
                      >
                        {RESULT_LABEL[result]}
                      </span>
                    </td>
                    <td className="no-print px-2 py-3 text-center align-middle whitespace-nowrap w-28 min-w-28 max-w-28">
                      <div
                        className={`inline-flex items-center justify-center gap-1 min-h-[18px] text-micro font-medium transition-opacity duration-150 ${
                          rowStatus.state === "idle"
                            ? "opacity-0 pointer-events-none"
                            : rowStatus.state === "saving"
                              ? "text-blue-600 dark:text-blue-400 opacity-100"
                              : rowStatus.state === "saved"
                                ? "text-emerald-600 dark:text-emerald-400 opacity-100"
                                : rowStatus.state === "dirty"
                                  ? "text-amber-600 dark:text-amber-400 opacity-100"
                                  : "text-rose-600 dark:text-rose-400 opacity-100"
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
                            <CheckCircleIcon size={10} />
                            সংরক্ষিত
                          </>
                        )}
                        {rowStatus.state === "dirty" && (
                          <>
                            <ClockIcon size={10} /> অপেক্ষমান
                          </>
                        )}
                        {rowStatus.state === "error" && (
                          <>
                            <AlertCircleIcon size={10} className="shrink-0" />{" "}
                            ত্রুটি
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

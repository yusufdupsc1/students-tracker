import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import type { Actor } from "../auth/policy";
import { findFLNRecord } from "../lib/flnAnalytics";
import { getFLSkills, type FLNPhase, type FLNSubject } from "../lib/flnSkills";
import type { FlnStudentPatch } from "../lib/marksEntry";
import { toBn } from "../lib/numerals";
import { SCHOOL_ID } from "../lib/schoolScope";
import {
  createCellId,
  handleKeyboardNavigation,
  parseCellInput,
  setupBeforeUnloadWarning,
  validateCellValue,
  type CellCoordinate,
  type SpreadsheetDimensions,
} from "../lib/spreadsheet";
import { saveFlnPhaseBatchAuthorized } from "../services";
import type { FLNPhaseRecord, Student } from "../types";
import { useDebouncedCallback } from "./useDebouncedCallback";
import { useOptionalVerifiedActor } from "./useVerifiedActor";

const DEBOUNCE_MS = 500;

export interface CellEdit {
  value: string;
  isDirty: boolean;
  validation: ReturnType<typeof validateCellValue>;
}

export interface RowSaveStatus {
  state: "idle" | "saving" | "saved" | "dirty" | "error";
}

export interface UseFln10SpreadsheetParams {
  readonly classId: number | null;
  readonly subject: FLNSubject;
  readonly phase: FLNPhase;
  readonly selectedSkillKeys: string[];
  readonly students: Student[];
  readonly flnRecords: FLNPhaseRecord[];
  readonly schoolId?: string | undefined;
  readonly actor?: Actor | null | undefined;
}

export function useFln10Spreadsheet({
  classId,
  subject,
  phase,
  selectedSkillKeys,
  students,
  flnRecords,
  schoolId,
  actor,
}: UseFln10SpreadsheetParams) {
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
  const recentlyClearedRef = useRef<Map<string, Set<string>>>(new Map());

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
        for (const { student } of patches)
          next[student.id] = { state: "saving" };
        return next;
      });
    }

    try {
      if (!verifiedActor) throw new Error("FLN স্কোর সংরক্ষণের জন্য লগইন প্রয়োজন");
      const savedStudentIds = await saveFlnPhaseBatchAuthorized(verifiedActor, {
        classId: snapshotClassId,
        phase: snapshotPhase,
        subject: snapshotSubject,
        patches,
      });

      if (savedStudentIds.length > 0 && sameScope()) {
        setRowSaveStatus((prev) => {
          const next = { ...prev };
          for (const sId of savedStudentIds) next[sId] = { state: "saved" };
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
        setJustSaved(true);
        if (savedTimerRef.current !== undefined)
          clearTimeout(savedTimerRef.current);
        savedTimerRef.current = setTimeout(() => {
          if (isMounted.current) setJustSaved(false);
        }, 1800);
      }
    } catch (err) {
      if (sameScope()) {
        setSaveError(err instanceof Error ? err.message : "সংরক্ষণে ত্রুটি");
        setRowSaveStatus((prev) => {
          const next = { ...prev };
          for (const { student } of patches)
            next[student.id] = { state: "error" };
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
  const debouncedSaveRef = useRef(debouncedSave);
  debouncedSaveRef.current = debouncedSave;

  useLayoutEffect(() => {
    const scopeKey = classId == null ? null : `${classId}:${subject}:${phase}`;
    scopeRef.current.classId = classId;
    scopeRef.current.subject = subject;
    scopeRef.current.phase = phase;
    if (lastScopeRef.current !== null && lastScopeRef.current !== scopeKey) {
      recentlyClearedRef.current.clear();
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

  useLayoutEffect(() => {
    scopeRef.current.classStudents = classStudents;
    scopeRef.current.schoolId = effectiveSchoolId;
  }, [classStudents, effectiveSchoolId]);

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
      for (const [sId, clearedKeys] of recentlyClearedRef.current.entries()) {
        for (const k of [...clearedKeys]) {
          if (!nextFromDb[sId]?.[k]) {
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
        return activeSkills.some((sk) => !edits[sk.key]?.value);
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
  const dimsRef = useRef(dims);
  dimsRef.current = dims;

  const anyDirty = useMemo(
    () =>
      Object.values(cellEdits).some((row) =>
        Object.values(row).some((c) => c.isDirty),
      ),
    [cellEdits],
  );

  useEffect(() => setupBeforeUnloadWarning(anyDirty), [anyDirty]);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
      if (savedTimerRef.current !== undefined)
        clearTimeout(savedTimerRef.current);
    };
  }, []);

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
      if (rawValue.trim() !== "") {
        recentlyClearedRef.current.get(studentId)?.delete(skillKey);
      }
      const nextCell: CellEdit = { value: rawValue, isDirty: true, validation };
      cellEditsRef.current = {
        ...cellEditsRef.current,
        [studentId]: {
          ...(cellEditsRef.current[studentId] ?? {}),
          [skillKey]: nextCell,
        },
      };
      setCellEdits((prev) => ({
        ...prev,
        [studentId]: { ...(prev[studentId] ?? {}), [skillKey]: nextCell },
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
      e: KeyboardEvent<HTMLInputElement>,
      rowIndex: number,
      colIndex: number,
    ) => {
      const current: CellCoordinate = { rowIndex, colIndex };
      const handled = handleKeyboardNavigation(
        e,
        current,
        dimsRef.current,
        (coord) => {
          const id = createCellId(
            coord.rowIndex,
            coord.colIndex,
            "cockpit-fln",
          );
          setTimeout(() => inputRefs.current[id]?.focus(), 0);
        },
        () => debouncedSaveRef.current.flush(),
      );
      if (handled) e.preventDefault();
    },
    [],
  );

  const handleBlurFlush = useCallback(
    () => debouncedSaveRef.current.flush(),
    [],
  );
  const flushSave = useCallback(() => debouncedSave.flush(), [debouncedSave]);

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

  return {
    debounceMs: DEBOUNCE_MS,
    studentQuery,
    setStudentQuery,
    showIncompleteOnly,
    setShowIncompleteOnly,
    cellEdits,
    rowSaveStatus,
    saving,
    justSaved,
    saveError,
    allSkills,
    activeSkills,
    classStudents,
    filteredStudents,
    anyDirty,
    enteredCellsCount,
    totalExpectedCells: filteredStudents.length * activeSkills.length,
    registerInputRef,
    handleCellChange,
    handleKeyDown,
    handleBlurFlush,
    flushSave,
  };
}

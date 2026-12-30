import type { ParsedBulkStudent } from "../lib/bulkStudentParser";
import { toBn } from "../lib/numerals";
import { useState, useMemo, useEffect, useRef, lazy, Suspense } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { DEFAULT_CLASSES, DEFAULT_GRADING_SCALE } from "../db/seed";
import { useDbFallbackTimeout } from "../hooks/useDbFallbackTimeout";
import {
  calculateTotal,
  calculateAverage,
  lookupGpaAndGrade,
  calculateResult,
  calculateMeritRank,
  calculateAnnualSummary,
  calculateAnnualMeritRank,
  getStudentTermMarks,
  passThreshold,
  getActiveSubjects,
} from "../lib/calculations";
import { useSearchParams, Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import type {
  AttendanceRecord,
  Student,
  ClassConfig,
  GradingScaleRow,
  TermKey,
} from "../types";
import { CLASS_NAMES } from "../lib/classes";
import { computeStudentAttendanceRate } from "../lib/attendance";
import { exportClassRosterXlsx } from "../lib/rosterExport";
import { sanitizeStudentPhotoUrl } from "../lib/studentPhoto";
import { SCHOOL_ID } from "../lib/schoolScope";
import { parseAndValidateStudentDraft } from "../lib/studentDraft";
import { parseAppSearchParams } from "../lib/lightweightParsers";
import { reportError } from "../lib/errorReporter";
import { resolveVerifiedActor } from "../hooks/useVerifiedActor";
import { useInFlightAction } from "../hooks/useInFlightAction";
import { generateUuidV7 } from "../domain/ids";
import { ConfirmDialog } from "../components/molecules/ConfirmDialog";
import { StudentDocShortcuts } from "../components/molecules/StudentDocShortcuts";
import {
  ConflictError,
  copyTermMarks,
  deleteStudent,
  fillAbsentMarksAsBlank,
  restoreSnapshotById,
  saveMarks,
  saveStudent,
} from "../services";
import { useToast } from "../contexts/ToastContext";
import {
  StudentFormModal,
  emptyForm,
  studentToForm,
  type FormState,
} from "../components/organisms/StudentFormModal";
import {
  UserPlusIcon,
  ReportCardIcon,
  ProgressIcon,
  ArrowRightIcon,
  CopyIcon,
  FilterIcon,
  UndoIcon,
  SaveIcon,
  ClockIcon,
  XCircleIcon,
  EditIcon,
  KeyboardIcon,
  DownloadIcon,
  PrinterIcon,
  StudentAvatar,
} from "../components/atoms";
import "../print.css";

const ExamAdmitSeatModal = lazy(() =>
  import("../components/organisms/ExamAdmitSeatModal").then((m) => ({
    default: m.ExamAdmitSeatModal,
  })),
);
const MeritAndRoomDoorModal = lazy(() =>
  import("../components/organisms/MeritAndRoomDoorModal").then((m) => ({
    default: m.MeritAndRoomDoorModal,
  })),
);
const QuickBulkStudentModal = lazy(
  () => import("../components/organisms/QuickBulkStudentModal"),
);
const ParentMeetingSheetModal = lazy(() =>
  import("../components/organisms/ParentMeetingSheetModal").then((m) => ({
    default: m.ParentMeetingSheetModal,
  })),
);
import {
  handleKeyboardNavigation,
  validateCellValue,
  CellCoordinate,
  SpreadsheetDimensions,
  createCellId,
  setupBeforeUnloadWarning,
} from "../lib/spreadsheet";

const RESULT_STYLE: Record<"Pass" | "Fail" | "Incomplete", string> = {
  Pass: "bg-bd-green-100 dark:bg-emerald-950/60 text-bd-green-800 dark:text-emerald-300 border-bd-green-300 dark:border-emerald-800",
  Fail: "bg-bd-red-100 dark:bg-rose-950/60 text-bd-red-800 dark:text-rose-300 border-bd-red-300 dark:border-rose-800",
  Incomplete:
    "bg-amber-100 dark:bg-amber-950/60 text-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-800 font-bold",
};
const RESULT_LABEL: Record<"Pass" | "Fail" | "Incomplete", string> = {
  Pass: "উত্তীর্ণ",
  Fail: "অনুত্তীর্ণ",
  Incomplete: "অসম্পূর্ণ",
};

const TERM_TABS: {
  k: TermKey | "annual";
  label: string;
  isAnnual?: boolean;
}[] = [
  { k: "term1", label: "১ম প্রান্তিক" },
  { k: "term2", label: "২য় প্রান্তিক" },
  { k: "term3", label: "৩য় প্রান্তিক" },
  { k: "annual", label: "বার্ষিক সমন্বিত সারাংশ", isAnnual: true },
];

function ResultBadge({ result }: { result: "Pass" | "Fail" | "Incomplete" }) {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${RESULT_STYLE[result]}`}
    >
      {RESULT_LABEL[result]}
    </span>
  );
}

const EMPTY_STUDENTS: Student[] = [];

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

export default function ClassRoster() {
  const { profile, actor } = useAuth();
  const verifiedActor = resolveVerifiedActor(actor, profile);
  const { show, showUndo } = useToast();
  const schoolId = profile?.school?.id || profile?.school_id;
  const [params, setParams] = useSearchParams();
  const initialUrlParams = useMemo(
    () => parseAppSearchParams(params),
    // Only parse initial URL params synchronously; sync effect handles external changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [classId, setClassId] = useState(() => initialUrlParams.classId ?? 1);
  const [term, setTerm] = useState<TermKey | "annual">(
    () => initialUrlParams.term ?? "term1",
  );
  const [modal, setModal] = useState<FormState | null>(null);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [editMode, setEditMode] = useState(false);
  const [cellEdits, setCellEdits] = useState<
    Record<string, Record<string, CellEdit>>
  >({});
  const [rowSaveStatus, setRowSaveStatus] = useState<
    Record<string, RowSaveStatus>
  >({});
  const [showIncompleteOnly, setShowIncompleteOnly] = useState(false);
  const [lastSnapshotId, setLastSnapshotId] = useState<number | null>(null);
  const [exportingRoster, setExportingRoster] = useState(false);
  const [showAdmitSeatModal, setShowAdmitSeatModal] = useState(false);
  const [showMeritDoorModal, setShowMeritDoorModal] = useState(false);
  const [showParentMeetingModal, setShowParentMeetingModal] = useState(false);
  const [showBulkAddModal, setShowBulkAddModal] = useState(false);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const focusedCell = useRef<CellCoordinate | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement>>({});
  const programmaticUrl = useRef(false);
  const modalOpIdRef = useRef<string | null>(null);

  useEffect(() => {
    programmaticUrl.current = true;
    setParams({ classId: String(classId), term }, { replace: true });
  }, [classId, term, setParams]);

  useEffect(() => {
    if (programmaticUrl.current) {
      programmaticUrl.current = false;
      return;
    }
    const parsed = parseAppSearchParams(params);
    if (parsed.classId !== undefined && parsed.classId !== classId) {
      setClassId(parsed.classId);
    }
    if (parsed.term !== undefined && parsed.term !== term) {
      setTerm(parsed.term);
    }
  }, [params, classId, term]);

  const dbTimedOut = useDbFallbackTimeout(2500);
  const allClassesRaw = useLiveQuery(
    () => db.classes.orderBy("id").toArray(),
    [],
    [] as ClassConfig[],
  );
  const allClasses =
    allClassesRaw.length > 0
      ? allClassesRaw
      : dbTimedOut
        ? DEFAULT_CLASSES
        : allClassesRaw;
  const classConfigRaw = useLiveQuery(
    () =>
      schoolId
        ? db.classes
            .where("schoolId")
            .equals(schoolId)
            .and((c) => c.id === classId)
            .first()
        : db.classes.get(classId),
    [schoolId, classId],
  );
  const classConfig =
    classConfigRaw ??
    (dbTimedOut
      ? (DEFAULT_CLASSES.find((c) => c.id === classId) ?? DEFAULT_CLASSES[0])
      : undefined);
  const modalClassId = modal?.classId ?? classId;
  const modalClassConfig = useLiveQuery(
    () =>
      schoolId
        ? db.classes
            .where("schoolId")
            .equals(schoolId)
            .and((c) => c.id === modalClassId)
            .first()
        : db.classes.get(modalClassId),
    [schoolId, modalClassId],
  );
  const studentsRaw = useLiveQuery(
    () =>
      schoolId
        ? db.students
            .where("schoolId")
            .equals(schoolId)
            .and((s) => s.classId === classId)
            .toArray()
        : db.students.where("classId").equals(classId).toArray(),
    [schoolId, classId],
  );
  const students = useMemo(
    () => studentsRaw ?? (dbTimedOut ? EMPTY_STUDENTS : undefined),
    [studentsRaw, dbTimedOut],
  );
  const scaleRaw = useLiveQuery(
    () =>
      schoolId
        ? db.gradingScale.where("schoolId").equals(schoolId).toArray()
        : db.gradingScale.toArray(),
    [schoolId],
  );
  const scale =
    scaleRaw && scaleRaw.length > 0
      ? scaleRaw
      : dbTimedOut
        ? DEFAULT_GRADING_SCALE
        : scaleRaw;
  const school = useLiveQuery(() => db.school.get("school"));
  const classAttendanceRecords = useLiveQuery(
    () => db.attendance.where("classId").equals(classId).toArray(),
    [classId],
  );

  const attendanceByStudent = useMemo(() => {
    const map = new Map<string, AttendanceRecord[]>();
    for (const r of classAttendanceRecords ?? []) {
      const arr = map.get(r.studentId);
      if (arr) arr.push(r);
      else map.set(r.studentId, [r]);
    }
    return map;
  }, [classAttendanceRecords]);

  const active = useMemo<{ name: string; fullMarks: number }[]>(() => {
    const cfg = modal ? (modalClassConfig ?? classConfig) : classConfig;
    return cfg ? getActiveSubjects(cfg) : [];
  }, [classConfig, modalClassConfig, modal]);

  const sorted = useMemo(
    () => [...(students ?? [])].sort((a, b) => (a.roll || 0) - (b.roll || 0)),
    [students],
  );

  const filteredStudents = useMemo(() => {
    if (!showIncompleteOnly || term === "annual") return sorted;
    return sorted.filter((s) => {
      const studentMarks = getStudentTermMarks(s, term as TermKey);
      return active.some((sub) => studentMarks[sub.name] == null);
    });
  }, [sorted, showIncompleteOnly, term, active]);

  useEffect(() => {
    const firstClass = allClasses[0];
    if (firstClass && !allClasses.some((c) => c.id === classId)) {
      setClassId(firstClass.id);
    }
  }, [allClasses, classId]);

  const ranks = useMemo(() => {
    if (!classConfig || !students) return {};
    if (term === "annual") return {};
    return calculateMeritRank(students, classConfig, term);
  }, [students, classConfig, term]);

  const annualRanks = useMemo(() => {
    if (!classConfig || !students || !scale || scale.length === 0) return {};
    return calculateAnnualMeritRank(
      students,
      classConfig,
      scale,
      school?.termWeights,
    );
  }, [students, classConfig, scale, school]);

  const threshold = scale && scale.length ? passThreshold(scale) : 33;
  const scaleRows: GradingScaleRow[] = scale ?? [];

  const dims: SpreadsheetDimensions = useMemo(
    () => ({
      rowCount: filteredStudents.length,
      colCount: active.length,
    }),
    [filteredStudents.length, active.length],
  );

  const anyDirty = useMemo(() => {
    return Object.values(cellEdits).some((row) =>
      Object.values(row).some((cell) => cell.isDirty),
    );
  }, [cellEdits]);

  useEffect(() => {
    const cleanup = setupBeforeUnloadWarning(anyDirty);
    return cleanup;
  }, [anyDirty]);

  const nextAvailableRoll = useMemo(() => {
    const maxRoll = sorted.reduce(
      (max, s) => (Number.isFinite(s.roll) && s.roll > max ? s.roll : max),
      0,
    );
    return maxRoll + 1;
  }, [sorted]);

  async function handleBulkAddBatch(rows: ParsedBulkStudent[]) {
    if (!verifiedActor) {
      setBulkError("সংরক্ষণের জন্য লগইন প্রয়োজন");
      return;
    }
    setBulkSaving(true);
    setBulkError(null);
    let added = 0;
    try {
      for (const row of rows) {
        const student: Student = {
          schoolId: verifiedActor.scope.schoolId || SCHOOL_ID,
          id: `${classId}_${row.roll}`,
          classId,
          roll: row.roll,
          name: row.name,
          guardian: row.guardian,
          phone: row.phone,
          gender: row.gender,
          marks: {},
          termMarks: { term1: {}, term2: {}, term3: {} },
        };
        await saveStudent(verifiedActor, student);
        added += 1;
      }
      setShowBulkAddModal(false);
      show(`${toBn(added)} জন নতুন শিক্ষার্থী যোগ হয়েছে ✓`, "success");
    } catch (e) {
      setBulkError(
        e instanceof Error
          ? e.message
          : `${toBn(added)} জন যোগ হওয়ার পর ত্রুটি হয়েছে`,
      );
    } finally {
      setBulkSaving(false);
    }
  }

  function openAdd() {
    modalOpIdRef.current = generateUuidV7();
    setError("");
    setFieldErrors({});
    setModal(emptyForm(classId, active));
  }

  function openEdit(s: Student) {
    modalOpIdRef.current = generateUuidV7();
    setError("");
    setFieldErrors({});
    setModal(studentToForm(s, active, term === "annual" ? "term1" : term));
  }

  const saveStudentAction = useInFlightAction(async () => {
    if (!modal) return;
    setFieldErrors({});
    const targetClassId = modal.classId;
    const allClasses = await db.classes.toArray();
    const targetConfig = allClasses.find((c) => c.id === targetClassId);
    const targetActive = targetConfig
      ? getActiveSubjects(targetConfig)
      : active;
    const classStudents = await db.students
      .where("classId")
      .equals(targetClassId)
      .toArray();

    const draft = parseAndValidateStudentDraft(
      {
        id: modal.id ?? undefined,
        schoolId: targetConfig?.schoolId ?? SCHOOL_ID,
        classId: targetClassId,
        rollRaw: modal.roll,
        name: modal.name,
        attendanceRaw: modal.attendance,
        marksRaw: modal.marks,
      },
      {
        activeSubjects: targetActive,
        classesInSchool: allClasses,
        existingStudentsInClass: classStudents,
      },
    );
    if (!draft.ok) {
      setFieldErrors(draft.fieldErrors);
      setError(draft.errorMessage);
      return;
    }

    const { id, roll: rollNum, attendance, marks } = draft.value;
    const currentTerm: TermKey = term === "annual" ? "term1" : term;
    const existing = await db.students.get(modal.id ?? id);
    const existingTermMarks = existing?.termMarks ?? {
      term1: existing?.marks ?? {},
      term2: {},
      term3: {},
    };
    const updatedTermMarks = {
      ...existingTermMarks,
      [currentTerm]: marks,
    };

    const student: Student = {
      schoolId: existing?.schoolId ?? SCHOOL_ID,
      id,
      classId: targetClassId,
      roll: rollNum,
      name: modal.name.trim(),
      guardian: modal.guardian.trim() || undefined,
      village: modal.village.trim() || undefined,
      attendance,
      marks: currentTerm === "term1" ? marks : (existing?.marks ?? {}),
      termMarks: updatedTermMarks,
      section: modal.section.trim() || undefined,
      gender: (modal.gender as Student["gender"]) || undefined,
      dob: modal.dob.trim() || undefined,
      phone: modal.phone.trim() || undefined,
      bloodGroup: modal.bloodGroup.trim() || undefined,
      religion: modal.religion.trim() || undefined,
      address: modal.address.trim() || undefined,
      group: modal.group.trim() || undefined,
      specialNeeds: modal.specialNeeds || undefined,
      photoUrl: sanitizeStudentPhotoUrl(modal.photoUrl),
    };

    try {
      if (!verifiedActor) {
        setError("সংরক্ষণের জন্য লগইন প্রয়োজন");
        return;
      }
      await saveStudent(verifiedActor, student, {
        previousId: modal.id ?? undefined,
        expectedVersion: modal.version,
        opId: modalOpIdRef.current ?? undefined,
      });
      modalOpIdRef.current = null;
      setModal(null);
      setError("");
      show(
        modal.id
          ? "শিক্ষার্থীর তথ্য হালনাগাদ হয়েছে ✓"
          : "নতুন শিক্ষার্থী যোগ হয়েছে ✓",
        "success",
      );
      if (targetClassId !== classId) setClassId(targetClassId);
    } catch (e) {
      if (e instanceof ConflictError) {
        setError(e.message);
      } else if (e instanceof Error && e.name === "ConstraintError") {
        setError(
          `রোল ${rollNum} ইতিমধ্যে ব্যবহৃত (ক্লাস ${CLASS_NAMES[targetClassId]})`,
        );
      } else {
        setError("সংরক্ষণে সমস্যা হয়েছে");
      }
    }
  });

  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);

  const deleteStudentAction = useInFlightAction(async (s: Student) => {
    if (!verifiedActor) return;
    setDeleteTarget(null);
    const outcome = await deleteStudent(verifiedActor, s.id, {
      expectedVersion: s.version,
      captureUndoSnapshot: true,
      opId: generateUuidV7(),
    });
    const snapId = outcome.snapshotId;
    if (snapId) setLastSnapshotId(snapId);
    if (snapId) {
      showUndo("শিক্ষার্থী মুছে ফেলা হয়েছে", async () => {
        await restoreSnapshotById(verifiedActor, snapId);
        show("মুছে ফেলা শিক্ষার্থী ফিরে আনা হয়েছে", "success");
      });
    } else {
      show("শিক্ষার্থী মুছে ফেলা হয়েছে", "info");
    }
  });

  const handleSave = () => saveStudentAction.run();
  const handleDelete = (s: Student) => setDeleteTarget(s);

  function subjectCell(
    s: { name: string; fullMarks: number },
    mark: number | null,
  ) {
    if (mark == null) return <span className="text-gray-400">—</span>;
    const pct = (mark / s.fullMarks) * 100;
    const low = pct < threshold;
    return (
      <span
        className={
          low ? "text-bd-red-600 dark:text-bd-red-400 font-semibold" : ""
        }
        title={`${pct.toFixed(1)}%`}
      >
        {mark}
      </span>
    );
  }

  function handleCellChange(
    studentId: string,
    subjectName: string,
    rawValue: string,
    fullMarks: number,
  ) {
    const validation = validateCellValue(rawValue, {
      min: 0,
      max: fullMarks,
      allowEmpty: true,
    });

    setCellEdits((prev) => {
      const row = { ...(prev[studentId] ?? {}) };
      row[subjectName] = {
        value: rawValue,
        isDirty: true,
        validation,
      };
      return { ...prev, [studentId]: row };
    });

    setRowSaveStatus((prev) => ({
      ...prev,
      [studentId]: { state: "dirty" },
    }));
  }

  async function saveRowEdits(studentId: string) {
    const student = sorted.find((s) => s.id === studentId);
    if (!student || !classConfig) return;

    const rowEdits = cellEdits[studentId];
    if (!rowEdits || Object.keys(rowEdits).length === 0) return;

    const validEntries = Object.entries(rowEdits).filter(
      ([, edit]) => edit.isDirty && edit.validation.isValid,
    );
    if (validEntries.length === 0) return;

    setRowSaveStatus((prev) => ({
      ...prev,
      [studentId]: { state: "saving" },
    }));

    const currentTerm: TermKey = term === "annual" ? "term1" : term;
    const rawMarks: Record<string, string> = {};
    for (const [subName, edit] of validEntries) {
      rawMarks[subName] = edit.value;
    }

    try {
      if (!verifiedActor) throw new Error("লগইন প্রয়োজন");
      await saveMarks(verifiedActor, {
        studentId: student.id,
        classConfig,
        term: currentTerm,
        rawMarks,
        expectedVersion: student.version,
      });
      setRowSaveStatus((prev) => ({
        ...prev,
        [studentId]: { state: "saved", lastSavedAt: new Date() },
      }));
      setCellEdits((prev) => {
        const next = { ...prev };
        if (next[studentId]) {
          const cleanedRow: Record<string, CellEdit> = {};
          for (const [k, v] of Object.entries(next[studentId])) {
            if (v.validation.isValid) {
              if (v.value.trim() !== "") {
                cleanedRow[k] = { ...v, isDirty: false };
              }
            } else {
              cleanedRow[k] = v;
            }
          }
          next[studentId] = cleanedRow;
        }
        return next;
      });
    } catch (err) {
      setRowSaveStatus((prev) => ({
        ...prev,
        [studentId]: { state: "error", errorMessage: (err as Error).message },
      }));
    }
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
        const subject = active[coord.colIndex];
        if (student && subject) {
          const cellId = createCellId(coord.rowIndex, coord.colIndex, "roster");
          setTimeout(() => {
            inputRefs.current[cellId]?.focus();
          }, 0);
        }
      },
      () => {
        if (focusedCell.current) {
          const student = filteredStudents[focusedCell.current.rowIndex];
          const subject = active[focusedCell.current.colIndex];
          if (student && subject) {
            void saveRowEdits(student.id);
          }
        }
      },
    );
    if (handled) {
      e.preventDefault();
    }
  }

  async function copyFromPreviousTerm() {
    if (
      !verifiedActor ||
      !classConfig ||
      term === "term1" ||
      term === "annual" ||
      !filteredStudents.length
    )
      return;
    const prevTerm: TermKey = term === "term2" ? "term1" : "term2";
    const outcome = await copyTermMarks(verifiedActor, {
      classConfig,
      fromTerm: prevTerm,
      toTerm: term as TermKey,
      studentIds: filteredStudents.map((s) => s.id),
      captureUndoSnapshot: true,
    });
    const snapId = outcome.snapshotId;
    if (snapId) setLastSnapshotId(snapId);
    setCellEdits({});
    setRowSaveStatus({});
    if (snapId) {
      showUndo(
        `${prevTerm === "term1" ? "১ম" : "২য়"} প্রান্তিক থেকে নম্বর কপি করা হয়েছে`,
        async () => {
          await restoreSnapshotById(verifiedActor, snapId);
          setCellEdits({});
          setRowSaveStatus({});
          show("পরিবর্তন ফিরে আনা হয়েছে", "success");
        },
      );
    } else {
      show(
        `${prevTerm === "term1" ? "১ম" : "২য়"} প্রান্তিক থেকে নম্বর কপি করা হয়েছে`,
        "success",
      );
    }
  }

  async function fillAbsentAsBlank() {
    if (
      !verifiedActor ||
      !classConfig ||
      term === "annual" ||
      !filteredStudents.length
    )
      return;
    const outcome = await fillAbsentMarksAsBlank(verifiedActor, {
      classConfig,
      term: term as TermKey,
      studentIds: filteredStudents.map((s) => s.id),
      captureUndoSnapshot: true,
    });
    const snapId = outcome.snapshotId;
    if (snapId) setLastSnapshotId(snapId);
    setCellEdits({});
    setRowSaveStatus({});
    if (snapId) {
      showUndo("অনুপস্থিত/খালি নম্বর সংরক্ষিত", async () => {
        await restoreSnapshotById(verifiedActor, snapId);
        setCellEdits({});
        setRowSaveStatus({});
        show("পরিবর্তন ফিরে আনা হয়েছে", "success");
      });
    } else {
      show("অনুপস্থিত/খালি নম্বর সংরক্ষিত", "success");
    }
  }

  async function handleUndo() {
    if (!lastSnapshotId || !verifiedActor) return;
    try {
      await restoreSnapshotById(verifiedActor, lastSnapshotId);
      show("পরিবর্তন ফিরে আনা হয়েছে", "success");
      setLastSnapshotId(null);
    } catch (err) {
      reportError(err, "ClassRoster.handleUndo");
      show("বাতিল করতে সমস্যা হয়েছে", "error");
    }
  }

  async function handleExportRoster() {
    if (!classConfig || sorted.length === 0) return;
    setExportingRoster(true);
    try {
      await exportClassRosterXlsx({
        school,
        classConfig,
        students: sorted,
      });
      show(
        `${classConfig.name} শ্রেণির শিক্ষার্থী তালিকা ডাউনলোড হয়েছে ✓`,
        "success",
      );
    } catch (err) {
      reportError(err, "ClassRoster.handleExportRoster");
      show("এক্সেল তালিকা তৈরিতে সমস্যা হয়েছে", "error");
    } finally {
      setExportingRoster(false);
    }
  }

  if (!classConfig || !scale || scale.length === 0) {
    return <p className="text-slate-700 font-medium p-4">লোড হচ্ছে…</p>;
  }

  return (
    <>
      <section
        className={`min-w-0 max-w-full space-y-4 ${showAdmitSeatModal || showMeritDoorModal || showParentMeetingModal ? "no-print" : ""}`}
      >
        {/* Royal Emerald-Gold Sovereign Header Card */}
        <div className="rounded-2xl md:rounded-3xl border border-emerald-900/15 dark:border-emerald-700/30 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
          <div
            aria-hidden="true"
            className="h-1.5 w-full bg-gradient-to-r from-bd-green-900 via-amber-500 to-bd-green-900"
          />
          <div className="p-4 sm:p-5 md:p-6 space-y-4">
            <div className="flex flex-col gap-3.5">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-heading font-extrabold text-bd-green-900 dark:text-emerald-200 leading-tight">
                    শ্রেণি তালিকা ও নম্বর ব্যবস্থাপনা
                  </h1>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-bold tabular-nums">
                    {classConfig.name} • {toBn(sorted.length)} জন
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 font-medium">
                  ১ম, ২য়, ৩য় প্রান্তিক নম্বর ও ৩ প্রান্তিকের সমন্বিত বার্ষিক ফলাফল
                </p>
              </div>
              <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    void handleExportRoster();
                  }}
                  disabled={sorted.length === 0 || exportingRoster}
                  className="inline-flex max-w-full items-center justify-center gap-1.5 px-3.5 py-2 min-h-10 rounded-xl text-xs font-heading font-semibold bg-amber-50/80 dark:bg-amber-950/30 border border-amber-500/40 hover:bg-amber-100/80 dark:hover:bg-amber-900/40 text-amber-900 dark:text-amber-200 shadow-xs transition-all whitespace-nowrap disabled:opacity-50"
                >
                  <DownloadIcon size={14} className="shrink-0" />
                  <span>
                    {exportingRoster ? "তৈরি হচ্ছে…" : "তালিকা (.xlsx)"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowAdmitSeatModal(true)}
                  disabled={sorted.length === 0}
                  className="inline-flex max-w-full items-center justify-center gap-1.5 px-3.5 py-2 min-h-10 rounded-xl text-xs font-heading font-semibold bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-bd-green-900 dark:text-emerald-200 shadow-xs transition-all whitespace-nowrap disabled:opacity-50"
                >
                  <PrinterIcon size={14} className="shrink-0" />
                  <span>প্রবেশপত্র ও সিট (A4)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowMeritDoorModal(true)}
                  disabled={sorted.length === 0}
                  className="inline-flex max-w-full items-center justify-center gap-1.5 px-3.5 py-2 min-h-10 rounded-xl text-xs font-heading font-semibold bg-amber-50 dark:bg-amber-950/40 border border-amber-500/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-950 dark:text-amber-200 shadow-xs transition-all whitespace-nowrap disabled:opacity-50"
                >
                  <PrinterIcon size={14} className="shrink-0" />
                  <span>মেধাতালিকা ও কক্ষ শিট</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowParentMeetingModal(true)}
                  disabled={sorted.length === 0}
                  className="inline-flex max-w-full items-center justify-center gap-1.5 px-3.5 py-2 min-h-10 rounded-xl text-xs font-heading font-semibold bg-sky-50 dark:bg-sky-950/40 border border-sky-500/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-sky-950 dark:text-sky-200 shadow-xs transition-all whitespace-nowrap disabled:opacity-50"
                >
                  <PrinterIcon size={14} className="shrink-0" />
                  <span>অভিভাবক সমাবেশ শিট</span>
                </button>
                <Link
                  to={`/app/report-card?classId=${classId}&term=${term}`}
                  className="inline-flex max-w-full items-center justify-center gap-1.5 px-3.5 py-2 min-h-10 rounded-xl text-xs font-heading font-semibold bg-bd-green-800 hover:bg-bd-green-900 text-white shadow-xs transition-all whitespace-nowrap"
                >
                  <ReportCardIcon size={14} className="shrink-0" />
                  <span>সনদপত্র প্রিন্ট দেখুন</span>
                  <ArrowRightIcon size={12} className="shrink-0 opacity-85" />
                </Link>
              </div>
            </div>

            {/* Class & Term Controls */}
            <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-stretch gap-1.5">
                {(allClasses.length ? allClasses : []).map((cls) => (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => {
                      setClassId(cls.id);
                      setModal(null);
                      setError("");
                      setEditMode(false);
                      setCellEdits({});
                      setRowSaveStatus({});
                    }}
                    className={`flex-1 sm:flex-initial min-w-fit max-w-full inline-flex items-center justify-center px-3 sm:px-4 py-2 min-h-10 rounded-xl text-xs sm:text-sm font-heading font-semibold border transition-all whitespace-nowrap ${
                      classId === cls.id ? "tab-active" : "tab-inactive"
                    }`}
                  >
                    {cls.name}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-stretch gap-1 bg-slate-100/90 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200/80 dark:border-slate-700/80 w-full xl:w-fit max-w-full">
                {TERM_TABS.map((t) => (
                  <button
                    key={t.k}
                    type="button"
                    onClick={() => {
                      setTerm(t.k);
                      setEditMode(false);
                      setCellEdits({});
                      setRowSaveStatus({});
                    }}
                    className={`flex-1 xl:flex-initial min-w-fit max-w-full inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-9 rounded-lg text-xs font-heading font-semibold transition-all whitespace-nowrap ${
                      term === t.k
                        ? "bg-bd-green-800 text-white shadow-xs"
                        : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-white/70 dark:hover:bg-slate-700/60"
                    }`}
                  >
                    {t.isAnnual && (
                      <ProgressIcon
                        size={13}
                        className={`shrink-0 ${
                          term === t.k
                            ? "text-amber-300"
                            : "text-emerald-700 dark:text-emerald-300"
                        }`}
                      />
                    )}
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Toolbar */}
        <div className="no-print mb-4 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-3.5 sm:p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 font-medium flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                মোট শিক্ষার্থী:{" "}
                <b className="text-slate-900 dark:text-slate-100 tabular-nums">
                  {toBn(filteredStudents.length)}
                </b>
              </span>
              <span aria-hidden="true" className="text-slate-400">
                |
              </span>
              <span>
                পাসের সীমা:{" "}
                <b className="text-slate-900 dark:text-slate-100 tabular-nums">
                  {toBn(threshold)}%
                </b>
              </span>
              <span aria-hidden="true" className="text-slate-400">
                |
              </span>
              <span className="text-bd-green-700 dark:text-emerald-300 font-bold">
                {term === "annual"
                  ? "বার্ষিক ওজন: ৩৪% + ৩৩% + ৩৩%"
                  : `${term === "term1" ? "১ম" : term === "term2" ? "২য়" : "৩য়"} প্রান্তিক`}
              </span>
            </p>
            {anyDirty && (
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 px-2.5 py-1 rounded-md inline-flex items-center gap-1">
                <ClockIcon size={12} /> অসংরক্ষিত পরিবর্তন
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAdd}
              className="basis-full lg:basis-auto lg:flex-initial min-w-fit max-w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs font-semibold shadow-xs transition-all whitespace-nowrap"
            >
              <UserPlusIcon size={14} className="shrink-0" />
              <span>নতুন শিক্ষার্থী</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBulkError(null);
                setShowBulkAddModal(true);
              }}
              className="basis-full lg:basis-auto lg:flex-initial min-w-fit max-w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-bd-green-700/40 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/50 text-bd-green-900 dark:text-emerald-200 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer"
            >
              <span>+ একসাথে একাধিক</span>
            </button>
            {term !== "annual" && (
              <>
                <button
                  type="button"
                  onClick={() => setEditMode(!editMode)}
                  className={`flex-1 lg:flex-initial min-w-fit max-w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg text-xs font-semibold border transition-all whitespace-nowrap ${
                    editMode
                      ? "bg-bd-green-800 text-white border-bd-green-800 shadow-xs"
                      : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                  }`}
                >
                  <EditIcon size={14} className="shrink-0" />
                  <span>{editMode ? "দেখা মোড" : "সম্পাদনা মোড"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void copyFromPreviousTerm()}
                  disabled={term === "term1" || !filteredStudents.length}
                  className="flex-1 lg:flex-initial min-w-fit max-w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold rounded-lg bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60 hover:bg-blue-100 dark:hover:bg-blue-900/40 disabled:opacity-50 disabled:cursor-not-allowed transition-all whitespace-nowrap"
                >
                  <CopyIcon size={14} className="shrink-0" />
                  <span>গত প্রান্তিক থেকে কপি</span>
                </button>
                <button
                  type="button"
                  onClick={() => void fillAbsentAsBlank()}
                  disabled={!filteredStudents.length}
                  className="flex-1 lg:flex-initial min-w-fit max-w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 hover:bg-amber-100 dark:hover:bg-amber-900/40 disabled:opacity-50 disabled:cursor-not-allowed transition-all whitespace-nowrap"
                >
                  <XCircleIcon size={14} className="shrink-0" />
                  <span>অনুপস্থিত = খালি</span>
                </button>
                <label className="flex-1 lg:flex-initial min-w-fit max-w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer transition-all whitespace-nowrap">
                  <FilterIcon size={14} className="shrink-0" />
                  <input
                    type="checkbox"
                    checked={showIncompleteOnly}
                    onChange={(e) => setShowIncompleteOnly(e.target.checked)}
                    className="w-3.5 h-3.5 accent-bd-green-700 shrink-0"
                  />
                  <span>অসম্পূর্ণ শিক্ষার্থী</span>
                </label>
              </>
            )}
            {lastSnapshotId && (
              <button
                type="button"
                onClick={() => void handleUndo()}
                className="basis-full lg:basis-auto lg:flex-initial min-w-fit max-w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-all whitespace-nowrap"
              >
                <UndoIcon size={14} className="shrink-0" />
                <span>বাতিল করুন</span>
              </button>
            )}
          </div>
        </div>

        {filteredStudents.length === 0 ? (
          <div className="glass-card-subtle p-8 text-center border-dashed">
            <p className="text-slate-800 dark:text-slate-200 font-medium">
              এই ক্লাসে এখনও কোনো শিক্ষার্থী যোগ করা হয়নি।
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400 font-medium mt-1">
              ম্যানুয়াল যোগ করুন বা Import পেজ থেকে .xlsx/.csv/.json ইমপোর্ট করুন
            </p>
            <button
              onClick={openAdd}
              className="btn-secondary mt-3 inline-flex items-center gap-1.5"
            >
              <UserPlusIcon size={15} />
              <span>প্রথম শিক্ষার্থী যোগ করুন</span>
            </button>
          </div>
        ) : term === "annual" ? (
          /* Annual Consolidated Summary Table */
          <div
            tabIndex={0}
            role="region"
            aria-label="বার্ষিক সমন্বিত ফলাফল সারসংক্ষেপ টেবিল"
            className="overflow-x-auto rounded-xl border border-bd-green-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 shadow-soft"
          >
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">
                বার্ষিক সমন্বিত ফলাফল সারসংক্ষেপ
              </caption>
              <thead>
                <tr className="bg-gradient-to-r from-bd-green-900 to-bd-green-800 text-white text-xs">
                  <th className="px-3 py-3 text-left font-bold">রোল</th>
                  <th className="px-3 py-3 text-left font-bold">
                    শিক্ষার্থীর নাম
                  </th>
                  <th className="px-3 py-3 text-center">১ম প্রান্তিক %</th>
                  <th className="px-3 py-3 text-center">২য় প্রান্তিক %</th>
                  <th className="px-3 py-3 text-center">৩য় প্রান্তিক %</th>
                  <th className="px-3 py-3 text-center font-bold bg-bd-green-800/80">
                    ওজনযুক্ত গড় %
                  </th>
                  <th className="px-3 py-3 text-center font-bold">মেধাক্রম</th>
                  <th className="px-3 py-3 text-center">GPA</th>
                  <th className="px-3 py-3 text-center">গ্রেড</th>
                  <th className="px-3 py-3 text-center">বার্ষিক ফলাফল</th>
                  <th className="no-print px-3 py-3 text-right">পদক্ষেপ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-slate-800">
                {filteredStudents.map((s) => {
                  const ann = calculateAnnualSummary(
                    s,
                    classConfig as ClassConfig,
                    scaleRows,
                    school?.termWeights,
                  );
                  return (
                    <tr
                      key={s.id}
                      className="hover:bg-bd-green-50/40 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="px-3 py-2.5 font-bold text-gray-900 dark:text-slate-100">
                        {s.roll}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-gray-900 dark:text-slate-100">
                        <div className="flex items-center gap-2">
                          <StudentAvatar
                            name={s.name}
                            photoUrl={s.photoUrl}
                            size="xs"
                          />
                          <span>{s.name}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-center text-gray-700 dark:text-slate-300">
                        {ann.term1Pct != null
                          ? `${ann.term1Pct.toFixed(1)}%`
                          : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-center text-gray-700 dark:text-slate-300">
                        {ann.term2Pct != null
                          ? `${ann.term2Pct.toFixed(1)}%`
                          : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-center text-gray-700 dark:text-slate-300">
                        {ann.term3Pct != null
                          ? `${ann.term3Pct.toFixed(1)}%`
                          : "—"}
                      </td>
                      <td className="px-2 py-2.5 text-center font-bold text-bd-green-900 dark:text-bd-green-300 bg-emerald-50/40 dark:bg-emerald-900/20 tabular-nums">
                        {toBn(ann.weightedAvgPct.toFixed(2))}%
                      </td>
                      <td className="px-2 py-2.5 text-center font-bold text-gray-900 dark:text-slate-100 tabular-nums">
                        {annualRanks[s.id] != null
                          ? toBn(annualRanks[s.id]!)
                          : "—"}
                      </td>
                      <td className="px-2 py-2.5 text-center font-semibold text-gray-800 dark:text-slate-200 tabular-nums">
                        {toBn(ann.gpa.toFixed(2))}
                      </td>
                      <td className="px-3 py-2.5 text-center font-bold text-gray-900 dark:text-slate-100">
                        {ann.grade}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <ResultBadge result={ann.result} />
                      </td>
                      <td className="no-print px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <StudentDocShortcuts
                            classId={s.classId}
                            studentId={s.id}
                            compact
                          />
                          <Link
                            to={`/app/report-card?classId=${classId}&roll=${s.roll}&term=annual`}
                            className="text-xs font-semibold text-bd-green-800 hover:underline"
                          >
                            বার্ষিক সনদ →
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            {/* Desktop table with inline editing */}
            <div
              tabIndex={0}
              role="region"
              aria-label="শ্রেণির সকল শিক্ষার্থীর নম্বর ও ফলাফল টেবিল"
              className="hidden lg:block overflow-x-auto rounded-xl border border-bd-green-100 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 shadow-soft"
            >
              <table className="w-full border-collapse text-xs xl:text-sm">
                <caption className="sr-only">
                  শ্রেণির সকল শিক্ষার্থীর নম্বর ও ফলাফল
                </caption>
                <thead>
                  <tr className="bg-gradient-to-r from-bd-green-800 to-bd-green-700 text-white sticky top-0 z-10">
                    <th className="px-2 py-2 text-left">রোল</th>
                    <th className="px-2 py-2 text-left">নাম</th>
                    <th className="px-2 py-2 text-center">মেধা</th>
                    <th className="px-2 py-2 text-center">উপস্থিতি</th>
                    {active.map((s) => (
                      <th key={s.name} className="px-2 py-2 text-center">
                        {s.name}
                        <span className="block text-micro xl:text-xs font-medium text-emerald-100 tabular-nums">
                          / {toBn(s.fullMarks)}
                        </span>
                      </th>
                    ))}
                    <th className="px-2 py-2 text-center">মোট</th>
                    <th className="px-2 py-2 text-center">গড়%</th>
                    <th className="px-2 py-2 text-center">GPA</th>
                    <th className="px-2 py-2 text-center">গ্রেড</th>
                    <th className="px-2 py-2 text-center">ফলাফল</th>
                    <th className="no-print px-1.5 py-2 whitespace-nowrap">
                      স্ট্যাটাস
                    </th>
                    <th className="no-print sticky right-0 z-20 bg-bd-green-700 px-2 py-2 text-right whitespace-nowrap border-l border-white/15">
                      কার্যক্রম
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStudents.map((s, rowIndex) => {
                    const studentMarks = getStudentTermMarks(
                      s,
                      term as TermKey,
                    );
                    const studentEdits = cellEdits[s.id] ?? {};
                    const rowStatus = rowSaveStatus[s.id] ?? { state: "idle" };
                    const total = calculateTotal(
                      s,
                      classConfig as ClassConfig,
                      term as TermKey,
                    );
                    const avg = calculateAverage(
                      s,
                      classConfig as ClassConfig,
                      term as TermKey,
                    );
                    const { gpa, grade } = lookupGpaAndGrade(avg, scaleRows);
                    const result = calculateResult(
                      s,
                      classConfig as ClassConfig,
                      scaleRows,
                      term as TermKey,
                    );

                    return (
                      <tr
                        key={s.id}
                        className={`border-t border-bd-green-100 dark:border-slate-700 hover:bg-bd-green-50/40 dark:hover:bg-slate-800/50 transition-colors duration-150 ${
                          rowStatus.state === "error"
                            ? "bg-rose-50 dark:bg-rose-950/40"
                            : ""
                        }`}
                      >
                        <td className="px-2 py-2 font-medium tabular-nums">
                          {toBn(s.roll)}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <StudentAvatar
                              name={s.name}
                              photoUrl={s.photoUrl}
                              size="xs"
                            />
                            <span>{s.name}</span>
                          </div>
                        </td>
                        <td className="px-2 py-2 text-center tabular-nums">
                          {ranks[s.id] != null ? toBn(ranks[s.id]!) : "—"}
                        </td>
                        <td className="px-3 py-2 text-center text-xs font-semibold tabular-nums">
                          {(() => {
                            const att = computeStudentAttendanceRate(
                              s,
                              attendanceByStudent.get(s.id),
                            );
                            return att.pct != null ? (
                              <span
                                className={
                                  att.pct >= 90
                                    ? "text-emerald-700 dark:text-emerald-300"
                                    : att.pct >= 75
                                      ? "text-amber-700 dark:text-amber-300"
                                      : "text-rose-700 dark:text-rose-300"
                                }
                              >
                                {toBn(att.pct)}%
                                {att.totalDays > 0
                                  ? ` (${toBn(att.presentDays)}/${toBn(att.totalDays)})`
                                  : ""}
                              </span>
                            ) : (
                              "—"
                            );
                          })()}
                        </td>
                        {active.map((sub, colIndex) => {
                          const edit = studentEdits[sub.name];
                          const rawValue = edit?.value ?? "";
                          const validation = edit?.validation ?? {
                            isValid: true,
                            severity: "info",
                          };
                          const displayValue =
                            edit != null
                              ? rawValue
                              : (studentMarks[sub.name] ?? "");
                          const cellId = createCellId(
                            rowIndex,
                            colIndex,
                            "roster",
                          );
                          return (
                            <td
                              key={sub.name}
                              className="px-3 py-2 text-center relative"
                            >
                              {editMode ? (
                                <input
                                  ref={(el) => {
                                    if (el) inputRefs.current[cellId] = el;
                                  }}
                                  type="text"
                                  inputMode="decimal"
                                  value={displayValue}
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
                                  onBlur={() => void saveRowEdits(s.id)}
                                  onFocus={() => {
                                    focusedCell.current = {
                                      rowIndex,
                                      colIndex,
                                    };
                                  }}
                                  className={`w-[70px] mx-auto px-1.5 py-1 text-xs text-center rounded border focus:border-bd-green-600 focus:ring-1 focus:ring-bd-green-600 outline-none transition-colors ${
                                    validation.severity === "error"
                                      ? "border-rose-400 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200"
                                      : validation.severity === "warning"
                                        ? "border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200"
                                        : rawValue !== "" && edit?.isDirty
                                          ? "border-bd-green-400 dark:border-emerald-700 bg-bd-green-50 dark:bg-emerald-950/60 text-bd-green-900 dark:text-emerald-200"
                                          : "border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-gray-900 dark:text-slate-100"
                                  }`}
                                  aria-label={`${s.name} — ${sub.name}`}
                                  aria-invalid={validation.severity === "error"}
                                />
                              ) : (
                                subjectCell(sub, studentMarks[sub.name] ?? null)
                              )}
                              {validation.severity !== "info" && editMode && (
                                <div
                                  className={`absolute bottom-full left-1/2 -translate-x-1/2 mb-1 text-micro whitespace-nowrap ${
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
                        })}
                        <td className="px-1.5 py-2 text-center font-semibold tabular-nums">
                          {toBn(total)}
                        </td>
                        <td className="px-1.5 py-2 text-center tabular-nums">
                          {toBn(avg.toFixed(2))}
                        </td>
                        <td className="px-1.5 py-2 text-center tabular-nums">
                          {toBn(gpa.toFixed(2))}
                        </td>
                        <td className="px-1.5 py-2 text-center font-semibold">
                          {grade}
                        </td>
                        <td className="px-1.5 py-2 text-center">
                          <ResultBadge result={result} />
                        </td>
                        <td className="no-print px-1.5 py-2 text-center">
                          {rowStatus.state !== "idle" && (
                            <div
                              className={`inline-flex items-center gap-1 text-micro font-medium ${
                                rowStatus.state === "saving"
                                  ? "text-blue-600"
                                  : rowStatus.state === "saved"
                                    ? "text-emerald-600"
                                    : rowStatus.state === "dirty"
                                      ? "text-amber-600"
                                      : "text-rose-600"
                              }`}
                              aria-live="polite"
                            >
                              {rowStatus.state === "saving" && (
                                <>
                                  <span className="animate-spin">⟳</span>
                                  সংরক্ষণ হচ্ছে…
                                </>
                              )}
                              {rowStatus.state === "saved" && (
                                <>
                                  <SaveIcon size={10} />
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
                                  <XCircleIcon size={10} /> ত্রুটি
                                </>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="no-print sticky right-0 z-10 bg-white dark:bg-slate-900 px-2 py-2 text-right whitespace-nowrap border-l border-bd-green-100/80 dark:border-slate-700/80 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]">
                          <div className="inline-flex items-center gap-1.5">
                            <StudentDocShortcuts
                              classId={s.classId}
                              studentId={s.id}
                              compact
                            />
                            <button
                              onClick={() => openEdit(s)}
                              className="text-bd-green-700 dark:text-bd-green-400 text-xs font-semibold hover:text-bd-green-900 dark:hover:text-bd-green-300 transition-colors duration-200"
                            >
                              সম্পাদনা
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(s)}
                              disabled={deleteStudentAction.inFlight}
                              className="text-bd-red-600 dark:text-bd-red-400 text-xs font-semibold hover:text-bd-red-800 dark:hover:text-bd-red-300 transition-colors duration-200 disabled:opacity-50"
                            >
                              মুছুন
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="lg:hidden space-y-3">
              {filteredStudents.map((s) => {
                const studentMarks = getStudentTermMarks(s, term as TermKey);
                const total = calculateTotal(
                  s,
                  classConfig as ClassConfig,
                  term as TermKey,
                );
                const avg = calculateAverage(
                  s,
                  classConfig as ClassConfig,
                  term as TermKey,
                );
                const { gpa, grade } = lookupGpaAndGrade(avg, scaleRows);
                const result = calculateResult(
                  s,
                  classConfig as ClassConfig,
                  scaleRows,
                  term as TermKey,
                );
                return (
                  <div
                    key={s.id}
                    className="glass-card p-4 hover:shadow-soft-lg transition-all duration-200"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <StudentAvatar
                          name={s.name}
                          photoUrl={s.photoUrl}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="font-heading font-semibold break-words">
                            রোল {toBn(s.roll)} — {s.name}
                          </div>
                          <div className="text-xs text-slate-700 dark:text-slate-300 font-medium mt-0.5">
                            {(() => {
                              const att = computeStudentAttendanceRate(
                                s,
                                attendanceByStudent.get(s.id),
                              );
                              return (
                                <>
                                  মেধা স্থান:{" "}
                                  {ranks[s.id] != null
                                    ? toBn(ranks[s.id]!)
                                    : "—"}{" "}
                                  | উপস্থিতি:{" "}
                                  {att.pct != null ? `${toBn(att.pct)}%` : "—"}
                                  {att.totalDays > 0
                                    ? ` (${toBn(att.presentDays)}/${toBn(att.totalDays)} দিন)`
                                    : ""}
                                </>
                              );
                            })()}
                          </div>
                        </div>
                      </div>
                      <div className="shrink-0">
                        <ResultBadge result={result} />
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-2 lg:grid-cols-3 gap-2 text-center text-sm">
                      {active.map((sub) => {
                        const m = studentMarks[sub.name] ?? null;
                        const low =
                          m != null && (m / sub.fullMarks) * 100 < threshold;
                        return (
                          <div
                            key={sub.name}
                            className={`rounded-lg border px-1 py-2 ${
                              low
                                ? "border-bd-red-300 dark:border-rose-900/60 bg-bd-red-50 dark:bg-rose-950/40"
                                : "border-bd-green-200 dark:border-slate-700 bg-bd-green-50/30 dark:bg-slate-800"
                            }`}
                          >
                            <div className="text-xs text-slate-700 dark:text-slate-200 font-medium truncate">
                              {sub.name}
                            </div>
                            <div
                              className={`text-base font-heading font-bold ${
                                m == null
                                  ? "text-slate-500 dark:text-slate-400"
                                  : low
                                    ? "text-rose-700 dark:text-rose-300"
                                    : "text-gray-900 dark:text-slate-100"
                              }`}
                            >
                              {m == null ? "—" : toBn(m)}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium">
                      <span>
                        মোট:{" "}
                        <span className="text-bd-green-700 dark:text-bd-green-400 tabular-nums">
                          {toBn(total)}
                        </span>
                      </span>
                      <span>
                        গড়:{" "}
                        <span className="text-bd-green-700 dark:text-bd-green-400 tabular-nums">
                          {toBn(avg.toFixed(2))}%
                        </span>
                      </span>
                      <span>
                        GPA:{" "}
                        <span className="text-bd-green-700 dark:text-bd-green-400 tabular-nums">
                          {toBn(gpa.toFixed(2))}
                        </span>
                      </span>
                      <span>
                        গ্রেড:{" "}
                        <span className="text-bd-green-700 dark:text-bd-green-400">
                          {grade}
                        </span>
                      </span>
                    </div>

                    <div className="no-print mt-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2">
                      <span className="text-micro font-semibold text-slate-600 dark:text-slate-400">
                        দ্রুত সনদ:
                      </span>
                      <StudentDocShortcuts
                        classId={s.classId}
                        studentId={s.id}
                        compact
                      />
                    </div>

                    <div className="no-print mt-2.5 flex gap-2">
                      <button
                        onClick={() => openEdit(s)}
                        className="flex-1 rounded-lg border border-bd-green-700 dark:border-bd-green-500 text-bd-green-700 dark:text-bd-green-400 py-2.5 text-sm font-semibold hover:bg-bd-green-50 dark:hover:bg-bd-green-900/30 transition-all duration-200"
                      >
                        সম্পাদনা
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(s)}
                        disabled={deleteStudentAction.inFlight}
                        className="flex-1 rounded-lg border border-bd-red-300 dark:border-bd-red-500 text-bd-red-700 dark:text-bd-red-400 py-2.5 text-sm font-semibold hover:bg-bd-red-50 dark:hover:bg-bd-red-900/30 transition-all duration-200 disabled:opacity-50"
                      >
                        মুছুন
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Keyboard shortcuts hint */}
        {editMode && term !== "annual" && (
          <div className="mt-3 no-print flex flex-wrap items-center justify-center gap-2 sm:gap-4 text-xs text-gray-500 dark:text-slate-400 bg-gray-50 dark:bg-slate-800 p-2 rounded-xl border border-gray-200 dark:border-slate-700 text-center">
            <KeyboardIcon size={13} className="shrink-0" />
            <span>
              Enter: নিচের সারি • Tab: ডান দিক • তীর কী (Arrow): যেকোনো দিক •
              বাংলা/ইংরেজি সংখ্যা উভয়ই • Esc: বাতিল
            </span>
          </div>
        )}

        {modal && (
          <StudentFormModal
            form={modal}
            setForm={setModal}
            active={active}
            onClose={() => {
              modalOpIdRef.current = null;
              setModal(null);
              setError("");
              setFieldErrors({});
            }}
            onSave={handleSave}
            saving={saveStudentAction.inFlight}
            error={error}
            fieldErrors={fieldErrors}
            classNames={CLASS_NAMES}
          />
        )}
        <ConfirmDialog
          isOpen={deleteTarget !== null}
          title="শিক্ষার্থী মুছে ফেলুন"
          message={
            deleteTarget
              ? `রোল ${deleteTarget.roll} — ${deleteTarget.name} মুছে ফেলবেন?`
              : ""
          }
          detail="এই শিক্ষার্থীর নম্বর, হাজিরা, FLN ও MTR রেকর্ডসহ সব তথ্য মুছে যাবে (Undo দিয়ে পুনরুদ্ধার করা যাবে)।"
          confirmLabel="মুছে ফেলুন"
          isBusy={deleteStudentAction.inFlight}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => {
            if (deleteTarget) void deleteStudentAction.run(deleteTarget);
          }}
        />
      </section>
      {showAdmitSeatModal && (
        <Suspense fallback={null}>
          <ExamAdmitSeatModal
            isOpen={showAdmitSeatModal}
            school={school}
            classConfig={classConfig}
            students={sorted}
            activeTerm={term}
            onClose={() => setShowAdmitSeatModal(false)}
          />
        </Suspense>
      )}
      {showMeritDoorModal && (
        <Suspense fallback={null}>
          <MeritAndRoomDoorModal
            isOpen={showMeritDoorModal}
            school={school}
            classConfig={classConfig}
            students={sorted}
            scale={scaleRows}
            activeTerm={term}
            onClose={() => setShowMeritDoorModal(false)}
          />
        </Suspense>
      )}
      {showBulkAddModal && (
        <Suspense fallback={null}>
          <QuickBulkStudentModal
            isOpen={showBulkAddModal}
            className={classConfig?.name ?? `শ্রেণি ${toBn(classId)}`}
            nextRoll={nextAvailableRoll}
            saving={bulkSaving}
            error={bulkError}
            onClose={() => setShowBulkAddModal(false)}
            onSaveBatch={handleBulkAddBatch}
          />
        </Suspense>
      )}
      {showParentMeetingModal && (
        <Suspense fallback={null}>
          <ParentMeetingSheetModal
            isOpen={showParentMeetingModal}
            school={school}
            classConfig={classConfig}
            students={sorted}
            scale={scaleRows}
            activeTerm={term}
            onClose={() => setShowParentMeetingModal(false)}
          />
        </Suspense>
      )}
    </>
  );
}

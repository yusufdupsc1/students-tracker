import { useState, useMemo, useEffect, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { importXlsxFile, type ValidatedImport } from "../lib/importXlsx";
import { importCsvFile, exportCsv, downloadCsv } from "../lib/importCsv";
import { exportMasterWorkbookXlsx } from "../lib/masterWorkbookExport";
import { toBn } from "../lib/numerals";
import { importJsonFile, exportJsonFile } from "../lib/importJson";
import {
  downloadBackup,
  buildBackup,
  recordLastBackupTime,
} from "../lib/backup";
import {
  encryptBackup,
  decryptBackup,
  validatePasswordStrength,
  type EncryptedBackup,
} from "../lib/encryptedBackup";
import { db } from "../db/schema";
import { parseJsonBoundary } from "../lib/lightweightParsers";
import { reportError } from "../lib/errorReporter";
import { storageStatus, getStorageWarning } from "../lib/persistence";
import { type ImportDiff } from "../lib/importDiff";
import { SCHOOL_ID } from "../lib/schoolScope";
import { parseAndValidateStudentDraft } from "../lib/studentDraft";
import { useVerifiedActor } from "../hooks/useVerifiedActor";
import { useInFlightAction } from "../hooks/useInFlightAction";
import { generateUuidV7 } from "../domain/ids";
import { ConfirmDialog } from "../components/molecules/ConfirmDialog";
import {
  authorizeExportAction,
  exportBackup,
  importRoster,
  loadDemoData,
  restoreBackup,
  restoreSnapshotById,
  saveStudent,
} from "../services";
import { useToast } from "../contexts/ToastContext";
import { getActiveSubjects } from "../lib/calculations";
import {
  StudentFormModal,
  emptyForm,
  type FormState,
} from "../components/organisms/StudentFormModal";
import { CLASS_NAMES } from "../lib/classes";
import { useAuth } from "../contexts/AuthContext";
import type { Student } from "../types";
import { CheckIcon } from "../components/atoms";

export default function Import() {
  const { profile } = useAuth();
  const schoolId = profile?.school?.id || profile?.school_id;

  // Unified file import (xlsx / csv / json)
  const [result, setResult] = useState<ValidatedImport | null>(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [alreadyImportedMsg, setAlreadyImportedMsg] = useState("");
  const [fileType, setFileType] = useState<"xlsx" | "csv" | "json" | "">("");
  const [diff, setDiff] = useState<ImportDiff | null>(null);
  const commitOpIdRef = useRef<string | null>(null);
  const manualAddOpIdRef = useRef<string | null>(null);

  // Encrypted Backup States (Primary & Default)
  const [encExportPassword, setEncExportPassword] = useState("");
  const [encImportPassword, setEncImportPassword] = useState("");
  const [encFile, setEncFile] = useState<File | null>(null);
  const [encError, setEncError] = useState("");
  const [encSuccess, setEncSuccess] = useState("");
  const [encBusy, setEncBusy] = useState(false);

  const encPasswordStrength = useMemo(
    () => validatePasswordStrength(encExportPassword),
    [encExportPassword],
  );

  // Plaintext Export Warning Modal States
  const [pendingExport, setPendingExport] = useState<
    "masterXlsx" | "csv" | "json" | "backup" | null
  >(null);
  const [masterXlsxBusy, setMasterXlsxBusy] = useState(false);
  const [ackWarning, setAckWarning] = useState(false);

  // Unencrypted Backup Restore States
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [backupError, setBackupError] = useState("");
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupDone, setBackupDone] = useState(false);

  const { show } = useToast();
  const verifiedActor = useVerifiedActor();
  const [storage, setStorage] = useState<{
    usage: number;
    quota: number;
    persisted: boolean;
  } | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  // Manual Add Student (independent of import)
  const [addModal, setAddModal] = useState<FormState | null>(null);
  const [addError, setAddError] = useState("");
  const [addClassId, setAddClassId] = useState(1);
  const addClassConfig = useLiveQuery(
    () =>
      schoolId
        ? db.classes
            .where("schoolId")
            .equals(schoolId)
            .and((c) => c.id === addClassId)
            .first()
        : db.classes.get(addClassId),
    [schoolId, addClassId],
  );
  const effectiveAddClassId = addModal?.classId ?? addClassId;
  const modalClassConfig = useLiveQuery(
    () =>
      schoolId
        ? db.classes
            .where("schoolId")
            .equals(schoolId)
            .and((c) => c.id === effectiveAddClassId)
            .first()
        : db.classes.get(effectiveAddClassId),
    [schoolId, effectiveAddClassId],
  );
  const addActive = useMemo(() => {
    const cfg = modalClassConfig ?? addClassConfig;
    return cfg ? getActiveSubjects(cfg) : [];
  }, [modalClassConfig, addClassConfig]);

  const snapshots = useLiveQuery(
    () => db.snapshots.orderBy("createdAt").reverse().toArray(),
    [],
    [] as { id?: number; createdAt: string; reason: string }[],
  );
  const studentCount = useLiveQuery(() => db.students.count(), [], 0);
  const flnPhaseCount = useLiveQuery(() => db.flnPhases.count(), [], 0);
  const mtrRecordCount = useLiveQuery(() => db.mtrRecords.count(), [], 0);
  const snapshotCount = useLiveQuery(() => db.snapshots.count(), [], 0);

  useEffect(() => {
    void storageStatus().then(setStorage);
    void getStorageWarning().then(setStorageWarning);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && pendingExport) {
        setPendingExport(null);
        setAckWarning(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pendingExport]);

  const classCounts = useMemo(() => {
    const m: Record<number, number> = {};
    for (const s of result?.students ?? [])
      m[s.classId] = (m[s.classId] ?? 0) + 1;
    return m;
  }, [result]);

  // Unified file picker: handles .xlsx, .xls, .csv, .json
  async function onPickFile(file: File) {
    setError("");
    setDone(false);
    setAlreadyImportedMsg("");
    commitOpIdRef.current = generateUuidV7();
    setFileName(file.name);
    setResult(null);

    const maxSize = 20 * 1024 * 1024;
    if (file.size > maxSize) {
      setError("ফাইলটি অনেক বড় (২০ MB-এর বেশি)।");
      return;
    }

    const lower = file.name.toLowerCase();
    const isXlsx =
      lower.endsWith(".xlsx") ||
      lower.endsWith(".xls") ||
      file.type.includes("spreadsheet") ||
      file.type.includes("excel");
    const isCsv = lower.endsWith(".csv") || file.type.includes("csv");
    const isJson = lower.endsWith(".json") || file.type.includes("json");

    try {
      let parsed: ValidatedImport | null = null;
      if (isCsv) {
        setFileType("csv");
        parsed = await importCsvFile(file);
      } else if (isJson) {
        setFileType("json");
        parsed = await importJsonFile(file);
      } else if (isXlsx) {
        setFileType("xlsx");
        parsed = await importXlsxFile(file);
      } else {
        try {
          parsed = await importXlsxFile(file);
          setFileType("xlsx");
        } catch (xlsxErr) {
          reportError(xlsxErr, "Import.autoDetectXlsxFallback");
          try {
            parsed = await importCsvFile(file);
            setFileType("csv");
          } catch (csvErr) {
            reportError(csvErr, "Import.autoDetectCsvFallback");
            parsed = await importJsonFile(file);
            setFileType("json");
          }
        }
      }

      if (!parsed) throw new Error("পার্স করা যায়নি");
      if (parsed.students.length === 0) {
        setDiff(null);
        setError("কোনো শিক্ষার্থী পাওয়া যায়নি। ফাইল যাচাই করুন।");
        return;
      }
      setResult(parsed);
      const run = ++diffRunRef.current;
      if (verifiedActor) {
        void importRoster(verifiedActor, parsed, { dryRun: true }).then(
          (preview) => {
            if (diffRunRef.current === run) {
              setDiff(preview.diff);
              if (preview.alreadyImported) {
                setAlreadyImportedMsg(
                  preview.message ??
                    "এই ফাইলটি ইতিমধ্যেই ইমপোর্ট করা হয়েছে — কোনো নতুন পরিবর্তন নেই।",
                );
              }
            }
          },
        );
      }
    } catch (e) {
      setDiff(null);
      const msg = e instanceof Error ? e.message : "ফাইল পড়া যায়নি";
      setError(msg);
    }
  }

  type PendingImportConfirm =
    | { kind: "commit" }
    | { kind: "backup" }
    | { kind: "demo" }
    | { kind: "snapshot"; snapId: number };
  const [pendingConfirm, setPendingConfirm] =
    useState<PendingImportConfirm | null>(null);

  const commitAction = useInFlightAction(async () => {
    if (!result) return;
    setPendingConfirm(null);
    setBusy(true);
    try {
      if (!verifiedActor) throw new Error("লগইন প্রয়োজন");
      const outcome = await importRoster(verifiedActor, result, {
        ...(commitOpIdRef.current ? { opId: commitOpIdRef.current } : {}),
        force: Boolean(alreadyImportedMsg),
      });
      commitOpIdRef.current = null;
      setResult(null);
      setDiff(null);
      setFileName("");
      setFileType("");
      if (outcome.alreadyImported) {
        const msg =
          outcome.message ??
          "এই ফাইলটি ইতিমধ্যেই ইমপোর্ট করা হয়েছে — কোনো নতুন পরিবর্তন নেই।";
        setDone(false);
        setAlreadyImportedMsg(msg);
        show(msg, "info");
      } else {
        setAlreadyImportedMsg("");
        setDone(true);
        show("ইমপোর্ট সফল হয়েছে ✓", "success");
      }
    } catch (err) {
      reportError(err, "Import.commitRoster");
      setError("ডেটা সংরক্ষণে সমস্যা হয়েছে। কোনো পরিবর্তন হয়নি।");
    } finally {
      setBusy(false);
    }
  });

  const diffRunRef = useRef(0);
  async function onEncryptedExport() {
    if (!encExportPassword.trim()) {
      setEncError("দয়া করে একটি পাসওয়ার্ড দিন।");
      return;
    }
    if (encPasswordStrength.score < 2) {
      setEncError(
        "দয়া করে আরও শক্তিশালী পাসওয়ার্ড দিন: " +
          encPasswordStrength.feedback.join(", "),
      );
      return;
    }
    setEncBusy(true);
    setEncError("");
    setEncSuccess("");
    try {
      const data = await buildBackup();
      const json = JSON.stringify(data, null, 2);
      const encrypted = await encryptBackup(json, encExportPassword, {
        schoolName: data.school?.name,
        studentCount: data.students.length,
        classCount: data.classes.length,
      });
      const blob = new Blob([JSON.stringify(encrypted, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `bejkhonda-backup-${new Date().toISOString().slice(0, 10)}.enc.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      recordLastBackupTime();
      setEncSuccess("এনক্রিপ্টেড ব্যাকআপ ডাউনলোড সম্পন্ন হয়েছে ✓");
      setEncExportPassword("");
      show("এনক্রিপ্টেড ব্যাকআপ তৈরি হয়েছে ✓", "success");
    } catch (e) {
      setEncError(
        e instanceof Error
          ? e.message
          : "এনক্রিপ্টেড ব্যাকআপ তৈরি করতে সমস্যা হয়েছে।",
      );
    } finally {
      setEncBusy(false);
    }
  }

  // Encrypted Backup Restore
  const encImportAction = useInFlightAction(async () => {
    if (!encFile) {
      setEncError("দয়া করে একটি এনক্রিপ্টেড .enc.json ব্যাকআপ ফাইল নির্বাচন করুন।");
      return;
    }
    if (!encImportPassword.trim()) {
      setEncError("দয়া করে ডিক্রিপ্ট করার পাসওয়ার্ড দিন।");
      return;
    }
    setEncBusy(true);
    setEncError("");
    setEncSuccess("");
    try {
      const text = await encFile.text();
      const encrypted = parseJsonBoundary(
        text,
        "ফাইলটি সঠিক JSON নয়।",
      ) as EncryptedBackup;
      if (!verifiedActor) throw new Error("লগইন প্রয়োজন");
      const decrypted = await decryptBackup(encrypted, encImportPassword);
      await restoreBackup(verifiedActor, decrypted, {
        captureUndoSnapshot: true,
        opId: generateUuidV7(),
      });
      setEncSuccess("এনক্রিপ্টেড ব্যাকআপ সফলভাবে পুনরুদ্ধার হয়েছে ✓");
      setEncFile(null);
      setEncImportPassword("");
      show("এনক্রিপ্টেড ব্যাকআপ পুনরুদ্ধার হয়েছে ✓", "success");
    } catch (e) {
      setEncError(
        e instanceof Error
          ? e.message
          : "ভুল পাসওয়ার্ড অথবা ফাইলটি ক্ষতিগ্রস্ত (Incorrect password or corrupted file)",
      );
    } finally {
      setEncBusy(false);
    }
  });
  const onEncryptedImport = () => void encImportAction.run();

  // Plaintext Export Triggers with Explicit Warning Modal
  function requestPlainExport(type: "masterXlsx" | "csv" | "json" | "backup") {
    setPendingExport(type);
    setAckWarning(false);
  }

  async function executePlainExport() {
    if (!ackWarning || !pendingExport) return;
    const type = pendingExport;
    setPendingExport(null);
    setAckWarning(false);

    if (type === "masterXlsx") {
      setMasterXlsxBusy(true);
      try {
        await authorizeExportAction(verifiedActor, "student", {
          metadata: { format: "xlsx_master" },
        });
        const data = await buildBackup(verifiedActor?.scope.schoolId);
        const result = await exportMasterWorkbookXlsx({
          school: data.school ?? {
            id: verifiedActor?.scope.schoolId || "school",
            name: "বেজখন্ড সঃ প্রাঃ বিদ্যালয়",
            village: "",
            postOffice: "",
            upazila: "",
            district: "",
            academicYear: "2026",
          },
          classes: data.classes,
          students: data.students,
          gradingScale: data.gradingScale,
          mtrRecords: data.mtrRecords ?? [],
          flnPhases: data.flnPhases ?? [],
        });
        recordLastBackupTime();
        show(
          `মাস্টার এক্সেল তৈরি হয়েছে (${toBn(result.sheetCount)} টি শিট, ${toBn(result.studentCount)} জন শিক্ষার্থী)`,
          "success",
        );
      } catch (err) {
        reportError(err, "Import.exportMasterXlsx");
        setError(
          err instanceof Error ? err.message : "মাস্টার এক্সেল এক্সপোর্ট ব্যর্থ",
        );
      } finally {
        setMasterXlsxBusy(false);
      }
    } else if (type === "csv") {
      try {
        await authorizeExportAction(verifiedActor, "student", {
          metadata: { format: "csv" },
        });
        const csv = await exportCsv();
        downloadCsv(csv);
        show("CSV এক্সপোর্ট সম্পন্ন হয়েছে", "success");
      } catch (e) {
        setError(e instanceof Error ? e.message : "CSV এক্সপোর্ট ব্যর্থ");
      }
    } else if (type === "json") {
      try {
        await authorizeExportAction(verifiedActor, "student", {
          metadata: { format: "json" },
        });
        const data = await buildBackup(verifiedActor?.scope.schoolId);
        exportJsonFile(
          data,
          `bejkhonda-students-${new Date().toISOString().slice(0, 10)}.json`,
        );
        recordLastBackupTime();
        show("JSON এক্সপোর্ট সম্পন্ন হয়েছে", "success");
      } catch (err) {
        reportError(err, "Import.exportJson");
        setError("JSON এক্সপোর্ট ব্যর্থ");
      }
    } else if (type === "backup") {
      try {
        if (verifiedActor) await exportBackup(verifiedActor);
        await downloadBackup();
        show("আন-এনক্রিপ্টেড ব্যাকআপ ডাউনলোড হয়েছে", "success");
      } catch (err) {
        reportError(err, "Import.exportPlainBackup");
        setError("ব্যাকআপ ডাউনলোড ব্যর্থ");
      }
    }
  }

  // Manual Add Student handlers
  function openAdd() {
    manualAddOpIdRef.current = generateUuidV7();
    setAddError("");
    setAddModal(emptyForm(addClassId, addActive));
  }

  const manualAddAction = useInFlightAction(async () => {
    if (!addModal) return;
    const targetClassId = addModal.classId;
    const allClasses = await db.classes.toArray();
    const targetConfig = allClasses.find((c) => c.id === targetClassId);
    const targetActive = targetConfig
      ? getActiveSubjects(targetConfig)
      : addActive;
    const classStudents = await db.students
      .where("classId")
      .equals(targetClassId)
      .toArray();

    const draft = parseAndValidateStudentDraft(
      {
        id: addModal.id ?? undefined,
        schoolId: targetConfig?.schoolId ?? SCHOOL_ID,
        classId: targetClassId,
        rollRaw: addModal.roll,
        name: addModal.name,
        attendanceRaw: addModal.attendance,
        marksRaw: addModal.marks,
      },
      {
        activeSubjects: targetActive,
        classesInSchool: allClasses,
        existingStudentsInClass: classStudents,
      },
    );
    if (!draft.ok) {
      setAddError(draft.errorMessage);
      return;
    }

    const { id, roll: rollNum, attendance, marks } = draft.value;
    const student: Student = {
      schoolId: draft.value.schoolId,
      id,
      classId: targetClassId,
      roll: rollNum,
      name: draft.value.name,
      guardian: addModal.guardian.trim() || undefined,
      village: addModal.village.trim() || undefined,
      attendance,
      marks,
      section: addModal.section.trim() || undefined,
      gender: (addModal.gender as Student["gender"]) || undefined,
      dob: addModal.dob.trim() || undefined,
      phone: addModal.phone.trim() || undefined,
      bloodGroup: addModal.bloodGroup.trim() || undefined,
      religion: addModal.religion.trim() || undefined,
      address: addModal.address.trim() || undefined,
    };
    try {
      if (!verifiedActor) throw new Error("লগইন প্রয়োজন");
      const opId = manualAddOpIdRef.current ?? generateUuidV7();
      manualAddOpIdRef.current = opId;
      await saveStudent(verifiedActor, student, {
        previousId: addModal?.id ?? undefined,
        opId,
      });
      manualAddOpIdRef.current = null;
      setAddModal(null);
      setAddError("");
      show("নতুন শিক্ষার্থী যোগ হয়েছে ✓", "success");
    } catch (e) {
      if (e instanceof Error && e.name === "ConstraintError")
        setAddError(`রোল ${rollNum} ইতিমধ্যে ব্যবহৃত`);
      else setAddError("সংরক্ষণে সমস্যা");
    }
  });
  const handleManualSave = () => void manualAddAction.run();

  const backupAction = useInFlightAction(async () => {
    if (!backupFile) return;
    setPendingConfirm(null);
    setBackupBusy(true);
    setBackupError("");
    try {
      if (!verifiedActor) throw new Error("লগইন প্রয়োজন");
      const text = await backupFile.text();
      await restoreBackup(verifiedActor, text, {
        captureUndoSnapshot: true,
        opId: generateUuidV7(),
      });
      setBackupDone(true);
      setBackupFile(null);
      show("ব্যাকআপ পুনরুদ্ধার হয়েছে ✓", "success");
    } catch (err) {
      reportError(err, "Import.restorePlainBackup");
      setBackupError(
        "ব্যাকআপ ফাইল সঠিক নয় বা পড়া যায়নি। পূর্বের ডেটা অপরিবর্তিত রাখা হয়েছে।",
      );
    } finally {
      setBackupBusy(false);
    }
  });
  const onCommitBackup = () => {
    if (backupFile) setPendingConfirm({ kind: "backup" });
  };

  const demoAction = useInFlightAction(async () => {
    if (!verifiedActor) return;
    setPendingConfirm(null);
    const ok = await loadDemoData(verifiedActor, {
      replace: studentCount > 0,
      opId: generateUuidV7(),
    });
    if (ok) {
      show("নমুনা (Demo) ডেটা লোড হয়েছে ✓", "success");
    }
  });

  const restoreSnapshotAction = useInFlightAction(async (snapId: number) => {
    setPendingConfirm(null);
    try {
      if (!verifiedActor) return;
      await restoreSnapshotById(verifiedActor, snapId, {
        opId: generateUuidV7(),
      });
      show("স্ন্যাপশট পুনরুদ্ধার হয়েছে ✓", "success");
    } catch (err) {
      reportError(err, "Import.restoreSnapshot");
      show("পুনরুদ্ধার ব্যর্থ হয়েছে", "error");
    }
  });

  return (
    <section className="space-y-6">
      <h1 className="text-3xl font-heading font-bold text-bd-green-900">
        ইমপোর্ট ও ব্যাকআপ
      </h1>

      {/* 1. In-App Offline Data Recovery Guide */}
      <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/40 p-5 shadow-xs">
        <div className="flex items-center gap-2 font-heading font-bold text-emerald-950 dark:text-emerald-300 text-base">
          <span>🛡️</span>
          <h2>অফলাইন ডেটা সুরক্ষা ও রিকভারি নির্দেশিকা (Recovery Guide)</h2>
        </div>
        <p className="text-xs sm:text-sm text-emerald-900/80 dark:text-emerald-200/90 mt-1">
          আপনার স্কুলের সমস্ত ডেটা স্থানীয়ভাবে আপনার ব্রাউজারে সংরক্ষিত থাকে। ডিভাইস
          নষ্ট বা ডেটা মুছে যাওয়া এড়াতে এই ৪টি ধাপ অনুসরণ করুন:
        </p>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mt-4 text-xs">
          <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-emerald-100 dark:border-emerald-900/50 shadow-xs">
            <span className="w-5 h-5 rounded-full bg-emerald-700 text-white flex items-center justify-center font-bold text-xs mb-1.5">
              ১
            </span>
            <b className="text-emerald-950 dark:text-emerald-200 block text-xs mb-1">
              নিয়মিত ব্যাকআপ
            </b>
            <span className="text-slate-700 dark:text-slate-300 font-medium">
              প্রতি সপ্তাহ বা নতুন পরীক্ষার পর "এনক্রিপ্টেড ব্যাকআপ" নিন। পাসওয়ার্ড মনে
              রাখুন।
            </span>
          </div>
          <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-emerald-100 dark:border-emerald-900/50 shadow-xs">
            <span className="w-5 h-5 rounded-full bg-emerald-700 text-white flex items-center justify-center font-bold text-xs mb-1.5">
              ২
            </span>
            <b className="text-emerald-950 dark:text-emerald-200 block text-xs mb-1">
              নিরাপদ সংরক্ষণ
            </b>
            <span className="text-slate-700 dark:text-slate-300 font-medium">
              ডাউনলোডকৃত ফাইলটি পেনড্রাইভ, গুগল ড্রাইভ বা অন্য কম্পিউটারে কপি করে
              রাখুন।
            </span>
          </div>
          <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-emerald-100 dark:border-emerald-900/50 shadow-xs">
            <span className="w-5 h-5 rounded-full bg-emerald-700 text-white flex items-center justify-center font-bold text-xs mb-1.5">
              ৩
            </span>
            <b className="text-emerald-950 dark:text-emerald-200 block text-xs mb-1">
              নতুন ডিভাইসে রিকভারি
            </b>
            <span className="text-slate-700 dark:text-slate-300 font-medium">
              নতুন ফোনে বা কম্পিউটারে সাইটটি খুলে একই পাসওয়ার্ড দিয়ে ফাইলটি আপলোড
              করলেই সব ডেটা ফিরবে।
            </span>
          </div>
          <div className="bg-white dark:bg-slate-900 p-3 rounded-xl border border-emerald-100 dark:border-emerald-900/50 shadow-xs">
            <span className="w-5 h-5 rounded-full bg-amber-700 text-white flex items-center justify-center font-bold text-xs mb-1.5">
              ৪
            </span>
            <b className="text-amber-950 dark:text-amber-300 block text-xs mb-1">
              ব্রাউজার ক্যাশ রিসেট
            </b>
            <span className="text-slate-700 dark:text-slate-300 font-medium">
              "Clear Browsing Data" চাপলে স্থানীয় ডেটা সাফ হয়। রিসেটের পূর্বে অবশ্যই
              ব্যাকআপ ডাউনলোড করুন।
            </span>
          </div>
        </div>
      </div>

      {/* 2. Primary / Default Action: Encrypted Backup & Restore (AES-256-GCM) */}
      <div className="glass-card p-6 border-2 border-emerald-500/80 bg-white dark:bg-slate-900 shadow-md relative overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <span className="text-xl">🔐</span>
            <h2 className="text-xl font-heading font-bold text-bd-green-950 dark:text-emerald-300">
              এনক্রিপ্টেড ব্যাকআপ ও পুনরুদ্ধার (AES-256-GCM)
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 font-heading font-bold text-xs">
            <CheckIcon size={12} className="text-emerald-700" />
            <span>ডিফল্ট ও নিরাপদ পদ্ধতি (Recommended)</span>
          </span>
        </div>
        <p className="text-sm text-slate-700 dark:text-slate-300 font-medium mb-5 leading-relaxed">
          আপনার পাসওয়ার্ড ব্যবহার করে সম্পূর্ণ অফলাইনে সামরিক গ্রেড AES-256-GCM
          এনক্রিপশন দিয়ে ব্যাকআপ তৈরি ও পুনরুদ্ধার করুন। সঠিক পাসওয়ার্ড ছাড়া এই ফাইল
          কেউ খুলতে পারবে না।
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Encrypted Export Card */}
          <div className="bg-emerald-50/40 dark:bg-emerald-950/30 p-4 rounded-2xl border border-emerald-200/80 dark:border-emerald-800/50 flex flex-col justify-between">
            <div>
              <h3 className="font-heading font-bold text-emerald-950 dark:text-emerald-200 text-sm mb-1">
                এনক্রিপ্টেড ব্যাকআপ ডাউনলোড
              </h3>
              <p className="text-xs text-slate-700 dark:text-slate-300 font-medium mb-3">
                একটি গোপন পাসওয়ার্ড দিন। ব্যাকআপ ফাইলটি সুরক্ষিত অবস্থায় ডাউনলোড হবে।
              </p>
              <input
                type="password"
                value={encExportPassword}
                onChange={(e) => setEncExportPassword(e.target.value)}
                placeholder="একটি শক্তিশালী পাসওয়ার্ড দিন"
                className="glass-input text-sm w-full font-mono mb-3"
                aria-label="এনক্রিপ্টেড ব্যাকআপ এক্সপোর্ট পাসওয়ার্ড"
              />
              {encExportPassword.trim() && (
                <div className="text-xs mt-1.5">
                  <span className="font-medium">
                    শক্তি: {encPasswordStrength.score}/{encPasswordStrength.max}
                  </span>
                  {encPasswordStrength.feedback.length > 0 && (
                    <ul className="list-disc pl-3 mt-1 text-xs text-amber-700 dark:text-amber-300 font-medium">
                      {encPasswordStrength.feedback.map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
            <button
              onClick={() => void onEncryptedExport()}
              disabled={encBusy || !encExportPassword.trim()}
              className="btn-primary w-full text-sm font-semibold"
            >
              {encBusy ? "এনক্রিপ্ট হচ্ছে…" : "⤓ সুরক্ষিত ব্যাকআপ ডাউনলোড করুন"}
            </button>
          </div>

          {/* Encrypted Restore Card */}
          <div className="bg-emerald-50/40 dark:bg-emerald-950/30 p-4 rounded-2xl border border-emerald-200/80 dark:border-emerald-800/50 flex flex-col justify-between">
            <div>
              <h3 className="font-heading font-bold text-emerald-950 dark:text-emerald-200 text-sm mb-1">
                এনক্রিপ্টেড ব্যাকআপ পুনরুদ্ধার
              </h3>
              <p className="text-xs text-slate-700 dark:text-slate-300 font-medium mb-3">
                পূর্বে ডাউনলোড করা এনক্রিপ্টেড `.enc.json` ফাইল ও পাসওয়ার্ড দিয়ে ডেটা
                পুনরুদ্ধার করুন।
              </p>
              <div className="space-y-2 mb-3">
                <input
                  type="file"
                  accept=".enc.json,.json,application/json"
                  className="block w-full text-xs text-slate-700 dark:text-slate-300 file:mr-2 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-emerald-700 file:text-white hover:file:bg-emerald-800 cursor-pointer"
                  aria-label="এনক্রিপ্টেড ব্যাকআপ .enc.json ফাইল নির্বাচন করুন"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    setEncFile(f ?? null);
                    setEncError("");
                  }}
                />
                <input
                  type="password"
                  value={encImportPassword}
                  onChange={(e) => setEncImportPassword(e.target.value)}
                  placeholder="ব্যাকআপের পাসওয়ার্ড দিন"
                  className="glass-input text-sm w-full font-mono"
                  aria-label="এনক্রিপ্টেড ব্যাকআপ পুনরুদ্ধার পাসওয়ার্ড"
                />
              </div>
            </div>
            <button
              onClick={onEncryptedImport}
              disabled={
                encBusy ||
                encImportAction.inFlight ||
                !encFile ||
                !encImportPassword.trim()
              }
              className="btn-primary w-full text-sm font-semibold"
            >
              {encBusy ? "ডিক্রিপ্ট হচ্ছে…" : "⤒ ডিক্রিপ্ট ও ডেটা পুনরুদ্ধার করুন"}
            </button>
          </div>
        </div>

        {encError && (
          <div className="mt-4 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-sm px-4 py-2.5 font-medium">
            ❌ {encError}
          </div>
        )}
        {encSuccess && (
          <div className="mt-4 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm px-4 py-2.5 font-medium">
            ✓ {encSuccess}
          </div>
        )}
      </div>

      {/* 3. File Import (.xlsx / .csv / .json) */}
      <div className="glass-card p-6">
        <h2 className="text-lg font-heading font-semibold mb-1 text-bd-green-900">
          ফাইল থেকে ইমপোর্ট — .xlsx / .csv / .json
        </h2>
        <p className="text-sm text-gray-500 mb-4">
          একই ফ্লোতে তিন ফরম্যাট সাপোর্টেড। ফাইল নির্বাচন করুন → প্রিভিউ → প্রতিস্থাপন।
          সব ক্লাস (1-5) সাপোর্টেড।
        </p>

        <div className="flex flex-wrap gap-2 mb-3 text-xs">
          <span className="rounded-full bg-bd-green-50 border border-bd-green-200 px-3 py-1">
            .xlsx — বেজখণ্ড শিট (৫ শিট + Settings)
          </span>
          <span className="rounded-full bg-blue-50 border border-blue-200 px-3 py-1">
            .csv — Class,Roll,Name,Guardian,Village,Attendance,Subject...{" "}
          </span>
          <span className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1">
            .json — ImportResult / Backup JSON / Students array
          </span>
        </div>

        <label className="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-bd-green-300 px-4 py-10 text-center cursor-pointer hover:border-bd-green-500 hover:bg-bd-green-50/30 transition-all duration-200">
          <span className="text-bd-green-700 font-heading font-semibold text-lg">
            ফাইল নির্বাচন করুন
          </span>
          <span className="text-xs text-slate-700 font-medium">
            {fileName ||
              ".xlsx / .csv / .json ফাইল ড্রপ বা ক্লিক করুন (সর্বোচ্চ ১০ MB)"}
          </span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv,.json,application/json,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            aria-label="ইমপোর্ট করার জন্য স্প্রেডশিট বা ডেটা ফাইল নির্বাচন করুন"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onPickFile(f);
            }}
          />
        </label>

        {error && (
          <div className="mt-4 rounded-xl bg-bd-red-50 dark:bg-rose-950/50 border border-bd-red-300 dark:border-rose-800 text-bd-red-700 dark:text-rose-200 text-sm px-4 py-2.5">
            {error}
          </div>
        )}

        {result && (
          <div className="mt-4 rounded-2xl border border-bd-green-200 dark:border-emerald-800/50 bg-bd-green-50/50 dark:bg-emerald-950/30 p-5">
            <div className="text-sm font-heading font-semibold text-bd-green-900 dark:text-emerald-200">
              প্রিভিউ — {fileType.toUpperCase()} {fileName && `(${fileName})`}
            </div>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-bd-green-100 dark:border-slate-700">
                <span className="text-slate-700 dark:text-slate-300 text-xs font-medium block">
                  স্কুল
                </span>
                <b className="text-gray-900 dark:text-slate-100 truncate block">
                  {result.school.name}
                </b>
              </div>
              <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-bd-green-100 dark:border-slate-700">
                <span className="text-slate-700 dark:text-slate-300 text-xs font-medium block">
                  শিক্ষার্থী
                </span>
                <b className="text-gray-900 dark:text-slate-100">
                  {result.students.length} জন
                </b>
              </div>
              <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-bd-green-100 dark:border-slate-700">
                <span className="text-slate-700 dark:text-slate-300 text-xs font-medium block">
                  ক্লাস সংখ্যা
                </span>
                <b className="text-gray-900 dark:text-slate-100">
                  {result.classes.length} টি
                </b>
              </div>
              <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-bd-green-100 dark:border-slate-700">
                <span className="text-slate-700 dark:text-slate-300 text-xs font-medium block">
                  গ্রেড স্কেল
                </span>
                <b className="text-gray-900 dark:text-slate-100">
                  {result.gradingScale.length} সারি
                </b>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {result.classes.map((c) => (
                <span
                  key={c.id}
                  className="rounded-full bg-white dark:bg-slate-900 border border-bd-green-200 dark:border-slate-700 px-3 py-1 text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  {CLASS_NAMES[c.id]}: {classCounts[c.id] ?? 0} •{" "}
                  {c.subjects.length} বিষয়
                </span>
              ))}
              {(result.mtrRecords?.length ?? 0) > 0 && (
                <span className="rounded-full bg-bd-green-50 dark:bg-slate-800 border border-bd-green-200 dark:border-slate-700 px-3 py-1 text-xs font-medium text-bd-green-800 dark:text-bd-green-300">
                  MTR দক্ষতা: {result.mtrRecords?.length} টি
                </span>
              )}
              {(result.flnPhases?.length ?? 0) > 0 && (
                <span className="rounded-full bg-bd-green-50 dark:bg-slate-800 border border-bd-green-200 dark:border-slate-700 px-3 py-1 text-xs font-medium text-bd-green-800 dark:text-bd-green-300">
                  FLN রুব্রিক: {result.flnPhases?.length} টি
                </span>
              )}
            </div>

            {result.issues.length > 0 && (
              <details className="mt-4">
                <summary className="text-sm text-amber-900 dark:text-amber-300 font-bold cursor-pointer hover:text-amber-950 dark:hover:text-amber-200 transition-colors duration-200">
                  {result.issues.length} টি সতর্কতা বা ডুপ্লিকেট নোটিশ (দেখুন)
                </summary>
                <ul className="mt-2 list-disc pl-5 text-xs text-slate-700 dark:text-slate-300 font-medium space-y-1 max-h-40 overflow-y-auto">
                  {result.issues.map((iss, i) => (
                    <li key={i}>{iss}</li>
                  ))}
                </ul>
              </details>
            )}

            {diff && (
              <div className="mt-4 rounded-xl border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/30 p-4">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-amber-700 dark:text-amber-300">📋</span>
                  <h3 className="font-heading font-bold text-amber-900 dark:text-amber-200 text-sm">
                    ইমপোর্ট পার্থক্য সারಾಂশ (Diff Preview)
                  </h3>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm mb-3">
                  <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-amber-100 dark:border-slate-700">
                    <span className="text-slate-700 dark:text-slate-300 text-xs font-medium block">
                      প্রভাবিত ক্লাস
                    </span>
                    <b className="text-gray-900 dark:text-slate-100 block">
                      {diff.classesAffected
                        .map((c) => CLASS_NAMES[c] || `ক্লাস ${c}`)
                        .join("、")}
                    </b>
                  </div>
                  <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-amber-100 dark:border-slate-700">
                    <span className="text-slate-700 dark:text-slate-300 text-xs font-medium block">
                      নতুন শিক্ষার্থী
                    </span>
                    <b className="text-bd-green-700 dark:text-emerald-400 block">
                      {diff.added.length} জন
                    </b>
                  </div>
                  <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-amber-100 dark:border-slate-700">
                    <span className="text-slate-700 dark:text-slate-300 text-xs font-medium block">
                      আপডেট হবে
                    </span>
                    <b className="text-blue-700 dark:text-blue-400 block">
                      {diff.updated.length} জন
                    </b>
                  </div>
                  <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-amber-100 dark:border-slate-700">
                    <span className="text-slate-700 dark:text-slate-300 text-xs font-medium block">
                      অপরিবর্তিত / বাদ
                    </span>
                    <b className="text-gray-900 dark:text-slate-100 block">
                      {diff.unchanged} / {diff.skipped}
                    </b>
                  </div>
                </div>
                {diff.duplicateRollWarnings.length > 0 && (
                  <div className="mb-3">
                    <p className="text-xs text-amber-800 dark:text-amber-200 font-medium mb-1">
                      ডুপ্লিকেট রোল সতর্কতা
                    </p>
                    <ul className="list-disc pl-4 text-xs text-amber-700 dark:text-amber-300 font-medium space-y-1">
                      {diff.duplicateRollWarnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                  লিখন করার পূর্বে স্বয়ংক্রিয়ভাবে একটি পূর্বাবস্থা স্ন্যাপশট (Undo
                  Snapshot) নেওয়া হবে — পরবর্তীতে যেকোনো সময় "স্ন্যাপশট (Undo)"
                  থেকে ফিরে আসা যাবে।
                </p>
              </div>
            )}

            <button
              onClick={() => setPendingConfirm({ kind: "commit" })}
              disabled={busy || commitAction.inFlight}
              className="btn-primary mt-4 w-full"
            >
              {busy || commitAction.inFlight
                ? "সংরক্ষণ হচ্ছে…"
                : `সব ডেটা প্রতিস্থাপন করুন (${fileType.toUpperCase()})`}
            </button>
            <p className="mt-2 text-xs text-slate-700 font-medium text-center">
              ইমপোর্টের পূর্বে স্বয়ংক্রিয় স্ন্যাপশট নেওয়া হয় — যেকোনো সময় Undo করা
              যাবে।
            </p>
          </div>
        )}

        {alreadyImportedMsg && (
          <div className="mt-4 rounded-xl bg-sky-50 border border-sky-300 text-sky-900 text-sm px-4 py-2.5 font-medium">
            {alreadyImportedMsg}
          </div>
        )}

        {done && (
          <div className="mt-4 rounded-xl bg-bd-green-50 border border-bd-green-300 text-bd-green-800 text-sm px-4 py-2.5 font-medium">
            ফাইল থেকে ডেটা সফলভাবে ইমপোর্ট হয়েছে — সব ক্লাসে (1-5) প্রযোজ্য।
          </div>
        )}

        <div className="mt-5 pt-4 border-t border-bd-green-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs sm:text-sm font-semibold text-gray-900 dark:text-slate-100">
              পরীক্ষামূলক নমুনা (Demo) ডেটা
            </h3>
            <p className="text-xs text-slate-700 dark:text-slate-300 font-medium">
              অ্যাপের সব ফিচার যাচাই করতে কাল্পনিক (Synthetic) নমুনা শিক্ষার্থী লোড
              করুন
            </p>
          </div>
          <button
            type="button"
            disabled={demoAction.inFlight}
            onClick={() => {
              if (studentCount > 0) setPendingConfirm({ kind: "demo" });
              else void demoAction.run();
            }}
            className="shrink-0 rounded-xl border border-bd-green-700 dark:border-emerald-500 bg-white dark:bg-slate-800 text-bd-green-800 dark:text-emerald-300 px-4 py-2 text-xs sm:text-sm font-semibold hover:bg-bd-green-50 dark:hover:bg-emerald-950/40 transition-colors disabled:opacity-50"
          >
            {demoAction.inFlight ? "লোড হচ্ছে…" : "নমুনা (Demo) ডেটা লোড করুন"}
          </button>
        </div>
      </div>

      {/* 4. Plaintext / Unencrypted Exports (Privacy Warning Required) */}
      <div className="glass-card p-6 border border-amber-200 bg-amber-50/20">
        <div className="flex items-center gap-2 mb-2">
          <span className="text-amber-700 text-lg">⚠️</span>
          <h2 className="text-lg font-heading font-semibold text-amber-950">
            সাধারণ ফাইল এক্সপোর্ট (সংবেদনশীল ডেটা — পাসওয়ার্ডবিহীন)
          </h2>
        </div>
        <p className="text-xs sm:text-sm text-slate-700 font-medium mb-4">
          এই ফাইলগুলোতে শিক্ষার্থীদের রোল, নাম, উপস্থিতির হার এবং পরীক্ষার নম্বর
          সাধারণ টেক্সটে (Plaintext) থাকে। শুধুমাত্র প্রিন্ট বা বিশেষ অফিসিয়াল
          প্রসেসিংয়ের জন্য ব্যবহার করুন।
        </p>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={masterXlsxBusy}
            onClick={() => requestPlainExport("masterXlsx")}
            className="min-h-[44px] rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white px-4 py-2.5 text-xs sm:text-sm font-heading font-semibold transition-colors shadow-xs disabled:opacity-60 cursor-pointer"
          >
            {masterXlsxBusy
              ? "মাস্টার এক্সেল তৈরি হচ্ছে…"
              : "সম্পূর্ণ স্কুল মাস্টার এক্সেল (.xlsx)"}
          </button>
          <button
            onClick={() => requestPlainExport("csv")}
            className="rounded-xl border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-800 text-blue-900 dark:text-blue-200 px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-blue-50 dark:hover:bg-slate-700 transition-colors shadow-xs"
          >
            CSV এক্সপোর্ট (Plain)
          </button>
          <button
            onClick={() => requestPlainExport("json")}
            className="rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-800 text-amber-900 dark:text-amber-200 px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-amber-50 dark:hover:bg-slate-700 transition-colors shadow-xs"
          >
            JSON এক্সপোর্ট (Plain)
          </button>
          <button
            onClick={() => requestPlainExport("backup")}
            className="rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors shadow-xs"
          >
            আন-এনক্রিপ্টেড ব্যাকআপ (.json)
          </button>
        </div>

        {/* Restore from unencrypted legacy backup */}
        <div className="mt-5 pt-4 border-t border-amber-200/60 dark:border-amber-900/60 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs sm:text-sm font-semibold text-gray-900 dark:text-slate-100">
              আন-এনক্রিপ্টেড ব্যাকআপ থেকে পুনরুদ্ধার
            </h3>
            <span className="text-xs text-slate-700 dark:text-slate-300 font-medium">
              পূর্বের কোনো পাসওয়ার্ডবিহীন .json ফাইল থেকে ডেটা রিস্টোর করুন
            </span>
          </div>
          <label className="rounded-xl border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2 text-xs sm:text-sm text-slate-800 dark:text-slate-200 cursor-pointer hover:bg-gray-50 dark:hover:bg-slate-700 transition-all font-semibold shadow-xs">
            ফাইল নির্বাচন করুন
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              aria-label="আন-এনক্রিপ্টেড ব্যাকআপ ফাইল নির্বাচন করুন"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f && !f.name.toLowerCase().endsWith(".json")) {
                  setBackupError("দয়া করে একটি .json ব্যাকআপ ফাইল নির্বাচন করুন।");
                  setBackupFile(null);
                  return;
                }
                setBackupFile(f ?? null);
                setBackupDone(false);
                setBackupError("");
              }}
            />
          </label>
        </div>

        {backupFile && (
          <div className="mt-3 flex items-center gap-3 bg-white dark:bg-slate-800 p-3 rounded-xl border border-gray-200 dark:border-slate-700">
            <span className="text-xs sm:text-sm text-gray-700 dark:text-slate-200 font-medium truncate flex-1">
              {backupFile.name}
            </span>
            <button
              onClick={onCommitBackup}
              disabled={backupBusy || backupAction.inFlight}
              className="btn-primary text-xs sm:text-sm py-2 px-4"
            >
              {backupBusy ? "পুনরুদ্ধার…" : "পুনরুদ্ধার নিশ্চিত করুন"}
            </button>
          </div>
        )}
        {backupError && (
          <div className="mt-3 rounded-xl bg-bd-red-50 dark:bg-rose-950/50 border border-bd-red-300 dark:border-rose-800 text-bd-red-700 dark:text-rose-200 text-sm px-4 py-2.5">
            {backupError}
          </div>
        )}
        {backupDone && (
          <div className="mt-3 rounded-xl bg-bd-green-50 border border-bd-green-300 text-bd-green-800 text-sm px-4 py-2.5 font-medium">
            ব্যাকআপ থেকে ডেটা পুনরুদ্ধার করা হয়েছে।
          </div>
        )}
      </div>

      {/* 5. Manual Add Student */}
      <div className="glass-card p-6 border-2 border-bd-green-200">
        <h2 className="text-lg font-heading font-semibold mb-1 text-bd-green-900">
          ম্যানুয়াল — নতুন শিক্ষার্থী যোগ করুন
        </h2>
        <p className="text-sm text-gray-500 mb-4">
          ইমপোর্ট ছাড়াই যেকোনো ক্লাসে (1-5) সরাসরি শিক্ষার্থী যোগ করুন — সব অপশনসহ
          (রোল, নাম, অভিভাবক, গ্রাম, উপস্থিতি, সব বিষয়ের নম্বর)।
        </p>
        <div className="flex flex-wrap gap-3 items-center">
          <select
            value={String(addClassId)}
            onChange={(e) => setAddClassId(Number(e.target.value))}
            className="glass-input max-w-xs"
            aria-label="শ্রেণি নির্বাচন করুন"
          >
            {Array.from({ length: 5 }, (_, i) => i + 1).map((c) => (
              <option key={c} value={c}>
                {CLASS_NAMES[c]} ({c})
              </option>
            ))}
          </select>
          <button onClick={openAdd} className="btn-primary">
            + {CLASS_NAMES[addClassId]} — নতুন শিক্ষার্থী
          </button>
          <span className="text-xs text-slate-700 font-medium">
            বা শ্রেণি তালিকা পেজ থেকেও যোগ করা যায় — একই ফর্ম, একই লজিক
          </span>
        </div>
      </div>

      {/* 6. Storage Durability & Snapshots (Undo) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Storage durability */}
        <div className="glass-card p-6">
          <h2 className="text-lg font-heading font-semibold mb-1 text-bd-green-900">
            স্টোরেজ অবস্থা
          </h2>
          {storage === null ? (
            <p className="text-sm text-slate-700 font-medium">
              স্টোরেজ তথ্য উপলব্ধ নয়।
            </p>
          ) : (
            <div className="text-sm space-y-2 mt-3">
              <div>
                স্থায়ী স্টোরেজ:{" "}
                {storage.persisted ? (
                  <span className="text-bd-green-700 font-semibold inline-flex items-center gap-1">
                    অনুমোদিত (Granted) <CheckIcon size={12} />
                  </span>
                ) : (
                  <span className="text-amber-950 font-bold">
                    সাধারণ (Best-effort — চাপে মুছে যেতে পারে)
                  </span>
                )}
              </div>
              {storageWarning && (
                <p className="text-xs text-amber-950 font-semibold">
                  {storageWarning}
                </p>
              )}
              {storage.quota > 0 && (
                <div className="text-slate-700 font-medium">
                  ব্যবহৃত: {(storage.usage / 1048576).toFixed(2)} MB / মোট{" "}
                  {(storage.quota / 1048576).toFixed(0)} MB
                </div>
              )}
              <div className="text-slate-700 font-medium">
                রেকর্ড: শিক্ষার্থী {studentCount} • ফ্লন ফেজ {flnPhaseCount} • মটর{" "}
                {mtrRecordCount} • স্ন্যাপশট {snapshotCount}
              </div>
            </div>
          )}
        </div>

        {/* Snapshots Undo */}
        <div className="glass-card p-6">
          <h2 className="text-lg font-heading font-semibold mb-1 text-bd-green-900">
            সাম্প্রতিক স্ন্যাপশট (Undo)
          </h2>
          <p className="text-sm text-slate-700 mb-3 font-medium">
            ইমপোর্ট বা ব্যাকআপের আগে স্বয়ংক্রিয়ভাবে স্ন্যাপশট নেওয়া হয়।
          </p>

          {snapshots.length === 0 ? (
            <p className="text-sm text-slate-700 font-medium">
              কোনো স্ন্যাপশট নেই।
            </p>
          ) : (
            <ul className="divide-y divide-bd-green-100 max-h-56 overflow-y-auto">
              {snapshots.map((s) => (
                <li
                  key={s.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-medium text-bd-green-900 truncate">
                      {s.reason}
                    </div>
                    <div className="text-xs text-slate-700 font-medium">
                      {new Date(s.createdAt).toLocaleString("bn-BD")}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={restoreSnapshotAction.inFlight}
                    onClick={() => {
                      const id = s.id!;
                      if (id !== undefined)
                        setPendingConfirm({ kind: "snapshot", snapId: id });
                    }}
                    className="shrink-0 rounded-xl border border-bd-green-700 dark:border-emerald-500 text-bd-green-700 dark:text-emerald-300 px-3 py-1.5 text-xs font-semibold hover:bg-bd-green-50 dark:hover:bg-emerald-950/50 transition-all disabled:opacity-50"
                  >
                    পুনরুদ্ধার
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Explicit Plaintext Privacy Warning Modal */}
      {pendingExport && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="plain-export-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm no-print"
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-md w-full p-6 border border-amber-200 dark:border-amber-800/60">
            <div className="flex items-center gap-2.5 text-amber-700 dark:text-amber-400 pb-3 border-b border-gray-100 dark:border-slate-800">
              <span className="text-2xl">⚠️</span>
              <h3
                id="plain-export-modal-title"
                className="font-heading font-bold text-gray-900 dark:text-slate-100 text-base sm:text-lg"
              >
                সংবেদনশীল ডেটা এক্সপোর্ট সতর্কতা
              </h3>
            </div>

            <div className="mt-4 space-y-3.5 text-xs sm:text-sm text-gray-700 dark:text-slate-300 leading-relaxed">
              <p>
                আপনি পাসওয়ার্ড সুরক্ষা ছাড়া একটি{" "}
                <b>আন-এনক্রিপ্টেড (Plain) {pendingExport.toUpperCase()}</b> ফাইল
                ডাউনলোড করতে যাচ্ছেন।
              </p>
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 p-3 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-medium">
                <b>ঝুঁকি সতর্কতা:</b> এই ফাইলে শিক্ষার্থীদের নাম, রোল, উপস্থিতির হার,
                সকল বিষয়ের প্রাপ্ত নম্বর ও ফলাফল সাধারণ লেখায় থাকবে। অরক্ষিত ডিভাইসে
                এই ফাইল রাখলে শিক্ষার্থীদের ব্যক্তিগত তথ্যের গোপনীয়তা ক্ষুণ্ন হতে পারে।
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                সুপারিশ: নিরাপদ সংরক্ষণের জন্য অনুগ্রহ করে উপরে থাকা{" "}
                <b>এনক্রিপ্টেড ব্যাকআপ</b> ব্যবহার করুন।
              </p>

              <label className="flex items-start gap-2.5 pt-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={ackWarning}
                  onChange={(e) => setAckWarning(e.target.checked)}
                  className="mt-0.5 rounded border-gray-300 text-amber-600 focus:ring-amber-500"
                />
                <span className="text-xs font-medium text-gray-800 dark:text-slate-200">
                  আমি ঝুঁকি বুঝেছি এবং আন-এনক্রিপ্টেড ফাইল ডাউনলোড করতে সম্মতি দিচ্ছি।
                </span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-3 mt-6 pt-3 border-t border-gray-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setPendingExport(null);
                  setAckWarning(false);
                }}
                className="btn-secondary text-xs sm:text-sm py-2 px-4"
              >
                বাতিল করুন
              </button>
              <button
                type="button"
                onClick={() => void executePlainExport()}
                disabled={!ackWarning}
                className={`inline-flex items-center justify-center rounded-xl font-semibold transition-all text-xs sm:text-sm py-2 px-4 min-h-[44px] ${
                  ackWarning
                    ? "bg-amber-600 hover:bg-amber-700 text-white shadow-sm"
                    : "opacity-50 cursor-not-allowed bg-gray-300 dark:bg-slate-700 text-gray-500 dark:text-slate-400"
                }`}
              >
                ডাউনলোড নিশ্চিত করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {addModal && (
        <StudentFormModal
          form={addModal}
          setForm={setAddModal}
          active={addActive}
          onClose={() => {
            manualAddOpIdRef.current = null;
            setAddModal(null);
            setAddError("");
          }}
          onSave={handleManualSave}
          saving={manualAddAction.inFlight}
          error={addError}
          classNames={CLASS_NAMES}
        />
      )}
      <ConfirmDialog
        isOpen={pendingConfirm !== null}
        title={
          pendingConfirm?.kind === "commit"
            ? "ডেটা ইমপোর্ট নিশ্চিত করুন"
            : pendingConfirm?.kind === "backup"
              ? "ব্যাকআপ পুনরুদ্ধার নিশ্চিত করুন"
              : pendingConfirm?.kind === "demo"
                ? "নমুনা ডেটা লোড নিশ্চিত করুন"
                : "স্ন্যাপশট পুনরুদ্ধার নিশ্চিত করুন"
        }
        message={
          pendingConfirm?.kind === "commit" && result
            ? `${fileType === "csv" ? "CSV" : fileType === "json" ? "JSON" : "স্প্রেডশিট"} থেকে ${result.students.length} জন শিক্ষার্থী নিরাপদে ডেটাবেজের সাথে মার্জ করা হবে (ফোন, ছবি, হাজিরা ও অন্যান্য তথ্য সংরক্ষিত থাকবে)। নিশ্চিত?`
            : pendingConfirm?.kind === "backup"
              ? "আন-এনক্রিপ্টেড ব্যাকআপ থেকে সব ডেটা পুনরুদ্ধার করা হবে (বর্তমান ডেটা মুছে যাবে)। চালিয়ে যাবেন?"
              : pendingConfirm?.kind === "demo"
                ? "ইতিমধ্যে শিক্ষার্থী ডেটা রয়েছে। নমুনা ডেটা দিয়ে প্রতিস্থাপন করতে চান? (পূর্বে স্বয়ংক্রিয় স্ন্যাপশট নেওয়া হবে)"
                : "এই স্ন্যাপশট থেকে ডেটা পুনরুদ্ধার করা হবে। চালিয়ে যাবেন?"
        }
        detail={
          pendingConfirm?.kind === "commit" && diff
            ? `পার্থক্য সারসংক্ষেপ: নতুন ${diff.added.length}, আপডেট ${diff.updated.length}, অপরিবর্তিত ${diff.unchanged}, বাদ ${diff.skipped}। লিখন পূর্বে স্বয়ংক্রিয় স্ন্যাপশট নেওয়া হবে।`
            : undefined
        }
        confirmLabel="নিশ্চিত করুন"
        isBusy={
          commitAction.inFlight ||
          backupAction.inFlight ||
          demoAction.inFlight ||
          restoreSnapshotAction.inFlight
        }
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => {
          if (!pendingConfirm) return;
          if (pendingConfirm.kind === "commit") void commitAction.run();
          else if (pendingConfirm.kind === "backup") void backupAction.run();
          else if (pendingConfirm.kind === "demo") void demoAction.run();
          else if (pendingConfirm.kind === "snapshot")
            void restoreSnapshotAction.run(pendingConfirm.snapId);
        }}
      />
    </section>
  );
}

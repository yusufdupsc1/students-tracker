import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import { ConfirmDialog } from "../components/molecules/ConfirmDialog";
import { downloadBackup } from "../lib/backup";
import { toBn } from "../lib/numerals";
import {
  buildRolloverPlan,
  detectNewYearRollover,
  loadPromotionPolicy,
  savePromotionPolicy,
  type PromotionAction,
  type PromotionPolicy,
  type RollAssignmentMode,
} from "../lib/promotionEngine";
import {
  executePromotionBatch,
  hasPromotionUndoSnapshot,
  loadGraduatedArchive,
  loadPromotionHistory,
  rollbackLastPromotionBatch,
  runAutonomousNewYearPromotionIfDue,
  startFreshAcademicYear,
} from "../services/promotionService";

const CLASS_NAMES_BN: Record<number, string> = {
  1: "প্রথম",
  2: "দ্বিতীয়",
  3: "তৃতীয়",
  4: "চতুর্থ",
  5: "পঞ্চম",
};

function actionBadge(action: PromotionAction): { label: string; cls: string } {
  if (action === "promote") {
    return {
      label: "পদোন্নতি (পরবর্তী শ্রেণি)",
      cls: "bg-emerald-100 text-bd-green-950 border-emerald-300",
    };
  }
  if (action === "graduate") {
    return {
      label: "প্রাথমিক সমাপনী (আর্কাইভ)",
      cls: "bg-amber-100 text-amber-950 border-amber-300",
    };
  }
  return {
    label: "একই শ্রেণিতে বহাল",
    cls: "bg-rose-100 text-bd-red-700 border-rose-300",
  };
}

/**
 * Autonomous & Manual Annual Class Promotion Command Center (NCTB 2026 Compliant).
 */
export default function PromotionCenter() {
  const { actor } = useAuth();
  const [banner, setBanner] = useState<{
    text: string;
    tone: "success" | "error";
  } | null>(null);
  const showToast = (text: string, tone: "success" | "error") =>
    setBanner({ text, tone });

  const activeSchoolId = actor?.scope.schoolId ?? "school";
  const school = useLiveQuery(
    () => db.school.get(activeSchoolId),
    [activeSchoolId],
  );
  const studentsRaw = useLiveQuery(
    () =>
      db.students
        .filter((s) => (s.schoolId ?? "school") === activeSchoolId)
        .toArray(),
    [activeSchoolId],
  );
  const classesRaw = useLiveQuery(() => db.classes.toArray(), []);
  const scaleRaw = useLiveQuery(() => db.gradingScale.toArray(), []);
  const attendanceRaw = useLiveQuery(
    () =>
      db.attendance
        .filter((a) => (a.schoolId ?? "school") === activeSchoolId)
        .toArray(),
    [activeSchoolId],
  );
  const students = useMemo(() => studentsRaw ?? [], [studentsRaw]);
  const classes = useMemo(() => classesRaw ?? [], [classesRaw]);
  const scale = useMemo(() => scaleRaw ?? [], [scaleRaw]);
  const attendance = useMemo(() => attendanceRaw ?? [], [attendanceRaw]);

  const [policy, setPolicy] = useState<PromotionPolicy>(() =>
    loadPromotionPolicy(),
  );
  const [overrides, setOverrides] = useState<Record<string, PromotionAction>>(
    {},
  );
  const [classFilter, setClassFilter] = useState<number | "all">("all");
  const [statusFilter, setStatusFilter] = useState<PromotionAction | "all">(
    "all",
  );
  const [advanceYear, setAdvanceYear] = useState(true);
  const [resetMarks, setResetMarks] = useState(true);
  const [freshYearBackup, setFreshYearBackup] = useState(true);
  const [freshYearClearActivity, setFreshYearClearActivity] = useState(true);
  const [freshYearDialogOpen, setFreshYearDialogOpen] = useState(false);
  const [freshYearBusy, setFreshYearBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [confirmExecute, setConfirmExecute] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  // Autonomous New-Year Rollover check on mount (when enabled & calendar year > school.academicYear)
  useEffect(() => {
    let cancelled = false;
    runAutonomousNewYearPromotionIfDue(actor)
      .then((res) => {
        if (cancelled || !res) return;
        setRefreshTick((t) => t + 1);
        showToast(
          `নববর্ষ ${toBn(res.toAcademicYear)} স্বয়ংক্রিয় পদোন্নতি সম্পন্ন: ${toBn(res.promoted)} জন উত্তীর্ণ, ${toBn(res.graduated)} জন সমাপনী।`,
          "success",
        );
      })
      .catch(() => {
        // Silent fallback; admin can run manually
      });
    return () => {
      cancelled = true;
    };
  }, [actor]);

  const rolloverStatus = useMemo(
    () => detectNewYearRollover(school?.academicYear, policy),
    [school?.academicYear, policy],
  );

  const plan = useMemo(
    () =>
      buildRolloverPlan(
        students,
        classes,
        scale,
        attendance,
        policy,
        overrides,
      ),
    [students, classes, scale, attendance, policy, overrides],
  );

  const filteredTransitions = useMemo(() => {
    return plan.transitions.filter((t) => {
      if (classFilter !== "all" && t.evaluation.currentClassId !== classFilter)
        return false;
      if (statusFilter !== "all" && t.selectedAction !== statusFilter)
        return false;
      return true;
    });
  }, [plan.transitions, classFilter, statusFilter]);

  const graduates = useMemo(() => {
    void refreshTick;
    return loadGraduatedArchive();
  }, [refreshTick]);

  const history = useMemo(() => {
    void refreshTick;
    return loadPromotionHistory();
  }, [refreshTick]);

  const canUndo = useMemo(() => {
    void refreshTick;
    return hasPromotionUndoSnapshot();
  }, [refreshTick]);

  function updatePolicy(patch: Partial<PromotionPolicy>) {
    const next: PromotionPolicy = { ...policy, ...patch };
    setPolicy(next);
    savePromotionPolicy(next);
  }

  function setStudentOverride(studentId: string, action: PromotionAction) {
    setOverrides((prev) => ({ ...prev, [studentId]: action }));
  }

  function handleSelectAllVisiblePromote() {
    setOverrides((prev) => {
      const next = { ...prev };
      for (const t of filteredTransitions) {
        next[t.evaluation.studentId] =
          t.evaluation.currentClassId >= 5 ? "graduate" : "promote";
      }
      return next;
    });
  }

  function handleRetainAllVisible() {
    setOverrides((prev) => {
      const next = { ...prev };
      for (const t of filteredTransitions) {
        next[t.evaluation.studentId] = "retain";
      }
      return next;
    });
  }

  function handleResetToAuto() {
    setOverrides({});
  }

  async function handleExecutePromotion() {
    if (plan.counts.total === 0) return;
    setConfirmExecute(false);
    setRunning(true);
    try {
      const res = await executePromotionBatch({
        plan,
        advanceAcademicYear: advanceYear,
        targetAcademicYear: rolloverStatus.nextAcademicYear,
        targetSession: rolloverStatus.nextSession,
        resetMarksForNewYear: resetMarks,
        autonomous: false,
        actor,
      });
      setOverrides({});
      setRefreshTick((t) => t + 1);
      showToast(
        `পদোন্নতি সম্পন্ন! উত্তীর্ণ: ${toBn(res.promoted)} জন • সমাপনী: ${toBn(res.graduated)} জন • বহাল: ${toBn(res.retained)} জন।`,
        "success",
      );
    } catch {
      showToast("পদোন্নতি সম্পন্ন করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।", "error");
    } finally {
      setRunning(false);
    }
  }

  async function handleExecuteFreshStart() {
    setFreshYearBusy(true);
    setBanner(null);
    try {
      if (freshYearBackup) {
        await downloadBackup();
      }
      const res = await startFreshAcademicYear({
        targetAcademicYear: rolloverStatus.nextAcademicYear,
        clearActivityRecords: freshYearClearActivity,
        actor,
      });
      setPolicy(loadPromotionPolicy());
      setFreshYearDialogOpen(false);
      setBanner({
        tone: "success",
        text: `শিক্ষাবর্ষ ${toBn(res.academicYear)} ফ্রেশ স্টার্ট সম্পন্ন! ${toBn(res.studentsReset)} জন শিক্ষার্থীর নম্বর জিরো করা হয়েছে (উপস্থিতি: ${toBn(res.attendanceCleared)}, FLN: ${toBn(res.flnCleared)}, MTR: ${toBn(res.mtrCleared)} রেকর্ড রিসেট)। এখন নতুন ১ম শ্রেণির শিক্ষার্থী যোগ করুন।`,
      });
    } catch (err) {
      setBanner({
        tone: "error",
        text: err instanceof Error ? err.message : "ফ্রেশ স্টার্ট ব্যর্থ হয়েছে",
      });
    } finally {
      setFreshYearBusy(false);
    }
  }

  async function handleUndoLast() {
    setRunning(true);
    try {
      const ok = await rollbackLastPromotionBatch(actor);
      setRefreshTick((t) => t + 1);
      if (ok) {
        showToast("সর্বশেষ পদোন্নতি সফলভাবে পূর্বাবস্থায় ফেরানো হয়েছে।", "success");
      }
    } catch {
      showToast("পূর্বাবস্থায় ফেরানো যায়নি।", "error");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-5 max-w-6xl mx-auto pb-8">
      {banner && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-xs sm:text-sm font-heading font-bold border flex items-center justify-between gap-3 ${
            banner.tone === "success"
              ? "bg-emerald-50 text-bd-green-950 border-bd-green-700/40"
              : "bg-rose-50 text-bd-red-700 border-rose-300"
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs underline shrink-0"
          >
            বন্ধ করুন
          </button>
        </div>
      )}

      {/* Header Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-bd-green-950 via-bd-green-900 to-bd-green-800 text-white p-5 sm:p-6 border border-amber-400/50 shadow-soft-lg">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-white/10 border border-amber-300/50 text-amber-200 text-xs font-heading font-bold">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
              <span>এনসিটিবি ২০২৬ • স্বয়ংক্রিয় ও ম্যানুয়াল পদোন্নতি ইঞ্জিন</span>
            </span>
            <h1 className="text-xl sm:text-2xl font-heading font-extrabold mt-2">
              স্বয়ংক্রিয় শ্রেণি পদোন্নতি ও নতুন শিক্ষাবর্ষ রোলওভার
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/90 mt-1">
              রিপোর্ট কার্ডের ফলাফল অনুযায়ী প্রতি নতুন শিক্ষাবর্ষের শুরুতে স্বয়ংক্রিয়ভাবে
              পরবর্তী শ্রেণিতে পদোন্নতি অথবা ম্যানুয়ালি শিক্ষার্থী নির্বাচন ও পরিবর্তন
              করুন।
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="px-3.5 py-2 rounded-xl bg-white/10 border border-white/20 text-center">
              <div className="text-micro text-emerald-100">বর্তমান শিক্ষাবর্ষ</div>
              <div className="text-base font-heading font-extrabold text-amber-200 tabular-nums">
                {toBn(school?.academicYear || "2026")}
              </div>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-white/10 border border-amber-300/50 text-center">
              <div className="text-micro text-emerald-100">পরবর্তী শিক্ষাবর্ষ</div>
              <div className="text-base font-heading font-extrabold text-white tabular-nums">
                {toBn(rolloverStatus.nextAcademicYear)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* New-Year Fresh Start Card (Keep Manually Edited Students, Reset Marks & Activity to Zero) */}
      <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-300/70 dark:border-emerald-800/70 p-4 sm:p-5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-heading font-extrabold text-bd-green-950 dark:text-emerald-100">
              নতুন শিক্ষাবর্ষ ({toBn(rolloverStatus.nextAcademicYear)}) ফ্রেশ স্টার্ট
              — শিক্ষার্থী অপরিবর্তিত রেখে ফলাফল রিসেট
            </h2>
            <p className="text-xs text-text-secondary">
              আপনি যদি ইতিমধ্যে ম্যানুয়ালি শ্রেণি ও শিক্ষার্থী ঠিক করে থাকেন, তবে কোনো
              অটো-প্রমোশন ছাড়াই শুধু শিক্ষাবর্ষ{" "}
              {toBn(rolloverStatus.nextAcademicYear)} করে সব রিপোর্ট কার্ড, নম্বর,
              উপস্থিতি, FLN ও MTR জিরো থেকে শুরু করুন।
            </p>
          </div>
          <button
            type="button"
            onClick={() => setFreshYearDialogOpen(true)}
            disabled={freshYearBusy}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs sm:text-sm font-heading font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {freshYearBusy
              ? "রিসেট হচ্ছে…"
              : `${toBn(rolloverStatus.nextAcademicYear)} ফ্রেশ স্টার্ট করুন`}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-text-primary">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={freshYearBackup}
              onChange={(e) => setFreshYearBackup(e.target.checked)}
              className="h-4 w-4 accent-bd-green-800 rounded"
            />
            <span>
              আগে {toBn(school?.academicYear || "2026")}-এর সম্পূর্ণ JSON ব্যাকআপ
              ডাউনলোড করুন
            </span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={freshYearClearActivity}
              onChange={(e) => setFreshYearClearActivity(e.target.checked)}
              className="h-4 w-4 accent-bd-green-800 rounded"
            />
            <span>দৈনিক উপস্থিতি, FLN ও MTR রেকর্ডও জিরো থেকে শুরু করুন</span>
          </label>
        </div>
      </div>

      <ConfirmDialog
        isOpen={freshYearDialogOpen}
        title={`শিক্ষাবর্ষ ${toBn(rolloverStatus.nextAcademicYear)} ফ্রেশ স্টার্ট নিশ্চিত করুন`}
        message={`সকল শিক্ষার্থীর তালিকা ও শ্রেণি অপরিবর্তিত থাকবে, তবে সবার নম্বর ও ফলাফল জিরো করা হবে এবং শিক্ষাবর্ষ ${toBn(rolloverStatus.nextAcademicYear)}-এ আপডেট হবে।`}
        detail={
          freshYearBackup
            ? "রিসেটের আগে স্বয়ংক্রিয়ভাবে একটি সম্পূর্ণ JSON ব্যাকআপ ফাইল ডাউনলোড হবে।"
            : "ব্যাকআপ ডাউনলোড বন্ধ আছে — নিশ্চিত হয়ে এগিয়ে যান।"
        }
        confirmLabel="হ্যাঁ, ফ্রেশ স্টার্ট করুন"
        cancelLabel="বাতিল"
        tone="primary"
        isBusy={freshYearBusy}
        onConfirm={() => void handleExecuteFreshStart()}
        onCancel={() => setFreshYearDialogOpen(false)}
      />

      {/* Autonomous Policy Controls */}
      <div className="rounded-2xl bg-surface border border-border p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-heading font-extrabold text-text-primary">
              স্বয়ংক্রিয় পদোন্নতি নীতিমালা (Autonomous Policy)
            </h2>
            <p className="text-xs text-text-secondary">
              নতুন বছর শুরু হলেই রিপোর্ট কার্ডের গড় নম্বরের ভিত্তিতে স্বয়ংক্রিয় পদোন্নতি
              সক্রিয় রাখুন।
            </p>
          </div>
          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-bd-green-950/60 border border-bd-green-700/30">
            <input
              type="checkbox"
              checked={policy.autoPromoteOnNewYear}
              onChange={(e) =>
                updatePolicy({ autoPromoteOnNewYear: e.target.checked })
              }
              className="h-4 w-4 accent-bd-green-800 rounded"
            />
            <span className="text-xs sm:text-sm font-heading font-bold text-bd-green-950 dark:text-emerald-100">
              নববর্ষে স্বয়ংক্রিয় পদোন্নতি চালু
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs sm:text-sm">
          <div className="p-3 rounded-xl bg-surface-raised border border-border">
            <label
              htmlFor="promo-pass-pct"
              className="block font-heading font-bold text-text-secondary text-xs mb-1"
            >
              ন্যূনতম পাশ নম্বর (%) — এনসিটিবি ৪০%
            </label>
            <input
              id="promo-pass-pct"
              type="number"
              min={20}
              max={80}
              value={policy.passThresholdPct}
              onChange={(e) =>
                updatePolicy({
                  passThresholdPct: Math.max(
                    20,
                    Math.min(80, Number(e.target.value) || 40),
                  ),
                })
              }
              className="w-full h-9 px-2.5 rounded-lg border border-border bg-surface text-text-primary font-bold tabular-nums"
            />
          </div>

          <div className="p-3 rounded-xl bg-surface-raised border border-border">
            <label
              htmlFor="promo-roll-mode"
              className="block font-heading font-bold text-text-secondary text-xs mb-1"
            >
              নতুন শ্রেণিতে রোল নম্বর নির্ধারণ
            </label>
            <select
              id="promo-roll-mode"
              value={policy.rollMode}
              onChange={(e) =>
                updatePolicy({
                  rollMode: e.target.value as RollAssignmentMode,
                })
              }
              className="w-full h-9 px-2.5 rounded-lg border border-border bg-surface text-text-primary font-bold"
            >
              <option value="merit">মেধাক্রম অনুযায়ী নতুন রোল (১, ২, ৩...)</option>
              <option value="preserve">পূর্বের রোল নম্বর বজায় রাখুন</option>
            </select>
          </div>

          <label className="p-3 rounded-xl bg-surface-raised border border-border flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={policy.requireAttendance85}
              onChange={(e) =>
                updatePolicy({ requireAttendance85: e.target.checked })
              }
              className="h-4 w-4 accent-bd-green-800 rounded"
            />
            <span className="text-xs font-semibold text-text-primary">
              ন্যূনতম ৮৫% উপস্থিতি বাধ্যতামূলক (এনসিটিবি শর্ত)
            </span>
          </label>

          <label className="p-3 rounded-xl bg-surface-raised border border-border flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={resetMarks}
              onChange={(e) => setResetMarks(e.target.checked)}
              className="h-4 w-4 accent-bd-green-800 rounded"
            />
            <span className="text-xs font-semibold text-text-primary">
              নতুন বছরের জন্য পূর্বের নম্বর রিসেট করুন
            </span>
          </label>
        </div>
      </div>

      {/* KPI Summary Strip + Execution Action Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-surface border border-border p-3.5">
          <div className="text-xs text-text-secondary font-semibold">
            পরবর্তী শ্রেণিতে পদোন্নতি
          </div>
          <div className="text-2xl font-heading font-extrabold text-bd-green-800 dark:text-emerald-400 tabular-nums mt-0.5">
            {toBn(plan.counts.promote)} জন
          </div>
        </div>
        <div className="rounded-xl bg-surface border border-border p-3.5">
          <div className="text-xs text-text-secondary font-semibold">
            পঞ্চম শ্রেণি সমাপনী (আর্কাইভ)
          </div>
          <div className="text-2xl font-heading font-extrabold text-amber-700 dark:text-amber-300 tabular-nums mt-0.5">
            {toBn(plan.counts.graduate)} জন
          </div>
        </div>
        <div className="rounded-xl bg-surface border border-border p-3.5">
          <div className="text-xs text-text-secondary font-semibold">
            একই শ্রেণিতে বহাল
          </div>
          <div className="text-2xl font-heading font-extrabold text-bd-red-700 dark:text-rose-400 tabular-nums mt-0.5">
            {toBn(plan.counts.retain)} জন
          </div>
        </div>
        <div className="rounded-xl bg-surface border border-border p-3.5">
          <div className="text-xs text-text-secondary font-semibold">
            ম্যানুয়াল পরিবর্তন (Override)
          </div>
          <div className="text-2xl font-heading font-extrabold text-text-primary tabular-nums mt-0.5">
            {toBn(plan.counts.manualOverrides)} জন
          </div>
        </div>
      </div>

      {/* Filters & Bulk Controls + Execute Button */}
      <div className="rounded-2xl bg-surface border border-border p-4 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="শ্রেণি ফিল্টার"
              value={classFilter}
              onChange={(e) =>
                setClassFilter(
                  e.target.value === "all" ? "all" : Number(e.target.value),
                )
              }
              className="h-9 px-3 rounded-lg border border-border bg-surface-raised text-text-primary text-xs sm:text-sm font-bold"
            >
              <option value="all">সকল শ্রেণি (১ম–৫ম)</option>
              {[1, 2, 3, 4, 5].map((cid) => (
                <option key={cid} value={cid}>
                  {CLASS_NAMES_BN[cid]} শ্রেণি
                </option>
              ))}
            </select>

            <select
              aria-label="অবস্থা ফিল্টার"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as PromotionAction | "all")
              }
              className="h-9 px-3 rounded-lg border border-border bg-surface-raised text-text-primary text-xs sm:text-sm font-bold"
            >
              <option value="all">সকল অবস্থা</option>
              <option value="promote">পদোন্নতি</option>
              <option value="graduate">সমাপনী</option>
              <option value="retain">বহাল</option>
            </select>

            <button
              type="button"
              onClick={handleSelectAllVisiblePromote}
              className="h-9 px-3 rounded-lg border border-bd-green-700/40 bg-emerald-50 dark:bg-bd-green-950/60 text-bd-green-950 dark:text-emerald-100 text-xs font-heading font-bold hover:opacity-90"
            >
              সবাইকে পদোন্নতি দিন
            </button>
            <button
              type="button"
              onClick={handleRetainAllVisible}
              className="h-9 px-3 rounded-lg border border-border bg-surface-raised text-text-primary text-xs font-heading font-bold hover:opacity-90"
            >
              সবাইকে বহাল রাখুন
            </button>
            {plan.counts.manualOverrides > 0 && (
              <button
                type="button"
                onClick={handleResetToAuto}
                className="h-9 px-3 rounded-lg border border-amber-400/60 bg-amber-50 dark:bg-amber-950/40 text-amber-950 dark:text-amber-100 text-xs font-heading font-bold"
              >
                স্বয়ংক্রিয় সুপারিশে ফিরুন
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={advanceYear}
                onChange={(e) => setAdvanceYear(e.target.checked)}
                className="h-4 w-4 accent-bd-green-800 rounded"
              />
              <span>শিক্ষাবর্ষ → {toBn(rolloverStatus.nextAcademicYear)}</span>
            </label>

            {canUndo && (
              <button
                type="button"
                disabled={running}
                onClick={() => void handleUndoLast()}
                className="h-10 px-3.5 rounded-xl border border-amber-500/60 bg-amber-50 dark:bg-amber-950/50 text-amber-950 dark:text-amber-100 text-xs sm:text-sm font-heading font-bold disabled:opacity-50"
              >
                পূর্বাবস্থায় ফেরান (Undo)
              </button>
            )}

            {confirmExecute ? (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-500/70">
                <span className="text-xs font-heading font-bold text-amber-950 dark:text-amber-100">
                  নিশ্চিত? ({toBn(plan.counts.promote)} উত্তীর্ণ,{" "}
                  {toBn(plan.counts.graduate)} সমাপনী)
                </span>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => void handleExecutePromotion()}
                  className="h-8 px-3 rounded-lg bg-bd-green-900 hover:bg-bd-green-800 text-white text-xs font-heading font-extrabold"
                >
                  হ্যাঁ, কার্যকর করুন
                </button>
                <button
                  type="button"
                  disabled={running}
                  onClick={() => setConfirmExecute(false)}
                  className="h-8 px-2.5 rounded-lg border border-border bg-surface text-text-primary text-xs font-heading font-bold"
                >
                  বাতিল
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={running || plan.counts.total === 0}
                onClick={() => setConfirmExecute(true)}
                className="h-10 px-4 rounded-xl bg-bd-green-900 hover:bg-bd-green-800 text-white text-xs sm:text-sm font-heading font-extrabold shadow-sm border border-amber-400/50 disabled:opacity-50"
              >
                {running
                  ? "প্রক্রিয়াকরণ চলছে..."
                  : `পদোন্নতি কার্যকর করুন (${toBn(plan.counts.promote + plan.counts.graduate)} জন)`}
              </button>
            )}
          </div>
        </div>

        {/* Interactive Per-Student Selection & Override Table */}
        <div className="md:hidden rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-bd-green-200/60 dark:border-emerald-800/50 px-3 py-1 text-micro font-semibold text-bd-green-900 dark:text-emerald-200 text-center">
          ডানে-বামে স্ক্রল করে সব কলাম দেখুন ↔
        </div>
        <div
          tabIndex={0}
          role="region"
          aria-label="শিক্ষার্থী পদোন্নতি ও শ্রেণি রূপান্তর টেবিল"
          className="overflow-x-auto rounded-xl border border-border"
        >
          <table className="w-full min-w-[820px] border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-surface-raised border-b border-border text-text-secondary font-heading font-extrabold text-left">
                <th className="sticky left-0 z-10 bg-surface-raised px-3 py-2.5 w-10 text-center border-r border-border">
                  নির্বাচন
                </th>
                <th className="px-3 py-2.5">শিক্ষার্থী ও শ্রেণি</th>
                <th className="px-3 py-2.5 text-center">বার্ষিক গড় (%)</th>
                <th className="px-3 py-2.5 text-center">এনসিটিবি গ্রেড</th>
                <th className="px-3 py-2.5 text-center">উপস্থিতি</th>
                <th className="px-3 py-2.5">মূল্যায়ন ভিত্তি</th>
                <th className="px-3 py-2.5">সিদ্ধান্ত ও নতুন শ্রেণি/রোল</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredTransitions.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center text-text-secondary font-semibold"
                  >
                    কোনো শিক্ষার্থী পাওয়া যায়নি।
                  </td>
                </tr>
              ) : (
                filteredTransitions.map((t) => {
                  const ev = t.evaluation;
                  const isPromotedOrGrad = t.selectedAction !== "retain";
                  const badge = actionBadge(t.selectedAction);
                  return (
                    <tr
                      key={ev.studentId}
                      className="hover:bg-surface-raised transition-colors"
                    >
                      <td className="sticky left-0 bg-surface px-3 py-2 text-center border-r border-border">
                        <input
                          type="checkbox"
                          aria-label={`${ev.studentName} পদোন্নতি নির্বাচন`}
                          checked={isPromotedOrGrad}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setStudentOverride(
                                ev.studentId,
                                ev.currentClassId >= 5 ? "graduate" : "promote",
                              );
                            } else {
                              setStudentOverride(ev.studentId, "retain");
                            }
                          }}
                          className="h-4 w-4 accent-bd-green-800 rounded cursor-pointer"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-heading font-extrabold text-text-primary">
                          {ev.studentName}
                        </div>
                        <div className="text-xs text-text-secondary tabular-nums">
                          {CLASS_NAMES_BN[ev.currentClassId] ||
                            toBn(ev.currentClassId)}{" "}
                          শ্রেণি • রোল {toBn(ev.currentRoll)}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-center font-bold tabular-nums text-text-primary">
                        {ev.annualPct != null
                          ? `${toBn(ev.annualPct.toFixed(1))}%`
                          : "—"}
                      </td>
                      <td className="px-3 py-2 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center whitespace-nowrap shrink-0 px-2.5 py-0.5 rounded-full text-xs font-extrabold border ${
                            ev.nctbGrade === "D" || ev.nctbGrade === "—"
                              ? "bg-rose-100 text-bd-red-700 border-rose-300"
                              : "bg-emerald-100 text-bd-green-950 border-emerald-300"
                          }`}
                        >
                          {ev.nctbGrade} ({ev.nctbLabelBn})
                        </span>
                      </td>
                      <td className="px-3 py-2 text-center font-semibold tabular-nums text-text-secondary">
                        {ev.attendancePct != null
                          ? `${toBn(ev.attendancePct)}%`
                          : "—"}
                      </td>
                      <td className="px-3 py-2 text-xs text-text-secondary">
                        {ev.reasonsBn.join(" • ")}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-col gap-1">
                          <select
                            aria-label={`${ev.studentName} পদোন্নতির সিদ্ধান্ত`}
                            value={t.selectedAction}
                            onChange={(e) =>
                              setStudentOverride(
                                ev.studentId,
                                e.target.value as PromotionAction,
                              )
                            }
                            className={`h-8 px-2 rounded-lg border text-xs font-heading font-bold ${badge.cls}`}
                          >
                            {ev.currentClassId < 5 ? (
                              <option value="promote">
                                পদোন্নতি →{" "}
                                {CLASS_NAMES_BN[ev.currentClassId + 1]}
                                {t.selectedAction === "promote"
                                  ? ` (রোল ${toBn(t.nextRoll)})`
                                  : ""}
                              </option>
                            ) : (
                              <option value="graduate">
                                প্রাথমিক সমাপনী (আর্কাইভ)
                              </option>
                            )}
                            <option value="retain">
                              একই শ্রেণিতে বহাল (
                              {CLASS_NAMES_BN[ev.currentClassId]}
                              {t.selectedAction === "retain"
                                ? `, রোল ${toBn(t.nextRoll)}`
                                : ""}
                              )
                            </option>
                          </select>
                          {t.isManualOverride && (
                            <span className="text-micro font-bold text-amber-700 dark:text-amber-300">
                              ম্যানুয়াল পরিবর্তন
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Graduated Archive & Rollover Audit History */}
      {(graduates.length > 0 || history.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {graduates.length > 0 && (
            <div className="rounded-2xl bg-surface border border-border p-4 space-y-2">
              <h3 className="text-sm font-heading font-extrabold text-text-primary">
                প্রাথমিক সমাপনী আর্কাইভ ({toBn(graduates.length)} জন)
              </h3>
              <div className="max-h-56 overflow-y-auto divide-y divide-border text-xs">
                {graduates.slice(0, 30).map((g) => (
                  <div
                    key={g.id}
                    className="py-1.5 flex items-center justify-between gap-2"
                  >
                    <div>
                      <b className="text-text-primary">{g.name}</b>{" "}
                      <span className="text-text-secondary">
                        (রোল {toBn(g.roll)} • {toBn(g.graduatedYear)})
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-bd-green-950 font-bold tabular-nums">
                      {g.annualPct != null
                        ? `${toBn(g.annualPct.toFixed(1))}%`
                        : "—"}{" "}
                      • {g.nctbGrade}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {history.length > 0 && (
            <div className="rounded-2xl bg-surface border border-border p-4 space-y-2">
              <h3 className="text-sm font-heading font-extrabold text-text-primary">
                পদোন্নতি ইতিহাস (Audit Log)
              </h3>
              <div className="max-h-56 overflow-y-auto divide-y divide-border text-xs">
                {history.map((h) => (
                  <div
                    key={h.id}
                    className="py-1.5 flex items-center justify-between gap-2"
                  >
                    <div>
                      <b className="text-text-primary">
                        {toBn(h.fromAcademicYear)} → {toBn(h.toAcademicYear)}
                      </b>{" "}
                      <span className="text-text-secondary">
                        ({h.autonomous ? "স্বয়ংক্রিয়" : "ম্যানুয়াল"})
                      </span>
                    </div>
                    <span className="text-text-secondary font-semibold tabular-nums">
                      উত্তীর্ণ {toBn(h.promotedCount)} • সমাপনী{" "}
                      {toBn(h.graduatedCount)} • বহাল {toBn(h.retainedCount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

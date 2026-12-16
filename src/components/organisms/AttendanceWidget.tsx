import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { can, type Actor } from "../../auth/policy";
import { useToast } from "../../contexts/ToastContext";
import { useClassAttendanceRegister } from "../../hooks/useAttendanceData";
import { useOptionalVerifiedActor } from "../../hooks/useVerifiedActor";
import { getTodayIsoDate, summarizeAttendance } from "../../lib/attendance";
import { bnToEn, toBn } from "../../lib/numerals";
import type {
  AttendanceRecord,
  AttendanceStatus,
  ClassConfig,
  Student,
} from "../../types";
import { AttendanceSummaryHeader } from "../molecules/AttendanceSummaryHeader";
import { AttendanceControlBar } from "./AttendanceControlBar";
import { AttendanceStudentRow } from "./AttendanceStudentRow";

type StatusFilter = "all" | "unmarked" | AttendanceStatus;

export interface AttendanceWidgetProps {
  classes: ClassConfig[];
  students: Student[];
  schoolId?: string | undefined;
  fullHeight?: boolean | undefined;
  actor?: Actor | null | undefined;
}

/** Daily class attendance register organism with instant auto-save & live sync. */
export function AttendanceWidget({
  classes,
  students,
  fullHeight = false,
  actor,
}: AttendanceWidgetProps) {
  const { show } = useToast();
  const verifiedActor = useOptionalVerifiedActor(actor);
  const [classId, setClassId] = useState<number>(() => classes[0]?.id ?? 1);
  const [date, setDate] = useState<string>(() => getTodayIsoDate());
  const [draftStatuses, setDraftStatuses] = useState<
    Record<string, AttendanceStatus | undefined>
  >({});
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [savingCount, setSavingCount] = useState(0);
  const [error, setError] = useState("");
  const pendingLocalRef = useRef<Map<string, AttendanceStatus>>(new Map());

  useEffect(() => {
    const first = classes[0];
    if (first && !classes.some((c) => c.id === classId)) setClassId(first.id);
  }, [classes, classId]);

  const classStudents = useMemo(
    () =>
      students
        .filter((s) => s.classId === classId)
        .sort((a, b) => (a.roll || 0) - (b.roll || 0)),
    [students, classId],
  );

  const { savedRecords, classAllRecords, saveDailyAttendance } =
    useClassAttendanceRegister(classId, date);

  const recordsByStudent = useMemo(() => {
    const map = new Map<string, AttendanceRecord[]>();
    for (const r of classAllRecords ?? []) {
      const arr = map.get(r.studentId);
      if (arr) arr.push(r);
      else map.set(r.studentId, [r]);
    }
    return map;
  }, [classAllRecords]);

  useEffect(() => {
    pendingLocalRef.current.clear();
    setDraftStatuses({});
    setError("");
  }, [classId, date]);

  useEffect(() => {
    setSearchQuery("");
  }, [classId]);

  useEffect(() => {
    if (savedRecords === undefined) return;
    const next: Record<string, AttendanceStatus | undefined> = {};
    for (const r of savedRecords) next[r.studentId] = r.status;
    // Preserve any rapid in-flight optimistic clicks so buttons never flash off/on
    for (const [sId, pendingStatus] of pendingLocalRef.current.entries()) {
      if (next[sId] === pendingStatus) {
        pendingLocalRef.current.delete(sId);
      } else {
        next[sId] = pendingStatus;
      }
    }
    setDraftStatuses((prev) => {
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(next);
      if (
        prevKeys.length === nextKeys.length &&
        nextKeys.every((k) => prev[k] === next[k])
      ) {
        return prev;
      }
      return next;
    });
    setError("");
  }, [savedRecords]);

  const summary = useMemo(
    () => summarizeAttendance(classStudents, draftStatuses),
    [classStudents, draftStatuses],
  );

  const unmarkedCount = Math.max(
    0,
    summary.total - summary.present - summary.absent - summary.leave,
  );

  const filteredStudents = useMemo(() => {
    const q = bnToEn(searchQuery).trim().toLowerCase();
    return classStudents.filter((s) => {
      const st = draftStatuses[s.id];
      if (statusFilter === "unmarked" && st !== undefined) return false;
      if (
        statusFilter !== "all" &&
        statusFilter !== "unmarked" &&
        st !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      const rollStr = String(s.roll ?? "");
      return (
        s.name.toLowerCase().includes(q) ||
        rollStr.includes(q) ||
        toBn(rollStr).includes(searchQuery.trim())
      );
    });
  }, [classStudents, draftStatuses, statusFilter, searchQuery]);

  const canSaveAttendance = verifiedActor
    ? can(verifiedActor, "create", {
        type: "attendance",
        schoolId: verifiedActor.scope.schoolId,
        classId,
      }).allow
    : false;

  const persistStatuses = useCallback(
    async (
      statuses: Record<string, AttendanceStatus | undefined>,
      toastMessage?: string,
    ) => {
      setError("");
      if (!verifiedActor) {
        setError("উপস্থিতি সংরক্ষণের জন্য লগইন প্রয়োজন");
        return;
      }
      if (!canSaveAttendance) {
        setError("এই শ্রেণির উপস্থিতি পরিবর্তনের অনুমতি নেই");
        return;
      }
      setSavingCount((c) => c + 1);
      try {
        await saveDailyAttendance(verifiedActor, { classId, date, statuses });
        if (toastMessage) show(toastMessage, "success");
      } catch (err) {
        for (const sId of Object.keys(statuses)) {
          pendingLocalRef.current.delete(sId);
        }
        setError(err instanceof Error ? err.message : "সংরক্ষণে সমস্যা হয়েছে");
      } finally {
        setSavingCount((c) => Math.max(0, c - 1));
      }
    },
    [
      verifiedActor,
      canSaveAttendance,
      saveDailyAttendance,
      classId,
      date,
      show,
    ],
  );

  const markAllPresent = () => {
    if (classStudents.length === 0) return;
    setError("");
    const next: Record<string, AttendanceStatus> = {};
    for (const s of classStudents) {
      next[s.id] = "present";
      pendingLocalRef.current.set(s.id, "present");
    }
    setDraftStatuses(next);
    void persistStatuses(next, "সবার উপস্থিতি সংরক্ষিত হয়েছে ✓");
  };

  const handleSelectStatus = (studentId: string, next: AttendanceStatus) => {
    setError("");
    pendingLocalRef.current.set(studentId, next);
    setDraftStatuses((prev) => ({ ...prev, [studentId]: next }));
    void persistStatuses({ [studentId]: next });
  };

  const filterChips: { id: StatusFilter; label: string; count: number }[] = [
    { id: "all", label: "সবাই", count: summary.total },
    { id: "unmarked", label: "অচিহ্নিত", count: unmarkedCount },
    { id: "present", label: "উপস্থিত", count: summary.present },
    { id: "absent", label: "অনুপস্থিত", count: summary.absent },
    { id: "leave", label: "ছুটি", count: summary.leave },
  ];

  return (
    <section
      aria-label="দৈনিক উপস্থিতি"
      className="rounded-2xl md:rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/95 p-4 sm:p-5 md:p-6 shadow-sm space-y-4 sm:space-y-5"
    >
      <AttendanceSummaryHeader
        present={summary.present}
        total={summary.total}
        absent={summary.absent}
        leave={summary.leave}
      />

      <AttendanceControlBar
        classes={classes}
        students={students}
        classId={classId}
        date={date}
        classStudentsCount={classStudents.length}
        canSaveAttendance={canSaveAttendance}
        saving={savingCount > 0}
        onClassChange={setClassId}
        onDateChange={setDate}
        onMarkAllPresent={markAllPresent}
      />

      {classStudents.length > 0 && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div
            role="group"
            aria-label="উপস্থিতি ফিল্টার"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 -mx-1 px-1"
          >
            {filterChips.map((chip) => {
              const active = statusFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(chip.id)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[38px] rounded-full text-xs font-semibold border transition-colors whitespace-nowrap ${
                    active
                      ? "bg-bd-green-800 text-white border-bd-green-800 shadow-xs"
                      : "bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                >
                  <span>{chip.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-micro font-bold tabular-nums ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-300"
                    }`}
                  >
                    {toBn(chip.count)}
                  </span>
                </button>
              );
            })}
          </div>

          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="নাম বা রোল খুঁজুন (যেমন: ৫)…"
            aria-label="শিক্ষার্থী খুঁজুন"
            className="w-full md:w-64 rounded-xl border border-slate-300/90 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 min-h-[40px] text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-emerald-600 dark:focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
          />
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:text-rose-200"
        >
          {error}
        </p>
      )}

      {classStudents.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 text-sm text-slate-600 dark:text-slate-400 py-8 text-center">
          এই শ্রেণিতে কোনো শিক্ষার্থী নেই।
        </p>
      ) : filteredStudents.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 py-8 px-4 text-center space-y-2.5">
          <p className="text-sm text-slate-600 dark:text-slate-400 font-medium">
            এই ফিল্টারে কোনো শিক্ষার্থী পাওয়া যায়নি।
          </p>
          <button
            type="button"
            onClick={() => {
              setStatusFilter("all");
              setSearchQuery("");
            }}
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-3.5 py-2 min-h-[40px] text-xs font-bold text-slate-800 dark:text-slate-200 transition-colors"
          >
            সব শিক্ষার্থী দেখুন
          </button>
        </div>
      ) : (
        <div
          className={`divide-y divide-slate-200/75 dark:divide-slate-800/80 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden ${
            fullHeight ? "" : "max-h-[420px] overflow-y-auto"
          }`}
        >
          {filteredStudents.map((s) => (
            <AttendanceStudentRow
              key={s.id}
              student={s}
              studentRecords={recordsByStudent.get(s.id)}
              status={draftStatuses[s.id]}
              onSelect={(next) => handleSelectStatus(s.id, next)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

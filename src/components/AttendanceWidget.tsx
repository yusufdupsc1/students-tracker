import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import {
  computeStudentAttendanceRate,
  getTodayIsoDate,
  summarizeAttendance,
} from "../lib/attendance";
import { can, type Actor } from "../auth/policy";
import { useOptionalVerifiedActor } from "../hooks/useVerifiedActor";
import { saveClassAttendanceAuthorized } from "../services";
import { toBn } from "../lib/numerals";
import { useToast } from "./Toast";
import { CalendarIcon, CheckIcon, ChevronDownIcon } from "./Icons";
import type {
  AttendanceRecord,
  AttendanceStatus,
  ClassConfig,
  Student,
} from "../types";

const STATUS_OPTIONS: {
  value: AttendanceStatus;
  label: string;
  activeClass: string;
}[] = [
  {
    value: "present",
    label: "উপস্থিত",
    activeClass: "bg-bd-green-700 text-white font-bold shadow-xs",
  },
  {
    value: "absent",
    label: "অনুপস্থিত",
    activeClass: "bg-rose-600 text-white font-bold shadow-xs",
  },
  {
    value: "leave",
    label: "ছুটি",
    activeClass: "bg-amber-600 text-white font-bold shadow-xs",
  },
];

export interface AttendanceWidgetProps {
  classes: ClassConfig[];
  students: Student[];
  schoolId?: string;
  fullHeight?: boolean;
  actor?: Actor | null;
}

export function AttendanceWidget({
  classes,
  students,
  schoolId: _schoolId,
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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const firstClass = classes[0];
    if (firstClass && !classes.some((c) => c.id === classId)) {
      setClassId(firstClass.id);
    }
  }, [classes, classId]);

  const classStudents = useMemo(
    () =>
      students
        .filter((s) => s.classId === classId)
        .sort((a, b) => (a.roll || 0) - (b.roll || 0)),
    [students, classId],
  );

  const savedRecords = useLiveQuery(
    () =>
      db.attendance.where("[classId+date]").equals([classId, date]).toArray(),
    [classId, date],
  );
  const classAllRecords = useLiveQuery(
    () => db.attendance.where("classId").equals(classId).toArray(),
    [classId],
  );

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
    setDraftStatuses({});
    setError("");
  }, [classId, date]);

  useEffect(() => {
    if (savedRecords === undefined) return;
    const next: Record<string, AttendanceStatus | undefined> = {};
    for (const r of savedRecords) {
      next[r.studentId] = r.status;
    }
    setDraftStatuses((prev) =>
      savedRecords.length === 0 && Object.keys(prev).length > 0 ? prev : next,
    );
    setError("");
  }, [savedRecords]);

  const summary = useMemo(
    () => summarizeAttendance(classStudents, draftStatuses),
    [classStudents, draftStatuses],
  );

  function setStudentStatus(studentId: string, status: AttendanceStatus) {
    setError("");
    setDraftStatuses((prev) => ({ ...prev, [studentId]: status }));
  }

  function markAllPresent() {
    setError("");
    const next: Record<string, AttendanceStatus> = {};
    for (const s of classStudents) {
      next[s.id] = "present";
    }
    setDraftStatuses(next);
  }

  const canSaveAttendance = verifiedActor
    ? can(verifiedActor, "create", {
        type: "attendance",
        schoolId: verifiedActor.scope.schoolId,
        classId,
      }).allow
    : false;

  async function handleSave() {
    setError("");
    if (!verifiedActor) {
      setError("উপস্থিতি সংরক্ষণের জন্য লগইন প্রয়োজন");
      return;
    }
    setSaving(true);
    try {
      await saveClassAttendanceAuthorized(verifiedActor, {
        classId,
        date,
        statuses: draftStatuses,
      });
      show("দৈনিক উপস্থিতি সংরক্ষিত হয়েছে ✓", "success");
    } catch (err) {
      setError(err instanceof Error ? err.message : "সংরক্ষণে সমস্যা হয়েছে");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-label="দৈনিক উপস্থিতি"
      className="rounded-2xl md:rounded-3xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-5 md:p-6 shadow-sm space-y-4"
    >
      {/* Header + Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-heading font-bold text-base text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 flex items-center justify-center border border-emerald-100 dark:border-emerald-900/50">
            <CalendarIcon size={16} />
          </span>
          দৈনিক উপস্থিতি
        </h3>
        <div aria-live="polite" className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-700/60 text-emerald-900 dark:text-emerald-200 text-xs font-bold">
            আজ উপস্থিত {toBn(summary.present)} / মোট {toBn(summary.total)}
          </span>
          {summary.absent > 0 && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-bold">
              অনুপস্থিত {toBn(summary.absent)}
            </span>
          )}
          {summary.leave > 0 && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs font-bold">
              ছুটি {toBn(summary.leave)}
            </span>
          )}
        </div>
      </div>

      {/* Quick Class Tabs */}
      {classes.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {classes.map((c) => {
            const clsCount = students.filter((s) => s.classId === c.id).length;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setClassId(c.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                  classId === c.id
                    ? "bg-bd-green-800 text-white shadow-xs"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                {c.name} ({toBn(clsCount)})
              </button>
            );
          })}
        </div>
      )}

      {/* Controls: Class, Date, Bulk Present, Save */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <label className="block">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
            শ্রেণি নির্বাচন করুন
          </span>
          <div className="mt-1.5 relative">
            <select
              value={classId}
              onChange={(e) => setClassId(Number(e.target.value))}
              aria-label="উপস্থিতির শ্রেণি নির্বাচন"
              className="w-full appearance-none rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50/80 dark:bg-slate-800/50 px-3.5 py-2.5 pr-9 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-600 focus:outline-none"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
              <ChevronDownIcon className="w-4 h-4" />
            </span>
          </div>
        </label>

        <label className="block">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
            তারিখ ({toBn(date)})
          </span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label="উপস্থিতির তারিখ"
            className="mt-1.5 w-full rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50/80 dark:bg-slate-800/50 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-600 focus:outline-none"
          />
        </label>

        <button
          type="button"
          onClick={markAllPresent}
          disabled={classStudents.length === 0}
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 py-2.5 px-4 text-sm font-semibold transition-colors disabled:opacity-50"
        >
          সবাই উপস্থিত
        </button>

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={!canSaveAttendance || saving || classStudents.length === 0}
          className="rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white py-2.5 px-4 text-sm font-semibold transition-colors shadow-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <CheckIcon size={16} className="text-white" />
          <span>{saving ? "সংরক্ষণ হচ্ছে…" : "সংরক্ষণ করুন"}</span>
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="text-xs font-semibold text-rose-600 dark:text-rose-400"
        >
          {error}
        </p>
      )}

      {/* Student Attendance Rows */}
      {classStudents.length === 0 ? (
        <p className="text-sm text-slate-600 dark:text-slate-400 py-4 text-center">
          এই শ্রেণিতে কোনো শিক্ষার্থী নেই।
        </p>
      ) : (
        <div
          className={`divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200/80 dark:border-slate-800 ${
            fullHeight ? "" : "max-h-[360px] overflow-y-auto"
          }`}
        >
          {classStudents.map((s) => {
            const current = draftStatuses[s.id];
            const rate = computeStudentAttendanceRate(
              s,
              recordsByStudent.get(s.id),
            );
            return (
              <div
                key={s.id}
                className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 px-3.5 py-3 bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="min-w-0 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    রোল {toBn(s.roll)}
                  </span>
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {s.name}
                  </span>
                  {rate.pct != null && (
                    <span className="text-micro font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 tabular-nums">
                      {toBn(rate.pct)}%
                      {rate.totalDays > 0
                        ? ` (${toBn(rate.presentDays)}/${toBn(rate.totalDays)} দিন)`
                        : ""}
                    </span>
                  )}
                </div>

                <div
                  role="group"
                  aria-label={`${s.name} উপস্থিতি`}
                  className="grid grid-cols-3 w-full lg:w-72 lg:shrink-0 gap-1 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800"
                >
                  {STATUS_OPTIONS.map((opt) => {
                    const active = current === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setStudentStatus(s.id, opt.value)}
                        className={`min-h-[38px] lg:min-h-[34px] px-2 py-1.5 rounded-md text-xs text-center whitespace-nowrap flex items-center justify-center transition-all ${
                          active
                            ? opt.activeClass
                            : "text-slate-700 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-700 font-semibold"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

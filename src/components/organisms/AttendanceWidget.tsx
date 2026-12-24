import { useCallback, useEffect, useMemo, useState } from "react";
import { can, type Actor } from "../../auth/policy";
import { useToast } from "../../contexts/ToastContext";
import { useClassAttendanceRegister } from "../../hooks/useAttendanceData";
import { useOptionalVerifiedActor } from "../../hooks/useVerifiedActor";
import { getTodayIsoDate, summarizeAttendance } from "../../lib/attendance";
import { toBn } from "../../lib/numerals";
import type {
  AttendanceRecord,
  AttendanceStatus,
  ClassConfig,
  Student,
} from "../../types";
import { CalendarIcon } from "../atoms";
import { AttendanceControlBar } from "./AttendanceControlBar";
import { AttendanceStudentRow } from "./AttendanceStudentRow";

export interface AttendanceWidgetProps {
  classes: ClassConfig[];
  students: Student[];
  schoolId?: string | undefined;
  fullHeight?: boolean | undefined;
  actor?: Actor | null | undefined;
}

/**
 * Daily class attendance register organism with instant auto-save & live sync
 * (no manual Save button required).
 */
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
  const [savingCount, setSavingCount] = useState(0);
  const [error, setError] = useState("");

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
    setDraftStatuses({});
    setError("");
  }, [classId, date]);

  useEffect(() => {
    if (savedRecords === undefined) return;
    const next: Record<string, AttendanceStatus | undefined> = {};
    for (const r of savedRecords) next[r.studentId] = r.status;
    setDraftStatuses(next);
    setError("");
  }, [savedRecords]);

  const summary = useMemo(
    () => summarizeAttendance(classStudents, draftStatuses),
    [classStudents, draftStatuses],
  );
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
        await saveDailyAttendance(verifiedActor, {
          classId,
          date,
          statuses,
        });
        if (toastMessage) show(toastMessage, "success");
      } catch (err) {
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
    for (const s of classStudents) next[s.id] = "present";
    setDraftStatuses(next);
    void persistStatuses(next, "সবার উপস্থিতি সংরক্ষিত হয়েছে ✓");
  };

  const handleSelectStatus = (studentId: string, next: AttendanceStatus) => {
    setError("");
    setDraftStatuses((prev) => ({ ...prev, [studentId]: next }));
    void persistStatuses({ [studentId]: next });
  };

  return (
    <section
      aria-label="দৈনিক উপস্থিতি"
      className="rounded-2xl md:rounded-3xl border border-border bg-surface p-5 md:p-6 shadow-sm space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-heading font-bold text-base text-text-primary flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-accent-subtle text-accent flex items-center justify-center border border-border">
            <CalendarIcon size={16} />
          </span>
          দৈনিক উপস্থিতি
        </h3>
        <div aria-live="polite" className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-success-subtle border border-success/40 text-success text-xs font-bold">
            আজ উপস্থিত {toBn(summary.present)} / মোট {toBn(summary.total)}
          </span>
          {summary.absent > 0 && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-danger-subtle border border-danger/40 text-danger text-xs font-bold">
              অনুপস্থিত {toBn(summary.absent)}
            </span>
          )}
          {summary.leave > 0 && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-warning-subtle border border-warning/40 text-warning text-xs font-bold">
              ছুটি {toBn(summary.leave)}
            </span>
          )}
        </div>
      </div>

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

      {error && (
        <p role="alert" className="text-xs font-semibold text-danger">
          {error}
        </p>
      )}

      {classStudents.length === 0 ? (
        <p className="text-sm text-text-secondary py-4 text-center">
          এই শ্রেণিতে কোনো শিক্ষার্থী নেই।
        </p>
      ) : (
        <div
          className={`divide-y divide-border-hairline rounded-xl border border-border ${
            fullHeight ? "" : "max-h-[360px] overflow-y-auto"
          }`}
        >
          {classStudents.map((s) => (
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

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { Actor } from "../../auth/policy";
import {
  useAttendanceRecords,
  useQuickAttendanceUpdater,
} from "../../hooks/useAttendanceData";
import { useOptionalVerifiedActor } from "../../hooks/useVerifiedActor";
import { computeAttendanceTrends } from "../../lib/attendanceAnalytics";
import { reportError } from "../../lib/errorReporter";
import { toBn } from "../../lib/numerals";
import type { AttendanceRecord, ClassConfig, Student } from "../../types";
import { CalendarIcon, ProgressIcon } from "../atoms";
import { AttendanceTrendChart } from "./AttendanceTrendChart";
import { AttendanceTrendKpiRow } from "./AttendanceTrendKpiRow";

export interface AttendanceTrendWidgetProps {
  students: Student[];
  classes: ClassConfig[];
  attendanceRecords?: AttendanceRecord[] | undefined;
  allowQuickUpdate?: boolean | undefined;
  actor?: Actor | null | undefined;
}

/**
 * School-wide attendance trending analytics & quick update organism.
 */
export function AttendanceTrendWidget({
  students,
  classes,
  attendanceRecords: attendanceProp,
  allowQuickUpdate = true,
  actor,
}: AttendanceTrendWidgetProps) {
  const verifiedActor = useOptionalVerifiedActor(actor);
  const liveAttendance = useAttendanceRecords(attendanceProp);
  const quickUpdatePct = useQuickAttendanceUpdater();
  const attendanceRecords = attendanceProp ?? liveAttendance;

  const summary = useMemo(
    () => computeAttendanceTrends(students, classes, attendanceRecords),
    [students, classes, attendanceRecords],
  );

  const [editClassId, setEditClassId] = useState<number>(
    () => classes[0]?.id ?? 1,
  );
  const [editStudentId, setEditStudentId] = useState("");
  const [editPct, setEditPct] = useState("");
  const [saveNotice, setSaveNotice] = useState("");
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const firstClass = classes[0];
    if (firstClass && !classes.some((c) => c.id === editClassId)) {
      setEditClassId(firstClass.id);
    }
  }, [classes, editClassId]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const classStudents = useMemo(
    () =>
      students
        .filter((s) => s.classId === editClassId)
        .sort((a, b) => (a.roll || 0) - (b.roll || 0)),
    [students, editClassId],
  );

  const activeEditStudent = useMemo(
    () => classStudents.find((s) => s.id === editStudentId) ?? classStudents[0],
    [classStudents, editStudentId],
  );

  async function handleSaveAttendance(e: FormEvent) {
    e.preventDefault();
    if (!activeEditStudent) return;
    if (!verifiedActor) {
      setSaveNotice("উপস্থিতি হালনাগাদের জন্য লগইন প্রয়োজন");
      return;
    }
    const raw = editPct.trim();
    const num = Number(raw);
    if (!raw || !Number.isFinite(num)) {
      setSaveNotice("০ থেকে ১০০ এর মধ্যে সঠিক উপস্থিতি % দিন");
      return;
    }
    try {
      await quickUpdatePct(verifiedActor, activeEditStudent.id, num);
      setSaveNotice(
        `${activeEditStudent.name}-এর উপস্থিতি ${toBn(num)}% সংরক্ষিত`,
      );
      setEditPct("");
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = setTimeout(() => setSaveNotice(""), 2500);
    } catch (err) {
      reportError(err, "AttendanceTrendWidget.quickUpdate");
      setSaveNotice("উপস্থিতি সংরক্ষণে সমস্যা হয়েছে");
    }
  }

  return (
    <section
      aria-label="উপস্থিতি ও বেস্ট ট্রেন্ডিং উইজেট"
      className="rounded-2xl md:rounded-3xl border border-border bg-surface p-5 md:p-6 shadow-sm space-y-5"
    >
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-success-subtle border border-success/30 text-success text-xs font-semibold mb-1.5">
            <ProgressIcon size={13} />
            <span>ATTENDANCE BEST TRENDING</span>
          </div>
          <h3 className="font-heading font-bold text-lg md:text-xl text-text-primary">
            উপস্থিতি ও সেরা ট্রেন্ডিং বিশ্লেষণ
          </h3>
          <p className="text-xs sm:text-sm text-text-secondary mt-0.5 leading-relaxed">
            শ্রেণিভিত্তিক গড় উপস্থিতি, সেরা পারফর্মিং শ্রেণি ট্রেন্ড ও নিয়মিত শিক্ষার্থী
            তালিকা।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {summary.todaySummary.recorded > 0 && (
            <div className="px-3.5 py-2 rounded-xl bg-success-subtle border border-success/30 text-xs font-semibold text-success inline-flex items-center gap-2 tabular-nums">
              <span>
                আজ উপস্থিত:{" "}
                <b className="font-bold">
                  {toBn(summary.todaySummary.present)}/
                  {toBn(summary.todaySummary.recorded)} জন
                </b>
              </span>
            </div>
          )}
          <div className="px-3.5 py-2 rounded-xl bg-surface-raised border border-border text-xs font-semibold text-text-secondary inline-flex items-center gap-2 tabular-nums">
            <CalendarIcon size={14} className="text-success" />
            <span>
              সার্বিক গড়:{" "}
              <b className="text-success text-sm">
                {summary.overallAvgPct != null
                  ? `${toBn(summary.overallAvgPct)}%`
                  : "—"}
              </b>
            </span>
            <span className="text-text-tertiary">•</span>
            <span>
              {toBn(summary.recordedCount)}/{toBn(summary.totalStudents)} জন
            </span>
          </div>
        </div>
      </div>

      <AttendanceTrendKpiRow
        summary={summary}
        classes={classes}
        classStudents={classStudents}
        attendanceRecords={attendanceRecords}
        allowQuickUpdate={allowQuickUpdate}
        editClassId={editClassId}
        activeEditStudent={activeEditStudent}
        editPct={editPct}
        saveNotice={saveNotice}
        onClassChange={(id) => {
          setEditClassId(id);
          setEditStudentId("");
        }}
        onStudentChange={setEditStudentId}
        onPctChange={setEditPct}
        onSubmit={(e) => void handleSaveAttendance(e)}
      />

      <AttendanceTrendChart summary={summary} />
    </section>
  );
}

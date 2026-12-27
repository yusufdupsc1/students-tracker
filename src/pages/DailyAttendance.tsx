import { lazy, Suspense, useMemo, useState } from "react";
import "../print.css";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import { SCHOOL_ID } from "../lib/schoolScope";
import { getTodayIsoDate } from "../lib/attendance";
import { exportMonthlyAttendanceXlsx } from "../lib/monthlyAttendanceExport";
import { toBn } from "../lib/numerals";
import { AbsenteeOutreachPanel } from "../components/organisms/AbsenteeOutreachPanel";
import { AttendanceWidget } from "../components/organisms/AttendanceWidget";
import { AttendanceTrendWidget } from "../components/organisms/AttendanceTrendWidget";
import { MonthlyAttendanceRegister } from "../components/organisms/MonthlyAttendanceRegister";
import { AwardIcon, CalendarIcon, DownloadIcon } from "../components/atoms";
import type { Student } from "../types";

const AttendanceHonourCertModal = lazy(() =>
  import("../components/organisms/AttendanceHonourCertModal").then((m) => ({
    default: m.AttendanceHonourCertModal,
  })),
);

type AttendanceTab = "daily" | "monthly";

export default function DailyAttendance() {
  const { profile } = useAuth();
  const schoolId = profile?.school?.id || profile?.school_id || SCHOOL_ID;

  const school = useLiveQuery(() => db.school.get("school"));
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
  const attendanceRecords = useLiveQuery(
    () =>
      schoolId
        ? db.attendance.where("schoolId").equals(schoolId).toArray()
        : db.attendance.toArray(),
    [schoolId],
  );

  const studentListByClass = useMemo(() => {
    const map = new Map<number, Student[]>();
    for (const s of students ?? []) {
      const arr = map.get(s.classId);
      if (arr) arr.push(s);
      else map.set(s.classId, [s]);
    }
    return map;
  }, [students]);

  const activeClasses = useMemo(() => {
    const list = (classes ?? []).filter(
      (c) => (studentListByClass.get(c.id)?.length ?? 0) > 0,
    );
    return list.length > 0 ? list : (classes ?? []);
  }, [classes, studentListByClass]);

  const totalStudents = students?.length ?? 0;
  const [activeTab, setActiveTab] = useState<AttendanceTab>("daily");
  const [showHonourCerts, setShowHonourCerts] = useState(false);
  const [exportMonth, setExportMonth] = useState<string>(() =>
    getTodayIsoDate().slice(0, 7),
  );
  const [exportClassId, setExportClassId] = useState<number>(0);
  const [exportingMonth, setExportingMonth] = useState(false);

  const selectedExportClass =
    activeClasses.find((c) => c.id === exportClassId) ?? activeClasses[0];

  const handleExportMonthlyRegister = async () => {
    if (!selectedExportClass) return;
    setExportingMonth(true);
    try {
      await exportMonthlyAttendanceXlsx({
        school,
        classConfig: selectedExportClass,
        students: students ?? [],
        attendanceRecords: attendanceRecords ?? [],
        yearMonth: exportMonth,
      });
    } finally {
      setExportingMonth(false);
    }
  };

  return (
    <>
      <div
        className={`space-y-5 md:space-y-6 print:space-y-0 ${showHonourCerts ? "no-print" : ""}`}
      >
        <div className="no-print rounded-2xl md:rounded-3xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-5 md:p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-900/40 text-bd-green-800 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800 flex items-center justify-center shrink-0">
                <CalendarIcon size={22} />
              </span>
              <div className="min-w-0">
                <h1 className="text-xl md:text-2xl font-heading font-extrabold text-slate-900 dark:text-slate-100 truncate">
                  {activeTab === "monthly"
                    ? "মাসিক হাজিরা রেজিস্টার ও উপবৃত্তি"
                    : "দৈনিক উপস্থিতি"}
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 truncate">
                  {school?.name || "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়"} • শ্রেণিভিত্তিক দৈনিক
                  হাজিরা গ্রহণ ও বিশ্লেষণ
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 w-full lg:w-auto">
              <div className="inline-flex items-center self-start sm:self-auto gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-bold tabular-nums">
                <span>{toBn(activeClasses.length)} শ্রেণি</span>
                <span>•</span>
                <span>মোট {toBn(totalStudents)} শিক্ষার্থী</span>
              </div>

              <div
                className="grid grid-cols-2 w-full sm:w-auto sm:inline-grid rounded-xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 text-xs font-heading font-semibold gap-1"
                role="tablist"
                aria-label="উপস্থিতি ভিউ"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "daily"}
                  onClick={() => setActiveTab("daily")}
                  className={`px-3 sm:px-4 py-2.5 min-h-[40px] rounded-lg transition-transform text-center leading-relaxed touch-manipulation active:scale-95 ${
                    activeTab === "daily"
                      ? "bg-white dark:bg-slate-900 text-emerald-900 dark:text-emerald-200 shadow-xs font-bold"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                >
                  দৈনিক হাজিরা
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "monthly"}
                  onClick={() => setActiveTab("monthly")}
                  className={`px-3 sm:px-4 py-2.5 min-h-[40px] rounded-lg transition-transform text-center leading-relaxed touch-manipulation active:scale-95 ${
                    activeTab === "monthly"
                      ? "bg-bd-green-800 text-white shadow-xs font-bold"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                >
                  মাসিক রেজিস্টার ও উপবৃত্তি
                </button>
              </div>
            </div>
          </div>

          {activeTab === "daily" && selectedExportClass && (
            <div className="mt-3.5 pt-3.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
              <div className="relative inline-flex items-center">
                <select
                  aria-label="মাসিক হাজিরা এক্সপোর্ট শ্রেণি"
                  value={String(selectedExportClass.id)}
                  onChange={(e) => setExportClassId(Number(e.target.value))}
                  className="appearance-none rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-3 pr-9 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 min-h-[40px]"
                >
                  {activeClasses.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500 dark:text-slate-400"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </div>
              <input
                type="month"
                aria-label="মাসিক হাজিরা মাস"
                value={exportMonth}
                onChange={(e) => setExportMonth(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 min-h-[38px]"
              />
              <button
                type="button"
                disabled={exportingMonth}
                onClick={() => void handleExportMonthlyRegister()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100/80 dark:hover:bg-amber-900/40 text-amber-900 dark:text-amber-200 text-xs font-heading font-semibold transition-all whitespace-nowrap disabled:opacity-50"
              >
                <DownloadIcon size={15} />
                <span>
                  {exportingMonth ? "তৈরি হচ্ছে…" : "মাসিক হাজিরা (.xlsx)"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowHonourCerts(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-bd-green-700/40 bg-emerald-50/80 dark:bg-emerald-950/40 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/50 text-bd-green-900 dark:text-emerald-200 text-xs font-heading font-semibold transition-all whitespace-nowrap"
              >
                <AwardIcon size={15} />
                <span>সম্মাননা সনদ (A4)</span>
              </button>
            </div>
          )}
        </div>

        {activeTab === "monthly" ? (
          <MonthlyAttendanceRegister
            school={school}
            classes={activeClasses}
            selectedClass={selectedExportClass}
            onClassChange={setExportClassId}
            yearMonth={exportMonth}
            onYearMonthChange={setExportMonth}
            students={students ?? []}
            attendanceRecords={attendanceRecords ?? []}
            exportingXlsx={exportingMonth}
            onExportXlsx={() => void handleExportMonthlyRegister()}
          />
        ) : (
          <>
            <div className="no-print">
              <AttendanceWidget
                classes={activeClasses}
                students={students ?? []}
                schoolId={schoolId}
                fullHeight
              />
            </div>

            <AbsenteeOutreachPanel
              students={students ?? []}
              classes={activeClasses}
              attendanceRecords={attendanceRecords ?? []}
              schoolName={school?.name}
              school={school}
            />

            <div className="no-print">
              <AttendanceTrendWidget
                students={students ?? []}
                classes={activeClasses}
                attendanceRecords={attendanceRecords ?? []}
              />
            </div>
          </>
        )}
      </div>

      {showHonourCerts && (
        <Suspense fallback={null}>
          <AttendanceHonourCertModal
            isOpen={showHonourCerts}
            school={school}
            classes={activeClasses}
            students={students ?? []}
            attendanceRecords={attendanceRecords ?? []}
            defaultMonth={exportMonth}
            onClose={() => setShowHonourCerts(false)}
          />
        </Suspense>
      )}
    </>
  );
}

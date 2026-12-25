import { useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import { useAuth } from "../contexts/AuthContext";
import { SCHOOL_ID } from "../lib/schoolScope";
import { toBn } from "../lib/numerals";
import { AbsenteeOutreachPanel } from "../components/organisms/AbsenteeOutreachPanel";
import { AttendanceWidget } from "../components/organisms/AttendanceWidget";
import { AttendanceTrendWidget } from "../components/organisms/AttendanceTrendWidget";
import { CalendarIcon } from "../components/atoms";
import type { Student } from "../types";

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

  return (
    <div className="space-y-5 md:space-y-6">
      <div className="rounded-2xl md:rounded-3xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-5 md:p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-900/40 text-bd-green-800 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800 flex items-center justify-center shrink-0">
              <CalendarIcon size={22} />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl md:text-2xl font-heading font-extrabold text-slate-900 dark:text-slate-100 truncate">
                দৈনিক উপস্থিতি
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 truncate">
                {school?.name || "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়"} • শ্রেণিভিত্তিক দৈনিক
                হাজিরা গ্রহণ ও বিশ্লেষণ
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-bold tabular-nums">
            <span>{toBn(activeClasses.length)} শ্রেণি</span>
            <span>•</span>
            <span>মোট {toBn(totalStudents)} শিক্ষার্থী</span>
          </div>
        </div>
      </div>

      <AttendanceWidget
        classes={activeClasses}
        students={students ?? []}
        schoolId={schoolId}
        fullHeight
      />

      <AbsenteeOutreachPanel
        students={students ?? []}
        classes={activeClasses}
        attendanceRecords={attendanceRecords ?? []}
        schoolName={school?.name}
      />

      <AttendanceTrendWidget
        students={students ?? []}
        classes={activeClasses}
        attendanceRecords={attendanceRecords ?? []}
      />
    </div>
  );
}

import { toBn } from "../../lib/numerals";
import { StudentAvatar } from "../atoms";
import type { Student } from "../../types";

export interface ReportStudentInfoCardProps {
  readonly student: Student;
  readonly rank: number | undefined;
  readonly attendancePct: number | null;
  readonly presentDays: number;
  readonly totalDays: number;
  readonly grade: string;
  readonly gpa: number;
  readonly result: string;
}

function honorLabel(
  grade: string,
  gpa: number,
  result: string,
): {
  title: string;
  tone: string;
  badgeTone: string;
} {
  if (result === "Pass" && gpa >= 5) {
    return {
      title: "অতি উত্তম (A / A+)",
      tone: "bg-gradient-to-br from-emerald-50 via-emerald-100/75 to-amber-50/80 text-bd-green-950",
      badgeTone: "bg-bd-green-900 text-amber-200 border-amber-400/60",
    };
  }
  if (result === "Pass" && gpa >= 3.5) {
    return {
      title: "উত্তম অগ্রগতি (B)",
      tone: "bg-gradient-to-br from-emerald-50 to-teal-50/70 text-bd-green-900",
      badgeTone: "bg-bd-green-800 text-emerald-100 border-emerald-400/50",
    };
  }
  if (result === "Pass" && grade !== "F") {
    return {
      title: "সন্তোষজনক (C)",
      tone: "bg-gradient-to-br from-amber-50 to-emerald-50/50 text-amber-950",
      badgeTone: "bg-amber-700 text-amber-50 border-amber-300/60",
    };
  }
  return {
    title: "সহায়তা প্রয়োজন (D)",
    tone: "bg-gradient-to-br from-rose-50 to-rose-100/80 text-rose-950",
    badgeTone: "bg-bd-red-700 text-white border-rose-300/60",
  };
}

export function ReportStudentInfoCard({
  student,
  rank,
  attendancePct,
  presentDays,
  totalDays,
  grade,
  gpa,
  result,
}: ReportStudentInfoCardProps) {
  const honor = honorLabel(grade, gpa, result);

  return (
    <div className="rc-info-card mt-3 border border-bd-green-800/45 rounded-lg overflow-hidden grid grid-cols-1 lg:grid-cols-4 print:grid-cols-4 bg-white shadow-2xs print:shadow-none">
      <div className="rc-info-grid lg:col-span-3 print:col-span-3 grid grid-cols-2 sm:grid-cols-3 print:grid-cols-3 divide-x divide-y divide-bd-green-700/25 text-xs sm:text-sm">
        <div className="px-3 py-1.5 bg-emerald-50/35 flex items-center gap-2.5">
          <StudentAvatar
            name={student.name}
            photoUrl={student.photoUrl}
            size="md"
            shape="rounded"
            className="border-bd-green-800/35"
          />
          <div className="min-w-0">
            <span className="text-slate-600 font-semibold block text-xs">
              শিক্ষার্থীর নাম
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <b className="text-gray-950 font-heading font-extrabold">
                {student.name}
              </b>
              {student.specialNeeds && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 text-micro font-bold whitespace-nowrap">
                  বিশেষ চাহিদা (৩৩%)
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="px-3 py-1.5 bg-emerald-50/35">
          <span className="text-slate-600 font-semibold block text-xs">
            রোল নম্বর
          </span>
          <b className="text-gray-950 font-heading font-extrabold tabular-nums">
            {toBn(student.roll)}
          </b>
        </div>
        <div className="px-3 py-1.5 bg-emerald-50/35">
          <span className="text-slate-600 font-semibold block text-xs">
            মেধাক্রম
          </span>
          <b className="text-bd-green-900 font-heading font-extrabold tabular-nums">
            {rank != null ? toBn(rank) : "—"}
          </b>
        </div>
        <div className="px-3 py-1.5 bg-white">
          <span className="text-slate-600 font-semibold block text-xs">
            অভিভাবকের নাম
          </span>
          <b className="text-gray-900 font-bold">{student.guardian || "—"}</b>
        </div>
        <div className="px-3 py-1.5 bg-white">
          <span className="text-slate-600 font-semibold block text-xs">
            গ্রাম / ঠিকানা
          </span>
          <b className="text-gray-900 font-bold">
            {student.village || student.address || "—"}
          </b>
        </div>
        <div className="px-3 py-1.5 bg-white">
          <span className="text-slate-600 font-semibold block text-xs">
            উপস্থিতির হার (শর্ত ≥ ৮৫%)
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <b
              className={`font-extrabold tabular-nums ${
                attendancePct != null && attendancePct < 85
                  ? "text-rose-700"
                  : "text-gray-950"
              }`}
            >
              {attendancePct != null ? `${toBn(attendancePct)}%` : "—"}
              {totalDays > 0 && (
                <span className="font-semibold text-slate-700 ml-1">
                  ({toBn(presentDays)}/{toBn(totalDays)} দিন)
                </span>
              )}
            </b>
            {attendancePct != null && attendancePct < 85 && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-50 border border-rose-300 text-rose-800 text-micro font-bold whitespace-nowrap">
                কম (&lt;৮৫%)
              </span>
            )}
          </div>
        </div>
      </div>

      <div
        className={`rc-achievement flex flex-col items-center justify-center p-2.5 text-center border-t lg:border-t-0 lg:border-l-2 print:border-t-0 print:border-l-2 border-amber-400/60 ${honor.tone}`}
      >
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-micro font-heading font-bold border whitespace-nowrap ${honor.badgeTone}`}
        >
          <span aria-hidden="true">★</span>
          <span>শিখন অর্জন</span>
        </span>
        <b className="font-heading font-extrabold text-sm sm:text-base mt-1 leading-snug">
          {honor.title}
        </b>
      </div>
    </div>
  );
}

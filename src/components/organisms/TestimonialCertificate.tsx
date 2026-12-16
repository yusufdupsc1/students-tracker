import { useState } from "react";
import {
  getNextDocumentSerial,
  recordIssuedDocument,
} from "../../lib/issuedDocuments";
import { formatBdDate, toBn } from "../../lib/numerals";
import { resolveStudentDocumentContext } from "../../lib/studentDocuments";
import type {
  AttendanceRecord,
  ClassConfig,
  GradingScaleRow,
  School,
  Student,
} from "../../types";
import { CheckIcon, SparklesIcon } from "../atoms";
import { OfficialCertFrame } from "../molecules/OfficialCertFrame";

export interface TestimonialCertificateProps {
  readonly student: Student;
  readonly school?: School | undefined;
  readonly classes?: readonly ClassConfig[] | undefined;
  readonly scale?: readonly GradingScaleRow[] | undefined;
  readonly attendanceRecords?: readonly AttendanceRecord[] | undefined;
  readonly onIssued?: (() => void) | undefined;
}

/**
 * Premium official A4 printable Testimonial (প্রত্যয়ন পত্র) with 100% dynamic school & student data.
 */
export function TestimonialCertificate({
  student,
  school,
  classes,
  scale,
  attendanceRecords,
  onIssued,
}: TestimonialCertificateProps) {
  const ctx = resolveStudentDocumentContext({
    student,
    school,
    classes,
    scale,
    attendanceRecords,
  });

  const todayIso = new Date().toISOString().slice(0, 10);
  const [memoNo, setMemoNo] = useState(() =>
    getNextDocumentSerial(
      "testimonial",
      ctx.academicYear,
      student.classId,
      student.roll,
    ),
  );
  const [savedNotice, setSavedNotice] = useState(false);
  const [issueDate, setIssueDate] = useState(todayIso);
  const [conduct, setConduct] = useState("উত্তম ও প্রশংসনীয়");
  const [extraNote, setExtraNote] = useState(
    "আমি তার জীবনের সার্বিক মঙ্গল, সুস্বাস্থ্য ও উজ্জ্বল ভবিষ্যৎ কামনা করি।",
  );

  return (
    <div className="space-y-4">
      {/* Editable Controls + Register Save (hidden on print) */}
      <div className="no-print rounded-xl border border-border bg-surface-raised p-3.5 space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="block min-w-0">
            <span className="font-bold text-text-secondary">স্মারক নং</span>
            <input
              value={memoNo}
              onChange={(e) => setMemoNo(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
            />
          </label>
          <label className="block min-w-0">
            <span className="font-bold text-text-secondary">ইস্যুর তারিখ</span>
            <input
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
            />
          </label>
          <label className="block min-w-0">
            <span className="font-bold text-text-secondary">আচরণ ও চরিত্র</span>
            <input
              value={conduct}
              onChange={(e) => setConduct(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
            />
          </label>
          <label className="block min-w-0 sm:col-span-2 lg:col-span-3">
            <span className="font-bold text-text-secondary">অতিরিক্ত মন্তব্য</span>
            <input
              value={extraNote}
              onChange={(e) => setExtraNote(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
          <span className="text-micro font-semibold text-text-secondary">
            {savedNotice
              ? "✓ ইস্যু রেজিস্টারে সংরক্ষিত হয়েছে"
              : "প্রিন্টের আগে রেজিস্টারে সংরক্ষণ করলে ক্রমিক রেকর্ড থাকবে।"}
          </span>
          <button
            type="button"
            onClick={() => {
              recordIssuedDocument({
                type: "testimonial",
                serialNo: memoNo.trim() || "প্রত্যয়ন",
                studentId: student.id,
                studentName: student.name,
                classId: student.classId,
                className: ctx.className,
                roll: student.roll,
                issueDate,
                summary: `চরিত্র: ${conduct}`,
              });
              setSavedNotice(true);
              onIssued?.();
              window.print();
            }}
            className="px-3.5 py-2 rounded-lg bg-bd-green-800 hover:bg-bd-green-900 text-white font-heading font-bold text-xs shadow-xs"
          >
            রেজিস্টারে সংরক্ষণ ও প্রিন্ট
          </button>
        </div>
      </div>

      <OfficialCertFrame
        ctx={ctx}
        studentName={student.name}
        studentPhotoUrl={student.photoUrl}
        badgeTitle="প্রত্যয়ন পত্র"
        badgeSubtitle="Official Testimonial"
        serialLabel="স্মারক নং"
        serialValue={memoNo}
        dateLabel="তারিখ"
        dateValue={issueDate}
      >
        {/* Dynamic Key Academic Highlights Strip */}
        <div className="mb-4 print:mb-7 grid grid-cols-2 sm:grid-cols-4 print:grid-cols-4 gap-2 print:gap-3 text-center">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 print:px-3 print:py-3">
            <span className="block text-micro print:text-xs font-semibold text-slate-600">
              শ্রেণি ও রোল
            </span>
            <b className="text-xs print:text-sm font-heading font-extrabold text-bd-green-950 tabular-nums">
              {ctx.className} • {toBn(student.roll)}
            </b>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 print:px-3 print:py-3">
            <span className="block text-micro print:text-xs font-semibold text-slate-600">
              শিক্ষাবর্ষ
            </span>
            <b className="text-xs print:text-sm font-heading font-extrabold text-amber-950 tabular-nums">
              {toBn(ctx.session)}
            </b>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2 print:px-3 print:py-3">
            <span className="block text-micro print:text-xs font-semibold text-slate-600">
              উপস্থিতির হার
            </span>
            <b className="text-xs print:text-sm font-heading font-extrabold text-bd-green-950 tabular-nums">
              {ctx.attendancePct != null
                ? `${toBn(ctx.attendancePct)}%`
                : "নিয়মিত"}
            </b>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 print:px-3 print:py-3">
            <span className="block text-micro print:text-xs font-semibold text-slate-600">
              মূল্যায়ন অবস্থান
            </span>
            <b className="text-xs print:text-sm font-heading font-extrabold text-bd-green-950 tabular-nums">
              {ctx.academicGrade && ctx.academicGpa != null
                ? `${ctx.academicGrade} (GPA ${toBn(ctx.academicGpa.toFixed(2))})`
                : ctx.academicResultBn}
            </b>
          </div>
        </div>

        {/* Formal Bengali Testimonial Body */}
        <div className="testimonial-print-body text-sm sm:text-base print:text-base leading-relaxed print:leading-loose text-slate-800 space-y-3.5 print:space-y-6 text-justify">
          <p>
            এই মর্মে প্রত্যয়ন করা যাইতেছে যে,{" "}
            <b className="text-bd-green-950">{student.name}</b>, পিতা/অভিভাবক:{" "}
            <b className="text-slate-900">{student.guardian || "—"}</b>, ঠিকানা:{" "}
            <b className="text-slate-900">{ctx.fullAddress}</b>, ধর্ম:{" "}
            <b className="text-slate-900">{ctx.religionBn}</b>, অত্র{" "}
            <b className="text-slate-900">{ctx.schoolName}</b>-এর শিক্ষাবর্ষ{" "}
            <b className="text-slate-900 tabular-nums">{toBn(ctx.session)}</b>-এ{" "}
            <b className="text-slate-900">{ctx.className}</b> শ্রেণির (রোল নং:{" "}
            <b className="text-slate-900 tabular-nums">{toBn(student.roll)}</b>
            {student.section ? `, শাখা: ${student.section}` : ""}) একজন নিয়মিত{" "}
            {ctx.genderBn}।
          </p>

          <div className="rounded-lg border border-emerald-200 border-l-4 border-l-bd-green-800 bg-emerald-50 px-4 py-2.5 print:px-5 print:py-4 space-y-1 print:space-y-2 text-xs sm:text-sm print:text-base">
            {student.dob && (
              <p className="flex items-center gap-2 text-slate-800">
                <CheckIcon size={14} className="shrink-0 text-bd-green-800" />
                <span>
                  ভর্তি রেজিস্টার অনুযায়ী জন্ম তারিখ:{" "}
                  <b className="text-slate-900 tabular-nums">
                    {formatBdDate(student.dob)}
                  </b>
                </span>
              </p>
            )}
            <p className="flex items-center gap-2 text-slate-800">
              <SparklesIcon size={14} className="shrink-0 text-amber-600" />
              <span>
                স্বভাব ও চরিত্র: <b className="text-bd-green-950">{conduct}</b>
              </span>
            </p>
          </div>

          <p>
            বিদ্যালয়ে অধ্যয়নকালীন সময়ে সে শৃঙ্খলা ও নিয়ম-কানুন মেনে চলেছে এবং রাষ্ট্র
            বা সমাজবিরোধী কোনো কাজে জড়িত নয়। {extraNote}
          </p>
        </div>
      </OfficialCertFrame>
    </div>
  );
}

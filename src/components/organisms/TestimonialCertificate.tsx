import { useState } from "react";
import { CLASS_NAMES } from "../../lib/classes";
import { toBn } from "../../lib/numerals";
import type { School, Student } from "../../types";
import { AppLogoMark, StudentAvatar } from "../atoms";

export interface TestimonialCertificateProps {
  readonly student: Student;
  readonly school?: School | undefined;
}

/**
 * Official Bangladesh Government Primary School A4 printable Testimonial (প্রত্যয়ন পত্র).
 */
export function TestimonialCertificate({
  student,
  school,
}: TestimonialCertificateProps) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const [memoNo, setMemoNo] = useState(
    `প্রত্যয়ন/${new Date().getFullYear()}/${student.classId}${String(student.roll).padStart(2, "0")}`,
  );
  const [issueDate, setIssueDate] = useState(todayIso);
  const [conduct, setConduct] = useState("উত্তম ও প্রশংসনীয়");
  const [extraNote, setExtraNote] = useState(
    "আমি তার জীবনের সার্বিক মঙ্গল ও উজ্জ্বল ভবিষ্যৎ কামনা করি।",
  );

  const schoolName = school?.name || "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়";
  const addressLine = [
    school?.village ? `গ্রাম: ${school.village}` : null,
    school?.postOffice ? `ডাকঘর: ${school.postOffice}` : null,
    school?.upazila ? `উপজেলা: ${school.upazila}` : null,
    school?.district ? `জেলা: ${school.district}` : null,
  ]
    .filter(Boolean)
    .join(" • ");
  const year = school?.academicYear || String(new Date().getFullYear());
  const className = CLASS_NAMES[student.classId] ?? `শ্রেণি ${student.classId}`;
  const headTeacher = school?.headTeacherName || school?.principalName || "";

  return (
    <div className="space-y-4">
      {/* Editable fields (hidden on print) */}
      <div className="no-print rounded-xl border border-border bg-surface-raised p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <label className="block">
          <span className="font-bold text-text-secondary">স্মারক নং</span>
          <input
            value={memoNo}
            onChange={(e) => setMemoNo(e.target.value)}
            className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
          />
        </label>
        <label className="block">
          <span className="font-bold text-text-secondary">তারিখ</span>
          <input
            type="date"
            value={issueDate}
            onChange={(e) => setIssueDate(e.target.value)}
            className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
          />
        </label>
        <label className="block">
          <span className="font-bold text-text-secondary">আচরণ ও চরিত্র</span>
          <input
            value={conduct}
            onChange={(e) => setConduct(e.target.value)}
            className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
          />
        </label>
        <label className="block">
          <span className="font-bold text-text-secondary">অতিরিক্ত মন্তব্য</span>
          <input
            value={extraNote}
            onChange={(e) => setExtraNote(e.target.value)}
            className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-text-primary min-h-[40px]"
          />
        </label>
      </div>

      {/* Printable Official Certificate */}
      <article className="mx-auto max-w-3xl bg-white text-slate-900 p-6 sm:p-10 rounded-2xl print:rounded-none border-4 border-double border-bd-green-800 shadow-md print:shadow-none">
        <div className="border border-amber-500/70 rounded-xl print:rounded-none p-5 sm:p-8 space-y-6">
          {/* Header */}
          <header className="text-center space-y-1.5 border-b-2 border-bd-green-800/30 pb-4">
            <div className="flex justify-center mb-2">
              <AppLogoMark className="w-14 h-14" />
            </div>
            <p className="text-xs font-bold text-bd-green-800">
              গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • প্রাথমিক শিক্ষা অধিদপ্তর
            </p>
            <h2 className="text-xl sm:text-2xl font-heading font-extrabold text-bd-green-950">
              {schoolName}
            </h2>
            {addressLine && (
              <p className="text-xs sm:text-sm text-slate-700 font-medium">
                {addressLine}
              </p>
            )}
            {school?.eiin && (
              <p className="text-xs text-slate-600 font-semibold">
                বিদ্যালয় কোড / EIIN: {toBn(school.eiin)}
              </p>
            )}
          </header>

          {/* Memo, Title Badge & Passport Photo */}
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="text-xs sm:text-sm font-semibold text-slate-700 space-y-1">
              <p>স্মারক নং: {memoNo}</p>
              <p>তারিখ: {toBn(issueDate)}</p>
            </div>
            <div className="mx-auto sm:mx-0">
              <span className="inline-block px-6 py-1.5 rounded-full bg-bd-green-900 text-amber-200 font-heading font-extrabold text-base sm:text-lg border-2 border-amber-400">
                প্রত্যয়ন পত্র
              </span>
            </div>
            <StudentAvatar
              name={student.name}
              photoUrl={student.photoUrl}
              size="passport"
              shape="passport"
              className="border-2 border-bd-green-800 shadow-xs"
            />
          </div>

          {/* Body Prose */}
          <div className="text-sm sm:text-base leading-relaxed text-slate-800 space-y-4 text-justify">
            <p>
              এই মর্মে প্রত্যয়ন করা যাইতেছে যে,{" "}
              <b className="text-bd-green-950">{student.name}</b>, পিতা/অভিভাবক:{" "}
              <b>{student.guardian || "........................"}</b>,
              গ্রাম/ঠিকানা:{" "}
              <b>
                {student.village ||
                  student.address ||
                  "........................"}
              </b>
              , অত্র বিদ্যালয়ের শিক্ষাবর্ষ <b>{toBn(year)}</b>-এ <b>{className}</b>{" "}
              শ্রেণির (রোল নং:{" "}
              <b className="tabular-nums">{toBn(student.roll)}</b>
              {student.section ? `, শাখা: ${student.section}` : ""}) একজন নিয়মিত
              শিক্ষার্থী।
            </p>
            {student.dob && (
              <p>
                বিদ্যালয়ের ভর্তি রেজিস্টার অনুযায়ী তার জন্ম তারিখ{" "}
                <b className="tabular-nums">{toBn(student.dob)}</b>।
              </p>
            )}
            <p>
              আমার জানামতে তার স্বভাব ও চরিত্র <b>{conduct}</b>। সে বিদ্যালয়ের
              শৃঙ্খলা ও নিয়ম-কানুন মেনে চলে এবং রাষ্ট্র বা সমাজবিরোধী কোনো কাজে জড়িত
              নয়।
            </p>
            {extraNote && <p>{extraNote}</p>}
          </div>

          {/* Seal & Signature Footer */}
          <footer className="pt-12 flex items-end justify-between gap-6 text-xs sm:text-sm">
            <div className="text-center">
              <div className="w-24 h-24 rounded-full border-2 border-dashed border-slate-400 flex items-center justify-center text-micro text-slate-500 font-semibold">
                বিদ্যালয়ের সীল
              </div>
            </div>
            <div className="text-center space-y-1 min-w-[180px]">
              <div className="border-t-2 border-slate-800 pt-1.5 font-heading font-bold text-slate-900">
                প্রধান শিক্ষক
              </div>
              {headTeacher && (
                <p className="text-xs font-semibold text-slate-700">
                  {headTeacher}
                </p>
              )}
              <p className="text-xs text-slate-600">{schoolName}</p>
            </div>
          </footer>
        </div>
      </article>
    </div>
  );
}

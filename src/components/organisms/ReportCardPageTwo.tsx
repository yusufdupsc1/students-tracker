import { findFLNRecord } from "../../lib/flnAnalytics";
import { getFLSkills } from "../../lib/flnSkills";
import { toBn } from "../../lib/numerals";
import type { ClassConfig, FLNPhaseRecord, School, Student } from "../../types";
import { SparklesIcon } from "../atoms";
import { SignatureFooter } from "../molecules/SignatureFooter";

export interface ReportCardPageTwoProps {
  readonly school: School;
  readonly student: Student;
  readonly classConfig: ClassConfig;
  readonly flnRecords: FLNPhaseRecord[];
  readonly attendancePct: number | null;
}

const SUBJECT_META = [
  {
    subject: "bangla" as const,
    label: "বাংলা",
    headerTone: "bg-emerald-50 text-emerald-950",
  },
  {
    subject: "math" as const,
    label: "গণিত",
    headerTone: "bg-sky-50 text-sky-950",
  },
  {
    subject: "english" as const,
    label: "ইংরেজি",
    headerTone: "bg-amber-50 text-amber-950",
  },
];

/**
 * Back A4 printable face organism rendering 3-subject x 10-skill FLN rubric tables.
 */
export function ReportCardPageTwo({
  school,
  student,
  classConfig,
  flnRecords,
  attendancePct,
}: ReportCardPageTwoProps) {
  return (
    <div className="report-page page-back p-4 sm:p-6 bg-white shadow-soft-lg print:p-2 print:rounded-none print:max-w-none print:w-full print:shadow-none border-2 border-bd-green-900/80 rounded-xl">
      <div className="rc-top-strip h-1.5 w-full rounded-full bg-gradient-to-r from-bd-green-900 via-amber-500 to-bd-green-900 mb-2.5 print:mb-1 print:h-1" />
      <div className="rc-back-header text-center mb-3 pb-2.5 border-b-2 border-amber-400/70">
        <p className="text-micro font-heading font-bold text-bd-green-800">
          {school.name}
        </p>
        <div className="rc-back-title inline-flex items-center gap-1.5 mt-1 px-4 py-1 rounded-full bg-bd-green-900 text-white border-2 border-amber-400 text-sm sm:text-base font-heading font-extrabold">
          <SparklesIcon size={13} className="shrink-0 text-amber-300" />
          <span>FLN রুব্রিক দক্ষতা বিস্তারিত প্রতিবেদন</span>
        </div>
        <div className="rc-back-student text-xs sm:text-sm font-bold text-slate-800 mt-1.5 flex flex-wrap items-center justify-center gap-1.5 tabular-nums">
          <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-bd-green-950">
            {student.name}
          </span>
          <span className="px-2.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-950">
            রোল: {toBn(student.roll)}
          </span>
          <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-bd-green-950">
            শ্রেণি: {classConfig.name}
          </span>
          {attendancePct != null && (
            <span className="px-2.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-950">
              উপস্থিতি: {toBn(attendancePct)}%
            </span>
          )}
        </div>
      </div>

      {SUBJECT_META.map(({ subject, label, headerTone }) => {
        const skills = getFLSkills(subject);
        const baseRec = findFLNRecord(flnRecords, student, subject, "baseline");
        const midRec = findFLNRecord(flnRecords, student, subject, "midline");
        const endRec = findFLNRecord(flnRecords, student, subject, "endline");

        return (
          <div
            key={subject}
            className="rc-fln-subject mb-3 border border-bd-green-200 rounded-lg bg-white overflow-hidden"
          >
            <div
              className={`rc-fln-subject-head px-3 py-1.5 ${headerTone} border-b border-bd-green-200 font-heading font-extrabold text-sm flex items-center gap-1.5`}
            >
              <SparklesIcon size={12} />
              <span>{label} — ১০টি দক্ষতা</span>
            </div>
            <div className="sm:hidden print:hidden bg-emerald-50/70 border-b border-bd-green-200 px-3 py-1 text-micro font-semibold text-bd-green-900 text-center">
              ডানে-বামে স্ক্রল করে সব কলাম দেখুন ↔
            </div>
            <div
              tabIndex={0}
              role="region"
              aria-label={`${label} এফএলএন দক্ষতা মূল্যায়ন টেবিল`}
              className="overflow-x-auto print:block print:overflow-visible"
            >
              <table className="w-full min-w-[520px] print:min-w-0 table-fixed text-center border-collapse text-xs sm:text-sm">
                <thead className="bg-bd-green-50 border-b border-bd-green-200">
                  <tr>
                    <th className="sticky left-0 z-10 bg-bd-green-50 print:static print:bg-transparent w-[44%] px-3 py-1.5 text-left font-extrabold text-slate-800 border-r border-bd-green-100">
                      দক্ষতা
                    </th>
                    <th className="w-[11%] px-2 py-1.5 font-extrabold text-slate-800 border-r border-bd-green-100">
                      পূর্ণমান
                    </th>
                    <th className="w-[15%] px-2 py-1.5 font-extrabold text-slate-800 border-r border-bd-green-100">
                      বেইজলাইন
                    </th>
                    <th className="w-[15%] px-2 py-1.5 font-extrabold text-slate-800 border-r border-bd-green-100">
                      মিডলাইন
                    </th>
                    <th className="w-[15%] px-2 py-1.5 font-extrabold text-slate-800">
                      এন্ডলাইন
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {skills.map((skill) => {
                    const renderScore = (val: number | null | undefined) => {
                      if (val == null)
                        return (
                          <span className="font-bold text-slate-600">—</span>
                        );
                      const pct = (val / skill.maxScore) * 100;
                      const cls =
                        pct < 40 ? "text-rose-700" : "text-bd-green-800";
                      return (
                        <span className={`font-bold ${cls}`}>
                          {toBn(val)} ({toBn(pct.toFixed(0))}%)
                        </span>
                      );
                    };
                    return (
                      <tr
                        key={skill.key}
                        className="even:bg-slate-50/60 hover:bg-gray-50 transition-colors"
                      >
                        <td className="rc-fln-skill-cell sticky left-0 bg-white print:static print:bg-transparent px-3 py-1.5 text-left text-xs sm:text-sm font-bold text-gray-900 border-r border-slate-200">
                          {skill.label}
                        </td>
                        <td className="px-2 py-1.5 text-xs sm:text-sm font-semibold text-slate-700 border-r border-slate-200">
                          {toBn(skill.maxScore)}
                        </td>
                        <td className="px-2 py-1.5 text-xs sm:text-sm border-r border-slate-200">
                          {renderScore(baseRec?.scores?.[skill.key])}
                        </td>
                        <td className="px-2 py-1.5 text-xs sm:text-sm border-r border-slate-200">
                          {renderScore(midRec?.scores?.[skill.key])}
                        </td>
                        <td className="px-2 py-1.5 text-xs sm:text-sm">
                          {renderScore(endRec?.scores?.[skill.key])}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}

      <p className="rc-fln-note mt-2.5 text-xs font-semibold text-gray-700 text-center">
        লাল নম্বর → ৪০% এর নিচে (অতিরিক্ত সহায়তা প্রয়োজন) • সবুজ নম্বর → ৪০% বা তার
        উপরে (সন্তোষজনক)
      </p>

      <SignatureFooter
        classTeacherName={school.classTeacherName}
        headTeacherName={school.headTeacherName || school.principalName}
        headTeacherSignatureUrl={school.headTeacherSignatureUrl}
        schoolSealUrl={school.schoolSealUrl}
        className="mt-5"
      />
    </div>
  );
}

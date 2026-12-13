import { validateLogoDataUrl } from "../../lib/sanitization";
import type { AnnualSummary } from "../../lib/calculations";
import type { ClassConfig, School, Student } from "../../types";
import { AchievementBadge } from "../atoms";
import { ReportAnnualSummaryStrip } from "./ReportAnnualSummaryStrip";

export interface ReportStudentHeaderProps {
  readonly school: School;
  readonly student: Student;
  readonly classConfig: ClassConfig;
  readonly examName: string;
  readonly isAnnual: boolean;
  readonly rank: number | undefined;
  readonly attendancePct: number | null;
  readonly presentDays: number;
  readonly totalDays: number;
  readonly grade: string;
  readonly gpa: number;
  readonly annualSummary: AnnualSummary | null;
}

/**
 * School crest header, student metadata grid, and annual comparison organism for ReportCard Page 1.
 */
export function ReportStudentHeader({
  school,
  student,
  classConfig,
  examName,
  isAnnual,
  rank,
  attendancePct,
  presentDays,
  totalDays,
  grade,
  gpa,
  annualSummary,
}: ReportStudentHeaderProps) {
  const safeLogoUrl = validateLogoDataUrl(school.logoUrl);

  return (
    <>
      <div className="rc-header text-center relative pb-2.5 border-b-2 border-amber-400/60">
        {safeLogoUrl && (
          <img
            src={safeLogoUrl}
            alt={`School crest: ${school.name}`}
            className="rc-crest mx-auto h-12 sm:h-14 w-auto object-contain mb-1.5 print:h-11 print:w-auto"
          />
        )}
        <div className="rc-school-name text-2xl sm:text-3xl font-heading font-extrabold text-bd-green-950 tracking-tight">
          {school.name}
        </div>
        <div className="rc-school-address text-sm sm:text-base font-semibold text-slate-700 mt-0.5">
          {school.village ? `গ্রাম: ${school.village}` : ""}
          {school.postOffice ? `, পোস্ট: ${school.postOffice}` : ""}
          {school.upazila ? `, উপজেলা: ${school.upazila}` : ""}
          {school.district ? `, জেলা: ${school.district}` : ""}
        </div>
        <div className="rc-school-meta text-sm text-slate-700 font-semibold mt-0.5 flex items-center justify-center gap-3 flex-wrap">
          <span>
            EIIN:{" "}
            <b className="text-bd-green-900 font-extrabold">
              {school.eiin || "১১০৫৪০"}
            </b>
          </span>
          <span>•</span>
          <span>
            শিক্ষাবর্ষ:{" "}
            <b className="text-bd-green-900 font-extrabold">
              {school.academicYear || "২০২৬"}
            </b>
          </span>
          <span>•</span>
          <span>
            মেয়াদ:{" "}
            <b className="text-bd-green-900 font-extrabold">
              {school.session || "২০২৬-২০২৭"}
            </b>
          </span>
        </div>
        <div
          lang="en"
          className="rc-title-pill mt-2 inline-flex items-center gap-2 px-5 py-1 rounded-full bg-gradient-to-r from-bd-green-900 via-bd-green-800 to-bd-green-900 text-gold font-heading text-sm sm:text-base font-extrabold tracking-wider shadow-sm border border-amber-400/40"
        >
          <span>◆</span>
          <span>
            {isAnnual
              ? "ANNUAL PROGRESS & PROMOTION RECORD"
              : "ACADEMIC PROGRESS REPORT"}
          </span>
          <span>◆</span>
        </div>
        <div className="rc-class-line mt-2 text-sm sm:text-base font-bold flex items-center justify-center gap-2.5 flex-wrap">
          <span
            className={`px-3 py-0.5 rounded-lg border font-extrabold text-xs sm:text-sm ${
              isAnnual
                ? "bg-bd-green-900 text-gold border-amber-400/40"
                : "bg-bd-green-50 text-bd-green-950 border-bd-green-300"
            }`}
          >
            {examName}
          </span>
          <span className="text-slate-500">•</span>
          <span className="text-slate-800">
            শ্রেণি:{" "}
            <b className="text-bd-green-950 font-extrabold">
              {classConfig.name}
            </b>
          </span>
        </div>
      </div>

      <div className="rc-info-card mt-2.5 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 border-2 border-bd-green-200 rounded-xl p-2.5 bg-gradient-to-r from-bd-green-50/40 via-white to-amber-50/30 print:flex-row print:items-center">
        <div className="rc-info-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-sm sm:text-base flex-1 min-w-0 print:grid-cols-3">
          {[
            {
              label: "শিক্ষার্থীর নাম",
              val: student.name,
              extra: "text-bd-green-950 font-extrabold",
            },
            {
              label: "রোল নম্বর",
              val: student.roll,
              extra: "text-bd-green-950 font-extrabold tabular-nums",
            },
            {
              label: "মেধাক্রম (Rank)",
              val: rank ?? "—",
              extra: "text-bd-green-950 font-extrabold tabular-nums",
            },
            {
              label: "অভিভাবকের নাম",
              val: student.guardian || "—",
              extra: "text-gray-900 font-bold",
            },
            {
              label: "গ্রাম / ঠিকানা",
              val: student.village || "—",
              extra: "text-gray-900 font-bold",
            },
          ].map((item) => (
            <div
              key={item.label}
              className="bg-white px-3 py-1.5 rounded-lg border border-bd-green-100 shadow-2xs"
            >
              <span className="text-slate-600 font-bold block text-xs sm:text-sm">
                {item.label}
              </span>
              <b className={`text-sm sm:text-base ${item.extra}`}>{item.val}</b>
            </div>
          ))}
          <div className="bg-white px-3 py-1.5 rounded-lg border border-bd-green-100 shadow-2xs">
            <span className="text-slate-600 font-bold block text-xs sm:text-sm">
              উপস্থিতির হার
            </span>
            <b
              className={`text-sm sm:text-base font-extrabold tabular-nums ${
                attendancePct == null
                  ? "text-bd-green-950"
                  : attendancePct >= 90
                    ? "text-emerald-700"
                    : attendancePct >= 75
                      ? "text-amber-700"
                      : "text-rose-700"
              }`}
            >
              {attendancePct != null ? `${attendancePct}%` : "—"}
              {totalDays > 0 && (
                <span className="text-xs font-semibold text-slate-600 ml-1">
                  ({presentDays}/{totalDays} দিন)
                </span>
              )}
            </b>
          </div>
        </div>
        <div className="rc-achievement w-full lg:w-[180px] print:w-[180px] shrink-0 flex flex-col items-center justify-center p-2 pt-3 lg:pt-2 border-t lg:border-t-0 lg:border-l print:border-t-0 print:border-l border-bd-green-100 text-center">
          <span className="text-xs sm:text-sm text-slate-700 font-bold mb-1.5">
            অ্যাকাডেমিক সম্মাননা
          </span>
          <AchievementBadge grade={grade} gpa={gpa} />
        </div>
      </div>

      {isAnnual && annualSummary && (
        <ReportAnnualSummaryStrip annualSummary={annualSummary} />
      )}
    </>
  );
}

import { toBn } from "../../lib/numerals";
import { validateLogoDataUrl } from "../../lib/sanitization";
import type { ClassConfig, School, Student } from "../../types";

export interface ReportStudentHeaderProps {
  readonly school: School;
  readonly student: Student;
  readonly classConfig: ClassConfig;
  readonly activeTerm: "term1" | "term2" | "term3" | "annual";
  readonly rank: number | undefined;
  readonly attendancePct: number | null;
  readonly presentDays: number;
  readonly totalDays: number;
  readonly grade: string;
  readonly gpa: number;
  readonly result: string;
}

const TERM_PILLS: {
  key: "term1" | "term2" | "term3" | "annual";
  label: string;
}[] = [
  { key: "term1", label: "১ম প্রান্তিক" },
  { key: "term2", label: "২য় প্রান্তিক" },
  { key: "term3", label: "৩য় প্রান্তিক" },
  { key: "annual", label: "বার্ষিক গড়" },
];

function honorLabel(
  grade: string,
  gpa: number,
  result: string,
): {
  title: string;
  tone: string;
} {
  if (result === "Pass" && gpa >= 5) {
    return {
      title: "অসাধারণ কৃতিত্ব (A+)",
      tone: "bg-emerald-100 text-bd-green-950",
    };
  }
  if (result === "Pass" && gpa >= 4) {
    return {
      title: "কৃতিত্বপূর্ণ ফলাফল",
      tone: "bg-emerald-50 text-bd-green-900",
    };
  }
  if (result === "Pass" && gpa >= 3) {
    return {
      title: "সন্তোষজনক অগ্রগতি",
      tone: "bg-amber-50 text-amber-950",
    };
  }
  if (result === "Pass" && grade !== "F") {
    return {
      title: "উত্তীর্ণ (আরও উন্নতি সম্ভব)",
      tone: "bg-amber-50 text-amber-950",
    };
  }
  return {
    title: "উন্নতি প্রয়োজন",
    tone: "bg-rose-200/80 text-rose-950",
  };
}

/**
 * Government-style primary school banner header, term pill strip, and 3x2 student info grid.
 */
export function ReportStudentHeader({
  school,
  student,
  classConfig,
  activeTerm,
  rank,
  attendancePct,
  presentDays,
  totalDays,
  grade,
  gpa,
  result,
}: ReportStudentHeaderProps) {
  const safeLogoUrl = validateLogoDataUrl(school.logoUrl);
  const honor = honorLabel(grade, gpa, result);

  const addressParts = [
    school.village ? `গ্রাম: ${school.village}` : "",
    school.postOffice ? `পোস্ট: ${school.postOffice}` : "",
    school.upazila ? `উপজেলা: ${school.upazila}` : "",
    school.district ? `জেলা: ${school.district}` : "",
  ].filter(Boolean);

  return (
    <>
      {/* Top Sovereign Bottle-Green Banner */}
      <div className="rc-header -mx-4 -mt-4 sm:-mx-6 sm:-mt-6 print:mx-0 print:mt-0 overflow-hidden">
        <div className="rc-banner-top bg-bd-green-900 text-white text-center px-4 pt-4 pb-5 print:pt-2.5 print:pb-3.5">
          {safeLogoUrl && (
            <img
              src={safeLogoUrl}
              alt={`School crest: ${school.name}`}
              className="rc-crest mx-auto h-10 sm:h-12 w-auto object-contain mb-1.5 print:h-9"
            />
          )}
          <div className="rc-school-name text-xl sm:text-2xl font-heading font-extrabold tracking-tight text-white">
            {school.name}
          </div>
          {addressParts.length > 0 && (
            <div className="rc-school-address text-xs sm:text-sm font-medium text-emerald-100 mt-0.5">
              {addressParts.join(", ")}
            </div>
          )}
          <div className="rc-school-meta text-xs sm:text-sm text-emerald-100 font-semibold mt-0.5 flex items-center justify-center gap-2 flex-wrap tabular-nums">
            <span>EIIN: {toBn(school.eiin || "110540")}</span>
            <span>•</span>
            <span>শিক্ষাবর্ষ: {toBn(school.academicYear || "2026")}</span>
            <span>•</span>
            <span>মেয়াদ: {toBn(school.session || "2026-2027")}</span>
          </div>
        </div>

        {/* Soft Mint Sub-Band with Centered Report Pill & Term Pills */}
        <div className="rc-banner-sub bg-emerald-100/80 border-b-2 border-bd-green-800 px-3 pt-4 pb-2.5 text-center relative print:pt-3 print:pb-1.5">
          <div className="rc-title-pill -mt-7 mb-2 inline-flex items-center justify-center px-5 py-1 rounded-full bg-white text-bd-green-950 font-heading text-xs sm:text-sm font-extrabold shadow-sm border border-bd-green-200 print:-mt-5 print:mb-1.5">
            শিখন অগ্রগতি প্রতিবেদন (রিপোর্ট কার্ড)
          </div>

          <div className="rc-class-line flex items-center justify-center gap-1.5 sm:gap-2 flex-wrap">
            <span className="px-3 py-0.5 rounded-full bg-white text-bd-green-950 border border-bd-green-300 font-heading font-bold text-xs">
              শ্রেণি: {classConfig.name}
            </span>
            {TERM_PILLS.map((pill) => {
              const isActive = activeTerm === pill.key;
              return (
                <span
                  key={pill.key}
                  className={`px-3 py-0.5 rounded-full font-heading font-bold text-xs border ${
                    isActive
                      ? "bg-bd-green-900 text-white border-bd-green-900 shadow-2xs"
                      : "bg-white text-bd-green-900 border-bd-green-200"
                  }`}
                >
                  {pill.label}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {/* Student Demographic 3x2 Table + Right Academic Honor Panel */}
      <div className="rc-info-card mt-3 border border-bd-green-700/60 rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-4 print:grid-cols-4 bg-white">
        <div className="rc-info-grid lg:col-span-3 print:col-span-3 grid grid-cols-2 sm:grid-cols-3 print:grid-cols-3 divide-x divide-y divide-bd-green-700/30 text-xs sm:text-sm">
          <div className="px-2.5 py-1.5 bg-bd-green-50/30">
            <span className="text-slate-600 font-semibold block text-xs">
              শিক্ষার্থীর নাম:
            </span>
            <b className="text-gray-950 font-heading font-extrabold">
              {student.name}
            </b>
          </div>
          <div className="px-2.5 py-1.5 bg-bd-green-50/30">
            <span className="text-slate-600 font-semibold block text-xs">
              রোল নম্বর:
            </span>
            <b className="text-gray-950 font-heading font-extrabold tabular-nums">
              {toBn(student.roll)}
            </b>
          </div>
          <div className="px-2.5 py-1.5 bg-bd-green-50/30">
            <span className="text-slate-600 font-semibold block text-xs">
              মেধাক্রম:
            </span>
            <b className="text-gray-950 font-heading font-extrabold tabular-nums">
              {rank != null ? toBn(rank) : "—"}
            </b>
          </div>
          <div className="px-2.5 py-1.5 bg-bd-green-50/20">
            <span className="text-slate-600 font-semibold block text-xs">
              অভিভাবকের নাম:
            </span>
            <b className="text-gray-900 font-bold">{student.guardian || "—"}</b>
          </div>
          <div className="px-2.5 py-1.5 bg-bd-green-50/20">
            <span className="text-slate-600 font-semibold block text-xs">
              গ্রাম / ঠিকানা:
            </span>
            <b className="text-gray-900 font-bold">
              {student.village || student.address || "—"}
            </b>
          </div>
          <div className="px-2.5 py-1.5 bg-bd-green-50/20">
            <span className="text-slate-600 font-semibold block text-xs">
              উপস্থিতির হার:
            </span>
            <b className="text-gray-950 font-extrabold tabular-nums">
              {attendancePct != null ? `${toBn(attendancePct)}%` : "—"}
              {totalDays > 0 && (
                <span className="font-semibold text-slate-700 ml-1">
                  ({toBn(presentDays)}/{toBn(totalDays)} দিন)
                </span>
              )}
            </b>
          </div>
        </div>

        <div
          className={`rc-achievement flex flex-col items-center justify-center p-2.5 text-center border-t lg:border-t-0 lg:border-l print:border-t-0 print:border-l border-bd-green-700/40 ${honor.tone}`}
        >
          <span className="text-xs font-semibold opacity-85">
            অ্যাকাডেমিক সম্মাননা:
          </span>
          <b className="font-heading font-extrabold text-sm sm:text-base mt-0.5 leading-snug">
            {honor.title}
          </b>
        </div>
      </div>
    </>
  );
}

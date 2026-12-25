import { AppLogoMark } from "../atoms/AppLogoMark";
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

/**
 * Sovereign Bangladesh Government Primary School executive banner header
 * aligned with NCTB 2026 Assessment Guideline, zero-overflow emblem & official seal,
 * term pill strip, and 3x2 student info grid.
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
      {/* Top Sovereign Bottle-Green & Royal Gold Official Banner */}
      <div className="rc-header -mx-4 -mt-4 sm:-mx-6 sm:-mt-6 print:mx-0 print:mt-0 overflow-hidden">
        <div className="rc-banner-top relative bg-gradient-to-br from-bd-green-950 via-bd-green-900 to-bd-green-800 text-white px-4 sm:px-6 pt-4 pb-6 border-b-2 border-amber-400/80 print:px-4 print:pt-2.5 print:pb-4">
          <div className="grid grid-cols-1 sm:grid-cols-[104px_1fr_104px] print:grid-cols-[96px_1fr_96px] items-center gap-2.5 sm:gap-3">
            {/* Left: Official Government Primary Education SVG Emblem (zero clipping) */}
            <div className="flex justify-center sm:justify-start print:justify-start shrink-0">
              <div className="rc-crest-ring inline-flex items-center justify-center rounded-2xl bg-white/10 p-1.5 ring-2 ring-amber-300/75 shadow-md print:p-1 print:rounded-xl shrink-0">
                {safeLogoUrl ? (
                  <img
                    src={safeLogoUrl}
                    alt={`School crest: ${school.name}`}
                    className="rc-crest h-11 w-11 sm:h-12 sm:w-12 object-contain rounded-xl print:h-10 print:w-10 shrink-0"
                  />
                ) : (
                  <AppLogoMark
                    size={48}
                    glow={false}
                    alt={`সরকারি প্রাথমিক শিক্ষা লোগো — ${school.name}`}
                    className="rc-crest h-11 w-11 sm:h-12 sm:w-12 print:h-10 print:w-10 shrink-0"
                  />
                )}
              </div>
            </div>

            {/* Center: Institutional Eyebrow, School Title & Official Metadata */}
            <div className="text-center min-w-0 px-1">
              <div className="rc-gov-eyebrow text-micro sm:text-xs font-heading font-bold tracking-wide text-amber-200 leading-snug">
                গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • প্রাথমিক শিক্ষা অধিদপ্তর
              </div>
              <div className="rc-school-name text-xl sm:text-2xl font-heading font-extrabold tracking-tight text-white mt-0.5 leading-tight break-words">
                {school.name}
              </div>
              {addressParts.length > 0 && (
                <div className="rc-school-address text-xs sm:text-sm font-medium text-emerald-100/95 mt-0.5 leading-snug">
                  {addressParts.join(", ")}
                </div>
              )}
              <div className="rc-school-meta text-xs text-emerald-100 font-semibold mt-1 flex items-center justify-center gap-2 flex-wrap tabular-nums">
                <span className="px-2 py-0.5 rounded bg-white/10 border border-white/15 whitespace-nowrap">
                  EIIN: {toBn(school.eiin || "110540")}
                </span>
                <span className="text-amber-300">•</span>
                <span className="whitespace-nowrap">
                  শিক্ষাবর্ষ: {toBn(school.academicYear || "2026")}
                </span>
                <span className="text-amber-300">•</span>
                <span className="whitespace-nowrap">
                  মেয়াদ: {toBn(school.session || "2026-2027")}
                </span>
              </div>
            </div>

            {/* Right: Overflow-proof Official Institutional Shield Badge */}
            <div className="hidden sm:flex print:flex justify-end shrink-0">
              <div className="rc-official-seal inline-flex flex-col items-center justify-center min-w-[88px] px-2.5 py-1.5 rounded-xl border border-amber-300/75 bg-bd-green-950/75 text-center shadow-inner print:min-w-[82px] print:px-2 print:py-1">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-bd-red-500 ring-1 ring-amber-300/80 shrink-0"
                  />
                  <span className="text-xs font-heading font-extrabold text-amber-200 leading-none tabular-nums">
                    {toBn(school.academicYear || "2026")}
                  </span>
                </span>
                <span className="text-micro font-heading font-bold text-emerald-100/95 leading-tight mt-1 whitespace-nowrap">
                  অফিশিয়াল কপি
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Soft Ivory-Mint Sub-Band with Gold-Trimmed Floating Title Pill & Term Pills */}
        <div className="rc-banner-sub bg-gradient-to-b from-emerald-50/95 to-white border-b border-bd-green-700/35 px-3 pt-4 pb-2.5 text-center relative print:pt-3 print:pb-1.5">
          <div className="rc-title-pill -mt-7 mb-2 inline-flex items-center justify-center gap-2 px-5 py-1 rounded-full bg-white text-bd-green-950 font-heading text-xs sm:text-sm font-extrabold shadow-sm border-2 border-amber-400/75 ring-1 ring-bd-green-800/20 print:-mt-5 print:mb-1.5">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-bd-red-600 shrink-0"
            />
            <span>শিখন অগ্রগতি প্রতিবেদন (এনসিটিবি নির্দেশিকা ২০২৬)</span>
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-bd-green-700 shrink-0"
            />
          </div>

          <div className="rc-class-line flex items-center justify-center gap-1.5 sm:gap-2 flex-wrap">
            <span className="px-3 py-0.5 rounded-full bg-emerald-50 text-bd-green-950 border border-bd-green-700/40 font-heading font-extrabold text-xs whitespace-nowrap">
              শ্রেণি: {classConfig.name}
            </span>
            {TERM_PILLS.map((pill) => {
              const isActive = activeTerm === pill.key;
              return (
                <span
                  key={pill.key}
                  className={`px-3 py-0.5 rounded-full font-heading font-bold text-xs border whitespace-nowrap ${
                    isActive
                      ? "bg-bd-green-900 text-white border-amber-400/80 shadow-2xs"
                      : "bg-white text-bd-green-900 border-bd-green-700/25"
                  }`}
                >
                  {pill.label}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {/* Student Demographic 3x2 Table + Right Executive Academic Honor Panel */}
      <div className="rc-info-card mt-3 border border-bd-green-800/45 rounded-lg overflow-hidden grid grid-cols-1 lg:grid-cols-4 print:grid-cols-4 bg-white shadow-2xs print:shadow-none">
        <div className="rc-info-grid lg:col-span-3 print:col-span-3 grid grid-cols-2 sm:grid-cols-3 print:grid-cols-3 divide-x divide-y divide-bd-green-700/25 text-xs sm:text-sm">
          <div className="px-3 py-1.5 bg-emerald-50/35">
            <span className="text-slate-600 font-semibold block text-xs">
              শিক্ষার্থীর নাম
            </span>
            <b className="text-gray-950 font-heading font-extrabold">
              {student.name}
            </b>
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
    </>
  );
}

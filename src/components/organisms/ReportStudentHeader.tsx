import { AppLogoMark } from "../atoms/AppLogoMark";
import { ReportStudentInfoCard } from "../molecules/ReportStudentInfoCard";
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

/**
 * Print-friendly Sovereign Paper & Royal Emerald-Gold Report Card header
 * aligned with NCTB 2026 Assessment Guideline, preserving original DPE emblem,
 * low-ink archival white canvas, crisp metadata chips, and 3x2 student info grid.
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

  const addressParts = [
    school.village ? `গ্রাম: ${school.village}` : "",
    school.postOffice ? `পোস্ট: ${school.postOffice}` : "",
    school.upazila ? `উপজেলা: ${school.upazila}` : "",
    school.district ? `জেলা: ${school.district}` : "",
  ].filter(Boolean);

  return (
    <>
      {/* Print-Friendly Sovereign Paper Header */}
      <div className="rc-header -mx-4 -mt-4 sm:-mx-6 sm:-mt-6 print:mx-0 print:mt-0 overflow-hidden bg-white">
        {/* Top Royal Emerald & Burnished Gold Sovereign Accent Bar */}
        <div
          aria-hidden="true"
          className="h-1.5 w-full bg-gradient-to-r from-bd-green-900 via-amber-500 to-bd-green-900 print:h-1"
        />

        <div className="rc-banner-top relative bg-white text-slate-900 px-4 sm:px-6 pt-4 pb-3.5 border-b-2 border-amber-400/80 print:px-3 print:pt-2 print:pb-2">
          <div className="grid grid-cols-1 sm:grid-cols-[92px_1fr_92px] print:grid-cols-[84px_1fr_84px] items-center gap-2.5 sm:gap-3">
            {/* Left: Original Government Primary Education SVG Emblem */}
            <div className="flex justify-center sm:justify-start print:justify-start shrink-0">
              <div className="rc-crest-ring inline-flex items-center justify-center rounded-2xl bg-emerald-50 p-1.5 border-2 border-amber-500/80 shadow-xs print:p-1 print:rounded-xl shrink-0">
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

            {/* Center: Institutional Eyebrow, School Title & Print-Safe Metadata */}
            <div className="text-center min-w-0 px-1">
              <div className="rc-gov-eyebrow text-micro sm:text-xs font-heading font-bold tracking-wide text-bd-green-800 leading-snug">
                গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • প্রাথমিক শিক্ষা অধিদপ্তর
              </div>
              <div className="rc-school-name text-xl sm:text-2xl font-heading font-extrabold tracking-tight text-bd-green-950 mt-0.5 leading-tight break-words">
                {school.name}
              </div>
              {addressParts.length > 0 && (
                <div className="rc-school-address text-xs sm:text-sm font-semibold text-slate-700 mt-0.5 leading-snug">
                  {addressParts.join(" • ")}
                </div>
              )}
              <div className="rc-school-meta text-micro sm:text-xs font-bold mt-1.5 flex items-center justify-center gap-1.5 flex-wrap tabular-nums">
                {school.eiin && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-bd-green-950 border border-emerald-200 whitespace-nowrap">
                    EIIN: {toBn(school.eiin)}
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-950 border border-amber-200 whitespace-nowrap">
                  শিক্ষাবর্ষ: {toBn(school.academicYear || "2026")}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-bd-green-950 border border-emerald-200 whitespace-nowrap">
                  মেয়াদ: {toBn(school.session || "2026-2027")}
                </span>
              </div>
            </div>

            {/* Right: Crisp Low-Ink Official Academic Copy Seal */}
            <div className="hidden sm:flex print:flex justify-end shrink-0">
              <div className="rc-official-seal inline-flex flex-col items-center justify-center sm:min-w-[84px] px-2.5 py-1.5 rounded-xl border-2 border-amber-400/80 bg-amber-50 text-center print:min-w-[78px] print:px-2 print:py-1">
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-bd-red-600 shrink-0"
                  />
                  <span className="text-xs font-heading font-extrabold text-bd-green-950 leading-none tabular-nums">
                    {toBn(school.academicYear || "2026")}
                  </span>
                </span>
                <span className="text-micro font-heading font-bold text-amber-900 leading-tight mt-1 whitespace-nowrap">
                  অফিশিয়াল কপি
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Crisp Ivory-Emerald Title Ribbon & Term Selector Strip */}
        <div className="rc-banner-sub bg-emerald-50 border-b border-emerald-200 px-3 py-2.5 text-center space-y-2 print:py-1.5 print:space-y-1">
          <div>
            <div className="rc-title-pill inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-1 rounded-full bg-bd-green-900 text-white font-heading text-xs sm:text-sm font-extrabold border-2 border-amber-400 shadow-2xs text-center leading-snug">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-amber-300 shrink-0"
              />
              <span>শিখন অগ্রগতি প্রতিবেদন (এনসিটিবি নির্দেশিকা ২০২৬)</span>
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-amber-300 shrink-0"
              />
            </div>
          </div>

          <div className="rc-class-line flex items-center justify-center gap-1.5 sm:gap-2 flex-wrap">
            <span className="px-3 py-0.5 rounded-full bg-amber-50 text-amber-950 border border-amber-300 font-heading font-extrabold text-xs whitespace-nowrap">
              শ্রেণি: {classConfig.name}
            </span>
            {TERM_PILLS.map((pill) => {
              const isActive = activeTerm === pill.key;
              return (
                <span
                  key={pill.key}
                  className={`px-3 py-0.5 rounded-full font-heading font-bold text-xs border whitespace-nowrap ${
                    isActive
                      ? "bg-bd-green-900 text-white border-amber-400 shadow-2xs"
                      : "bg-white text-bd-green-950 border-emerald-200"
                  }`}
                >
                  {pill.label}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      <ReportStudentInfoCard
        student={student}
        rank={rank}
        attendancePct={attendancePct}
        presentDays={presentDays}
        totalDays={totalDays}
        grade={grade}
        gpa={gpa}
        result={result}
      />
    </>
  );
}

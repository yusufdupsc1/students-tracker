import type { ReactNode } from "react";
import { toBn } from "../../lib/numerals";
import type { ResolvedDocumentContext } from "../../lib/studentDocuments";
import { AppLogoMark, ShieldCheckIcon, StudentAvatar } from "../atoms";

export interface OfficialCertFrameProps {
  readonly ctx: ResolvedDocumentContext;
  readonly studentName: string;
  readonly studentPhotoUrl?: string | undefined;
  readonly badgeTitle: string;
  readonly badgeSubtitle: string;
  readonly serialLabel: string;
  readonly serialValue: string;
  readonly dateLabel: string;
  readonly dateValue: string;
  readonly children: ReactNode;
}

/**
 * Print-friendly archival ivory-white, royal emerald & burnished gold A4 certificate frame
 * with dark-mode paper isolation, full-width responsive title ribbon, dynamic crest, and signature block.
 */
export function OfficialCertFrame({
  ctx,
  studentName,
  studentPhotoUrl,
  badgeTitle,
  badgeSubtitle,
  serialLabel,
  serialValue,
  dateLabel,
  dateValue,
  children,
}: OfficialCertFrameProps) {
  return (
    <article className="doc-cert-sheet relative mx-auto w-full max-w-3xl overflow-hidden bg-white text-slate-900 p-2.5 sm:p-6 print:p-4 rounded-2xl print:rounded-none border-4 border-double border-bd-green-900 shadow-lg print:shadow-none">
      {/* Inner Burnished Gold Ornamental Frame */}
      <div className="relative bg-white border-2 border-amber-500/80 rounded-xl print:rounded-none p-3.5 sm:p-7 print:p-6 space-y-4 sm:space-y-5 print:space-y-4">
        {/* Corner Emerald Accents */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1.5 left-1.5 w-4 h-4 border-t-2 border-l-2 border-bd-green-900"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1.5 right-1.5 w-4 h-4 border-t-2 border-r-2 border-bd-green-900"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 left-1.5 w-4 h-4 border-b-2 border-l-2 border-bd-green-900"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 right-1.5 w-4 h-4 border-b-2 border-r-2 border-bd-green-900"
        />

        {/* Subtle Centered Watermark */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-5"
        >
          <AppLogoMark className="w-56 h-56" />
        </div>

        {/* Dynamic Official Header */}
        <header className="relative text-center space-y-1 border-b-2 border-amber-400/70 pb-3">
          <div className="flex justify-center mb-1.5">
            {ctx.schoolLogoUrl ? (
              <img
                src={ctx.schoolLogoUrl}
                alt={ctx.schoolName}
                className="w-12 h-12 sm:w-14 sm:h-14 object-contain rounded-full border-2 border-amber-500/80 bg-white p-1 shadow-xs"
              />
            ) : (
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-emerald-50 border-2 border-amber-500/80 p-1.5 flex items-center justify-center shadow-xs">
                <AppLogoMark className="w-9 h-9 sm:w-11 sm:h-11" />
              </div>
            )}
          </div>
          <p className="text-xs font-bold tracking-wide text-bd-green-800">
            গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • প্রাথমিক শিক্ষা অধিদপ্তর
          </p>
          <h2 className="text-base sm:text-2xl font-heading font-extrabold text-bd-green-950 break-words leading-snug">
            {ctx.schoolName}
          </h2>
          {ctx.addressLine && (
            <p className="text-xs sm:text-sm text-slate-700 font-semibold break-words">
              {ctx.addressLine}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-micro sm:text-xs font-semibold text-slate-600 tabular-nums">
            {ctx.eiin && <span>EIIN / কোড: {toBn(ctx.eiin)}</span>}
            {ctx.establishedYear && (
              <span>স্থাপিত: {toBn(ctx.establishedYear)}</span>
            )}
            {ctx.schoolPhone && <span>ফোন: {toBn(ctx.schoolPhone)}</span>}
          </div>
        </header>

        {/* Full-Width Responsive Print-Friendly Title Ribbon */}
        <div className="relative text-center space-y-1">
          <div className="inline-flex max-w-full flex-wrap items-center justify-center gap-1.5 px-4 sm:px-6 py-2 rounded-xl bg-emerald-50 border-2 border-bd-green-800 text-bd-green-950 font-heading font-extrabold text-sm sm:text-lg leading-snug shadow-xs">
            <ShieldCheckIcon size={16} className="shrink-0 text-amber-700" />
            <span className="break-words">{badgeTitle}</span>
          </div>
          <p className="text-micro sm:text-xs font-bold tracking-wider uppercase text-amber-900">
            {badgeSubtitle}
          </p>
        </div>

        {/* Serial Metadata & Passport Photo Row */}
        <div className="relative flex flex-col sm:flex-row print:flex-row items-center sm:items-end print:items-end justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="w-full sm:w-auto text-xs sm:text-sm font-semibold text-slate-700 space-y-1 text-center sm:text-left print:text-left">
            <p className="break-words">
              <span className="text-slate-500">{serialLabel}:</span>{" "}
              <b className="text-slate-900">{serialValue}</b>
            </p>
            <p className="tabular-nums">
              <span className="text-slate-500">{dateLabel}:</span>{" "}
              <b className="text-slate-900">{toBn(dateValue)}</b>
            </p>
          </div>

          <div className="flex justify-center sm:justify-end print:justify-end shrink-0">
            <StudentAvatar
              name={studentName}
              photoUrl={studentPhotoUrl}
              size="passport"
              shape="passport"
              className="border-2 border-bd-green-900 ring-2 ring-amber-400/70 shadow-xs bg-white"
            />
          </div>
        </div>

        {/* Dynamic Certificate Content */}
        <div className="relative">{children}</div>

        {/* Official Signature & Seal Block */}
        <div className="relative pt-8 print:pt-6 flex flex-col sm:flex-row print:flex-row items-center sm:items-end print:items-end justify-between gap-6 sm:gap-4 text-xs sm:text-sm">
          {ctx.classTeacherName ? (
            <div className="w-full sm:w-auto text-center sm:min-w-[130px] print:min-w-[130px] space-y-0.5">
              <div className="border-t-2 border-slate-700 pt-1 font-heading font-bold text-slate-900">
                শ্রেণি শিক্ষক
              </div>
              <p className="text-micro font-semibold text-slate-700">
                {ctx.classTeacherName}
              </p>
            </div>
          ) : null}

          {ctx.schoolSealUrl ? (
            <div className="w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center shrink-0">
              <img
                src={ctx.schoolSealUrl}
                alt="বিদ্যালয়ের অফিসিয়াল সীল"
                className="max-w-full max-h-full object-contain"
              />
            </div>
          ) : (
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full border-2 border-dashed border-bd-green-800/50 bg-emerald-50 flex items-center justify-center text-micro text-bd-green-900 font-bold text-center px-2 shrink-0">
              বিদ্যালয়ের সীল
            </div>
          )}

          <div className="w-full sm:w-auto text-center sm:min-w-[160px] print:min-w-[160px] space-y-0.5">
            {ctx.headTeacherSignatureUrl && (
              <img
                src={ctx.headTeacherSignatureUrl}
                alt="প্রধান শিক্ষকের স্বাক্ষর"
                className="h-10 max-w-[150px] mx-auto mb-1 object-contain"
              />
            )}
            <div className="border-t-2 border-slate-900 pt-1 font-heading font-extrabold text-slate-950">
              প্রধান শিক্ষক
            </div>
            {ctx.headTeacherName && (
              <p className="text-xs font-bold text-bd-green-900">
                {ctx.headTeacherName}
              </p>
            )}
            <p className="text-micro text-slate-600">{ctx.schoolName}</p>
          </div>
        </div>
      </div>
    </article>
  );
}

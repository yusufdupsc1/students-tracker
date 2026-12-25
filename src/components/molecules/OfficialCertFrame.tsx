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
 * Sovereign-emerald & royal-gold A4 official Bangladesh Government Primary School
 * certificate frame with watermark, dynamic school crest, passport photo, and signature footer.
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
    <article className="doc-cert-sheet relative mx-auto w-full max-w-3xl overflow-hidden bg-gradient-to-b from-amber-50/30 via-white to-emerald-50/20 print:bg-white text-slate-900 p-3 sm:p-6 print:p-4 rounded-2xl print:rounded-none border-4 border-double border-bd-green-800 shadow-lg print:shadow-none">
      {/* Inner Gold Ornamental Frame */}
      <div className="relative border-2 border-amber-500/70 rounded-xl print:rounded-none p-4 sm:p-7 print:p-6 space-y-5 print:space-y-4">
        {/* Corner Gold Accents */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1.5 left-1.5 w-4 h-4 border-t-2 border-l-2 border-bd-green-800"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1.5 right-1.5 w-4 h-4 border-t-2 border-r-2 border-bd-green-800"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 left-1.5 w-4 h-4 border-b-2 border-l-2 border-bd-green-800"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 right-1.5 w-4 h-4 border-b-2 border-r-2 border-bd-green-800"
        />

        {/* Subtle Centered Watermark */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-5"
        >
          <AppLogoMark className="w-56 h-56" />
        </div>

        {/* Dynamic Official Header */}
        <header className="relative text-center space-y-1 border-b-2 border-bd-green-800/30 pb-3.5">
          <div className="flex justify-center mb-1.5">
            {ctx.schoolLogoUrl ? (
              <img
                src={ctx.schoolLogoUrl}
                alt={ctx.schoolName}
                className="w-14 h-14 object-contain rounded-full border border-amber-400/70 bg-white p-1 shadow-xs"
              />
            ) : (
              <div className="w-14 h-14 rounded-full bg-emerald-50 border border-amber-400/70 p-1.5 flex items-center justify-center shadow-xs">
                <AppLogoMark className="w-11 h-11" />
              </div>
            )}
          </div>
          <p className="text-xs font-bold tracking-wide text-bd-green-800">
            গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • প্রাথমিক শিক্ষা অধিদপ্তর
          </p>
          <h2 className="text-lg sm:text-2xl font-heading font-extrabold text-bd-green-950 break-words">
            {ctx.schoolName}
          </h2>
          {ctx.addressLine && (
            <p className="text-xs sm:text-sm text-slate-700 font-medium break-words">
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

        {/* Serial, Royal Title Ribbon & Passport Photo */}
        <div className="relative grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 items-center gap-3">
          <div className="text-xs font-semibold text-slate-700 space-y-0.5 order-2 sm:order-1 print:order-1">
            <p className="break-words">
              <span className="text-slate-500">{serialLabel}:</span>{" "}
              <b className="text-slate-900">{serialValue}</b>
            </p>
            <p className="tabular-nums">
              <span className="text-slate-500">{dateLabel}:</span>{" "}
              <b className="text-slate-900">{toBn(dateValue)}</b>
            </p>
          </div>

          <div className="text-center order-1 sm:order-2 print:order-2">
            <span className="inline-flex items-center gap-1.5 px-4 sm:px-5 py-1.5 rounded-full bg-gradient-to-r from-bd-green-900 via-bd-green-800 to-emerald-800 text-amber-200 font-heading font-extrabold text-sm sm:text-base border-2 border-amber-400 shadow-xs">
              <ShieldCheckIcon size={15} className="shrink-0 text-amber-300" />
              <span>{badgeTitle}</span>
            </span>
            <p className="text-micro font-bold tracking-wider uppercase text-bd-green-800 mt-1">
              {badgeSubtitle}
            </p>
          </div>

          <div className="flex justify-center sm:justify-end print:justify-end order-3">
            <StudentAvatar
              name={studentName}
              photoUrl={studentPhotoUrl}
              size="passport"
              shape="passport"
              className="border-2 border-bd-green-800 ring-2 ring-amber-400/60 shadow-sm bg-white"
            />
          </div>
        </div>

        {/* Dynamic Certificate Content */}
        <div className="relative">{children}</div>

        {/* Official Signature & Seal Footer */}
        <footer className="relative pt-8 print:pt-6 flex flex-wrap sm:flex-nowrap print:flex-nowrap items-end justify-between gap-4 text-xs sm:text-sm">
          {ctx.classTeacherName ? (
            <div className="text-center sm:min-w-[130px] print:min-w-[130px] space-y-0.5">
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
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full border-2 border-dashed border-bd-green-800/45 bg-emerald-50/30 flex items-center justify-center text-micro text-bd-green-900/70 font-bold text-center px-2">
              বিদ্যালয়ের সীল
            </div>
          )}

          <div className="text-center sm:min-w-[160px] print:min-w-[160px] space-y-0.5">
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
        </footer>
      </div>
    </article>
  );
}

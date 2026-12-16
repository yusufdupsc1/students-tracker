import React from "react";
import { AppLogoMark } from "../atoms/AppLogoMark";
import { toBn } from "../../lib/numerals";

export interface OfficialPrintLetterheadProps {
  readonly schoolName: string;
  readonly addressLine?: string | undefined;
  readonly eiin?: string | undefined;
  readonly academicYear?: string | undefined;
  readonly phone?: string | undefined;
  readonly formCode: string;
  readonly periodLabel: string;
  readonly issueDateLabel: string;
  readonly reportTitle: string;
  readonly criteriaNote: string;
  readonly summaryRight?: React.ReactNode;
}

/**
 * Atomic Design Molecule: Official Bangladesh Government DPE A4 Print Letterhead.
 * Composes `AppLogoMark` atom with official school metadata, form code badge,
 * and report title. Rendered exclusively in print/PDF output (`hidden print:block`).
 */
export const OfficialPrintLetterhead: React.FC<
  OfficialPrintLetterheadProps
> = ({
  schoolName,
  addressLine,
  eiin,
  academicYear,
  phone,
  formCode,
  periodLabel,
  issueDateLabel,
  reportTitle,
  criteriaNote,
  summaryRight,
}) => {
  return (
    <header className="hidden print:block border-2 border-bd-green-900 rounded-xl p-4 bg-white text-slate-900">
      <div className="flex items-start justify-between gap-4 border-b-2 border-bd-green-800 pb-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-full border border-bd-green-800 flex items-center justify-center shrink-0">
            <AppLogoMark size={38} />
          </div>
          <div>
            <p className="text-micro font-bold uppercase tracking-wider text-bd-green-900">
              গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • প্রাথমিক শিক্ষা অধিদপ্তর
            </p>
            <h1 className="text-xl font-heading font-extrabold text-bd-green-950 leading-tight">
              {schoolName}
            </h1>
            {addressLine && (
              <p className="text-xs text-slate-700 mt-0.5">{addressLine}</p>
            )}
            <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-micro text-slate-700 font-semibold mt-0.5 tabular-nums">
              {eiin && <span>EMIS / কোড: {toBn(eiin)}</span>}
              <span>
                শিক্ষাবর্ষ:{" "}
                {toBn(academicYear || String(new Date().getFullYear()))}
              </span>
              {phone && <span>ফোন: {toBn(phone)}</span>}
            </div>
          </div>
        </div>
        <div className="text-right shrink-0 text-micro text-slate-700 space-y-0.5 tabular-nums">
          <div className="inline-block px-2.5 py-1 rounded-md border border-bd-green-800 bg-emerald-50 font-heading font-bold text-bd-green-950">
            {formCode}
          </div>
          <p className="font-semibold">{periodLabel}</p>
          <p>{issueDateLabel}</p>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-heading font-extrabold text-bd-green-950">
            {reportTitle}
          </h2>
          <p className="text-micro text-slate-600 mt-0.5">{criteriaNote}</p>
        </div>
        {summaryRight && (
          <div className="text-right text-micro font-semibold text-slate-800 tabular-nums shrink-0">
            {summaryRight}
          </div>
        )}
      </div>
    </header>
  );
};

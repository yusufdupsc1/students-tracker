import { validateLogoDataUrl } from "../../lib/sanitization";

export interface SignatureFooterProps {
  readonly classTeacherName?: string | undefined;
  readonly headTeacherName?: string | undefined;
  readonly headTeacherSignatureUrl?: string | undefined;
  readonly schoolSealUrl?: string | undefined;
  readonly className?: string | undefined;
}

/**
 * Standardized 3-column signature block molecule for report card pages
 * with optional dynamic Head Teacher signature and Official School Seal.
 */
export function SignatureFooter({
  classTeacherName,
  headTeacherName,
  headTeacherSignatureUrl,
  schoolSealUrl,
  className = "mt-4",
}: SignatureFooterProps) {
  const safeSig = validateLogoDataUrl(headTeacherSignatureUrl);
  const safeSeal = validateLogoDataUrl(schoolSealUrl);

  return (
    <div
      className={`rc-signatures grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-3 text-xs sm:text-sm text-slate-800 font-bold print:flex print:justify-between print:items-end ${className}`}
    >
      <div className="rc-signature-cell self-end border-t-2 border-slate-500 pt-1 text-center print:w-1/4">
        শ্রেণি শিক্ষক
        <br />
        <span className="text-xs font-medium text-gray-600 mt-0.5 block">
          {classTeacherName || "________________"}
        </span>
      </div>
      <div className="rc-signature-cell self-end text-center font-extrabold text-gray-900 print:w-1/3">
        {(safeSig || safeSeal) && (
          <div className="mb-1 flex items-end justify-center gap-2">
            {safeSeal && (
              <img
                src={safeSeal}
                alt="বিদ্যালয়ের সীল"
                className="h-11 w-11 object-contain"
              />
            )}
            {safeSig && (
              <img
                src={safeSig}
                alt="প্রধান শিক্ষকের স্বাক্ষর"
                className="h-9 max-w-[130px] object-contain"
              />
            )}
          </div>
        )}
        <div className="border-t-2 border-slate-500 pt-1">
          প্রধান শিক্ষক
          <br />
          <span className="text-xs font-medium text-gray-600 mt-0.5 block">
            {headTeacherName || "________________"}
          </span>
        </div>
      </div>
      <div className="rc-signature-cell self-end border-t-2 border-slate-500 pt-1 text-center print:w-1/4">
        অভিভাবকের স্বাক্ষর
      </div>
    </div>
  );
}

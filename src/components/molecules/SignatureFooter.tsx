export interface SignatureFooterProps {
  readonly classTeacherName?: string | undefined;
  readonly headTeacherName?: string | undefined;
  readonly className?: string | undefined;
}

/**
 * Standardized 3-column signature block molecule for report card pages.
 */
export function SignatureFooter({
  classTeacherName,
  headTeacherName,
  className = "mt-4",
}: SignatureFooterProps) {
  return (
    <div
      className={`rc-signatures grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-3 text-xs sm:text-sm text-slate-800 font-bold print:flex print:justify-between ${className}`}
    >
      <div className="rc-signature-cell border-t-2 border-slate-500 pt-1 text-center print:w-1/4">
        শ্রেণি শিক্ষক
        <br />
        <span className="text-xs font-medium text-gray-600 mt-0.5 block">
          {classTeacherName || "________________"}
        </span>
      </div>
      <div className="rc-signature-cell border-t-2 border-slate-500 pt-1 text-center font-extrabold text-gray-900 print:w-1/4">
        প্রধান শিক্ষক
        <br />
        <span className="text-xs font-medium text-gray-600 mt-0.5 block">
          {headTeacherName || "________________"}
        </span>
      </div>
      <div className="rc-signature-cell border-t-2 border-slate-500 pt-1 text-center print:w-1/4">
        অভিভাবকের স্বাক্ষর
      </div>
    </div>
  );
}

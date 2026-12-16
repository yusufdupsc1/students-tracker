import { parseLocalizedNumber } from "../../lib/numerals";
import type { FormState } from "../../lib/studentForm";

export interface StudentMarksSectionProps {
  readonly form: FormState;
  readonly onMarkChange: (subjectName: string, value: string) => void;
  readonly active: readonly { name: string; fullMarks: number }[];
  readonly fieldErrors?: Record<string, string> | undefined;
}

/**
 * Subject-wise marks entry section inside StudentFormModal.
 */
export function StudentMarksSection({
  form,
  onMarkChange,
  active,
  fieldErrors,
}: StudentMarksSectionProps) {
  return (
    <div className="bg-surface-raised border border-border rounded-xl p-3.5 space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-xs font-bold text-accent flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-bd-green-600" />
          <span>৩. বিষয়ভিত্তিক নম্বর এন্ট্রি</span>
        </div>
        <span className="text-xs text-text-secondary font-medium">
          মোট সক্রিয় বিষয়: {active.length} টি
        </span>
      </div>

      {active.length === 0 ? (
        <p className="text-xs text-text-secondary py-2">
          এই ক্লাসে কোনো সক্রিয় বিষয় নেই — সেটিংস থেকে বিষয় কনফিগার করুন।
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {active.map((s) => {
            const raw = form.marks[s.name]?.trim() ?? "";
            const m = raw === "" ? null : parseLocalizedNumber(raw);
            let fieldErr = fieldErrors?.[s.name];
            if (!fieldErr && raw !== "") {
              if (m === null) fieldErr = "সঠিক সংখ্যা দিন";
              else if (m < 0) fieldErr = "নম্বর ০-এর কম হতে পারবে না";
              else if (m > s.fullMarks)
                fieldErr = `নম্বর পূর্ণমান ${s.fullMarks}-এর বেশি হতে পারবে না`;
            }
            const pct =
              m == null || !Number.isFinite(m) || s.fullMarks <= 0
                ? null
                : (m / s.fullMarks) * 100;

            return (
              <div
                key={s.name}
                className="bg-surface border border-border rounded-xl p-2.5 shadow-xs hover:border-bd-green-300 transition-colors"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor={`subject-mark-${s.name}`}
                    className="text-xs font-bold text-text-primary cursor-pointer"
                  >
                    {s.name}
                  </label>
                  <span className="text-xs font-semibold text-text-secondary bg-bg-secondary px-2 py-0.5 rounded">
                    পূর্ণমান: {s.fullMarks}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id={`subject-mark-${s.name}`}
                    type="text"
                    inputMode="decimal"
                    value={raw}
                    placeholder="প্রাপ্ত নম্বর"
                    aria-label={`${s.name} প্রাপ্ত নম্বর (পূর্ণমান ${s.fullMarks})`}
                    aria-invalid={Boolean(fieldErr)}
                    onChange={(e) => onMarkChange(s.name, e.target.value)}
                    className={`w-full rounded-lg border bg-surface px-3 py-1.5 min-h-[44px] text-sm text-text-primary focus:ring-2 focus:outline-none transition-all shadow-xs ${
                      fieldErr
                        ? "border-danger focus:ring-danger/20"
                        : "border-border focus:border-accent focus:ring-accent/20"
                    }`}
                  />
                  {pct != null && !fieldErr && (
                    <span
                      className={`text-xs font-bold px-2 py-1 rounded-lg shrink-0 border ${
                        pct >= 80
                          ? "bg-success-subtle text-success border-success/30"
                          : pct >= 40
                            ? "bg-accent-subtle text-accent border-accent/30"
                            : "bg-danger-subtle text-danger border-danger/30"
                      }`}
                    >
                      {pct.toFixed(0)}%
                    </span>
                  )}
                </div>
                {fieldErr && (
                  <p role="alert" className="text-xs text-danger mt-1">
                    {fieldErr}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

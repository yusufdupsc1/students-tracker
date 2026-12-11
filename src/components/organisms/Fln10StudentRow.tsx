import { memo, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import type { CellEdit, RowSaveStatus } from "../../hooks/useFln10Spreadsheet";
import type { getFLSkills } from "../../lib/flnSkills";
import { toBn } from "../../lib/numerals";
import { createCellId, parseCellInput } from "../../lib/spreadsheet";
import type { Student } from "../../types";
import { CheckCircleIcon, ClockIcon, XCircleIcon } from "../atoms";

export interface Fln10StudentRowProps {
  readonly student: Student;
  readonly rowIndex: number;
  readonly activeSkills: ReturnType<typeof getFLSkills>;
  readonly studentEdits: Record<string, CellEdit> | undefined;
  readonly rowStatus: RowSaveStatus | undefined;
  readonly onCellChange: (
    studentId: string,
    skillKey: string,
    rawValue: string,
    maxScore: number,
  ) => void;
  readonly onKeyDown: (
    e: KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    colIndex: number,
  ) => void;
  readonly onBlurFlush: () => void;
  readonly registerInputRef: (
    cellId: string,
    el: HTMLInputElement | null,
  ) => void;
}

/**
 * Memoized spreadsheet row organism for editing up to 10 FLN skill scores per student.
 */
export const Fln10StudentRow = memo(function Fln10StudentRow({
  student,
  rowIndex,
  activeSkills,
  studentEdits,
  rowStatus,
  onCellChange,
  onKeyDown,
  onBlurFlush,
  registerInputRef,
}: Fln10StudentRowProps) {
  const edits = studentEdits ?? {};
  const status = rowStatus ?? { state: "idle" };
  let rowSum = 0;
  let hasAnyVal = false;
  for (const sk of activeSkills) {
    const v = parseCellInput(edits[sk.key]?.value ?? "");
    if (v != null && v >= 0 && v <= sk.maxScore) {
      rowSum += v;
      hasAnyVal = true;
    }
  }

  return (
    <tr className="hover:bg-accent-subtle/30 transition-colors">
      <td className="py-2 px-3 text-left">
        <div className="font-semibold text-text-primary text-xs sm:text-sm">
          {student.name}
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-overline text-text-tertiary tabular-nums">
            রোল {toBn(student.roll)}
          </span>
          {status.state === "saving" && (
            <span className="text-micro text-info font-medium">
              সংরক্ষণ হচ্ছে…
            </span>
          )}
          {status.state === "saved" && (
            <span className="inline-flex items-center gap-0.5 text-micro text-success font-semibold">
              <CheckCircleIcon size={10} /> সংরক্ষিত
            </span>
          )}
          {status.state === "dirty" && (
            <span className="inline-flex items-center gap-0.5 text-micro text-warning font-medium">
              <ClockIcon size={10} /> অপেক্ষমান
            </span>
          )}
          {status.state === "error" && (
            <span className="inline-flex items-center gap-0.5 text-micro text-danger font-medium">
              <XCircleIcon size={10} /> ত্রুটি
            </span>
          )}
        </div>
      </td>

      {activeSkills.map((st, colIndex) => {
        const cell = edits[st.key];
        const val = cell?.value ?? "";
        const validation = cell?.validation ?? {
          isValid: true,
          severity: "info" as const,
        };
        const cellId = createCellId(rowIndex, colIndex, "cockpit-fln");
        return (
          <td key={st.key} className="py-1.5 px-1">
            <input
              ref={(el) => registerInputRef(cellId, el)}
              type="text"
              inputMode="numeric"
              value={val}
              onChange={(e) =>
                onCellChange(student.id, st.key, e.target.value, st.maxScore)
              }
              onKeyDown={(e) => onKeyDown(e, rowIndex, colIndex)}
              onBlur={onBlurFlush}
              aria-label={`${student.name} — ${st.label}`}
              aria-invalid={!validation.isValid}
              maxLength={4}
              placeholder="—"
              className={`w-full min-h-[44px] px-1.5 py-1.5 text-xs text-center rounded-lg border outline-none transition-colors tabular-nums ${
                !validation.isValid
                  ? "border-danger bg-danger-subtle text-danger"
                  : cell?.isDirty
                    ? "border-warning bg-warning-subtle text-text-primary"
                    : val !== ""
                      ? "border-success bg-success-subtle/50 text-text-primary font-semibold"
                      : "border-border bg-surface text-text-primary"
              }`}
            />
            {!validation.isValid && validation.message && (
              <div
                role="alert"
                className="text-micro text-danger mt-0.5 leading-tight"
              >
                {validation.message}
              </div>
            )}
          </td>
        );
      })}

      <td className="py-2 px-2 font-bold text-accent tabular-nums bg-surface-raised">
        {hasAnyVal ? toBn(rowSum) : "—"}
      </td>
      <td className="py-2 px-2">
        <Link
          to={`/app/report-card?classId=${student.classId}&studentId=${encodeURIComponent(student.id)}`}
          className="inline-flex items-center px-2 py-1 min-h-[44px] rounded-lg bg-success-subtle hover:opacity-90 border border-success/30 text-success text-micro font-semibold transition-colors whitespace-nowrap"
        >
          রিপোর্ট →
        </Link>
      </td>
    </tr>
  );
});

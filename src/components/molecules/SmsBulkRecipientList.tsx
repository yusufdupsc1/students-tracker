import { toBn } from "../../lib/numerals";
import type { validateBdPhone } from "../../lib/phone";
import type { BulkSmsItemStatus } from "../../lib/smsGateway";
import type { Student } from "../../types";

export interface SmsBulkRecipientListProps {
  readonly sortedStudents: readonly Student[];
  readonly validCount: number;
  readonly selectedCount: number;
  readonly selectedIds: ReadonlySet<string>;
  readonly validatedMap: ReadonlyMap<
    string,
    ReturnType<typeof validateBdPhone>
  >;
  readonly bulkResults: Readonly<Record<string, BulkSmsItemStatus>>;
  readonly bulkSending: boolean;
  readonly onToggle: (id: string) => void;
  readonly onSelectAllValid: () => void;
  readonly onClearSelection: () => void;
}

export function SmsBulkRecipientList({
  sortedStudents,
  validCount,
  selectedCount,
  selectedIds,
  validatedMap,
  bulkResults,
  bulkSending,
  onToggle,
  onSelectAllValid,
  onClearSelection,
}: SmsBulkRecipientListProps) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-text-secondary">
          নির্বাচিত:{" "}
          <span className="text-text-primary font-bold tabular-nums">
            {toBn(selectedCount)}
          </span>{" "}
          / {toBn(sortedStudents.length)} জন
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSelectAllValid}
            className="px-3 py-1.5 min-h-9 rounded-lg border border-border bg-surface-raised hover:bg-bg-secondary text-xs font-semibold text-text-primary"
          >
            বৈধ সব নির্বাচন ({toBn(validCount)})
          </button>
          <button
            type="button"
            onClick={onClearSelection}
            className="px-3 py-1.5 min-h-9 rounded-lg border border-border bg-surface hover:bg-bg-secondary text-xs font-semibold text-text-secondary"
          >
            মুছুন
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-border divide-y divide-border max-h-52 overflow-y-auto bg-surface">
        {sortedStudents.map((s) => {
          const pVal = validatedMap.get(s.id);
          const isValid = Boolean(pVal?.valid);
          const isChecked = isValid && selectedIds.has(s.id);
          const status = bulkResults[s.id];

          return (
            <label
              key={s.id}
              className={`flex items-center justify-between gap-3 px-3.5 py-2.5 min-h-11 transition-colors ${
                isValid
                  ? "cursor-pointer hover:bg-surface-raised"
                  : "opacity-60 cursor-not-allowed bg-bg-secondary/40"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <input
                  type="checkbox"
                  disabled={!isValid || bulkSending}
                  checked={isChecked}
                  onChange={() => onToggle(s.id)}
                  className="w-4 h-4 accent-bd-green-700 shrink-0"
                />
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-surface-raised border border-border text-xs font-bold text-text-secondary whitespace-nowrap tabular-nums">
                  রোল {toBn(s.roll)}
                </span>
                <span className="text-xs sm:text-sm font-semibold text-text-primary truncate">
                  {s.name}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {status ? (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold ${
                      status.ok
                        ? "bg-success-subtle text-success"
                        : "bg-danger-subtle text-danger"
                    }`}
                    title={status.error}
                  >
                    {status.ok ? "পাঠানো হয়েছে" : "ব্যর্থ"}
                  </span>
                ) : isValid ? (
                  <span className="text-xs text-text-secondary font-mono tabular-nums">
                    {pVal?.masked}
                  </span>
                ) : (
                  <span className="text-xs text-warning font-semibold">
                    নম্বর নেই
                  </span>
                )}
              </div>
            </label>
          );
        })}
      </div>
    </>
  );
}

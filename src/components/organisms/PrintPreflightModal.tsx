import { useEscapeKey } from "../../hooks/useEscapeKey";
import type { IncompleteStudentSummary } from "../../lib/reportCard";
import { AlertCircleIcon, Button } from "../atoms";

export interface PrintPreflightModalProps {
  readonly items: readonly IncompleteStudentSummary[] | null;
  readonly printInFlight: boolean;
  readonly onCancel: () => void;
  readonly onPrintAnyway: () => void;
}

/**
 * Pre-flight warning modal organism before printing incomplete student report cards.
 */
export function PrintPreflightModal({
  items,
  printInFlight,
  onCancel,
  onPrintAnyway,
}: PrintPreflightModalProps) {
  useEscapeKey(onCancel, Boolean(items && items.length > 0) && !printInFlight);
  if (!items || items.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm no-print">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="preflight-print-title"
        className="bg-danger-subtle border border-danger rounded-2xl shadow-xl max-w-lg w-full p-6"
      >
        <div className="flex items-start gap-3 mb-4">
          <AlertCircleIcon size={24} className="text-danger shrink-0" />
          <div>
            <h3
              id="preflight-print-title"
              className="font-heading font-bold text-danger text-lg mb-1"
            >
              প্রিন্ট-পূর্ব সতর্কতা (Pre-flight Check)
            </h3>
            <p className="text-sm text-text-secondary">
              নিম্নলিখিত শিক্ষার্থীর নম্বর বা FLN ডেটা অসম্পূর্ণ আছে — সম্পূর্ণ করতে পারেন
              অথবা যাই হোক প্রিন্ট করতে পারেন:
            </p>
          </div>
        </div>

        <div className="space-y-2 mb-4 max-h-64 overflow-y-auto">
          {items.map((s) => (
            <div
              key={s.id}
              className="bg-surface p-3 rounded-lg border border-danger/30"
            >
              <div className="flex justify-between items-start mb-1">
                <span className="font-semibold text-text-primary">
                  রোল {s.roll} — {s.name}
                </span>
                <span className="text-xs font-bold text-danger bg-danger-subtle px-2 py-0.5 rounded">
                  সতর্কতা
                </span>
              </div>
              <div className="text-sm text-text-secondary">
                অনুপস্থিত: {s.missing.join(", ")}
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onCancel}>
            বাতিল
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={printInFlight}
            onClick={onPrintAnyway}
          >
            তবুও প্রিন্ট করুন
          </Button>
        </div>
      </div>
    </div>
  );
}

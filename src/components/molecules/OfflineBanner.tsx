import { toBn } from "../../lib/numerals";
import { CloseIcon } from "../atoms/Icons";

export interface OfflineBannerProps {
  readonly isOffline?: boolean | undefined;
  readonly justReconnected?: boolean | undefined;
  readonly dismissed?: boolean | undefined;
  readonly onDismiss?: (() => void) | undefined;
  readonly syncConfigured?: boolean | undefined;
  readonly pendingOutboxCount?: number | undefined;
  readonly failedOutboxCount?: number | undefined;
  readonly deadLetterCount?: number | undefined;
  readonly conflictCount?: number | undefined;
  readonly errorMessage?: string | null | undefined;
  readonly onRetrySync?: (() => void) | undefined;
  readonly onInspectDetails?: (() => void) | undefined;
  readonly telemetryDismissed?: boolean | undefined;
  readonly onDismissTelemetry?: (() => void) | undefined;
}

/**
 * Pure presentation telemetry banner molecule for offline state, outbox queue, and sync errors.
 */
export function OfflineBanner({
  isOffline = false,
  justReconnected = false,
  dismissed = false,
  onDismiss,
  syncConfigured = true,
  pendingOutboxCount = 0,
  failedOutboxCount = 0,
  deadLetterCount = 0,
  conflictCount = 0,
  errorMessage,
  onRetrySync,
  onInspectDetails,
  telemetryDismissed = false,
  onDismissTelemetry,
}: OfflineBannerProps) {
  const hasSyncError =
    deadLetterCount > 0 ||
    failedOutboxCount > 0 ||
    conflictCount > 0 ||
    Boolean(errorMessage);
  const hasTelemetry =
    !isOffline &&
    !telemetryDismissed &&
    (hasSyncError || (syncConfigured && pendingOutboxCount > 0));

  if (dismissed && !hasTelemetry) return null;
  if (!isOffline && !justReconnected && !hasTelemetry) return null;

  if (isOffline) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="w-full bg-danger dark:bg-bd-red-700 text-white px-4 py-2 text-caption font-heading font-semibold flex items-center justify-between gap-3 no-print shadow-sm"
      >
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span className="w-2 h-2 rounded-full bg-white animate-pulse shrink-0" />
          <span>ইন্টারনেট সংযোগ নেই — ডেটা লোকালি সংরক্ষিত হচ্ছে</span>
          {pendingOutboxCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-white/20 text-xs font-bold">
              {toBn(pendingOutboxCount)}টি অপেক্ষমাণ
            </span>
          )}
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="বার্তা বন্ধ করুন"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-white shrink-0"
          >
            <CloseIcon size={16} />
          </button>
        )}
      </div>
    );
  }

  if (justReconnected && !hasSyncError && pendingOutboxCount === 0) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="w-full bg-bd-green-700 text-white px-4 py-2 text-caption font-heading font-semibold flex items-center justify-center gap-2 no-print"
      >
        <span className="w-2 h-2 rounded-full bg-white shrink-0" />
        <span>ইন্টারনেট পুনরায় সংযুক্ত হয়েছে</span>
      </div>
    );
  }

  const issueParts = [
    deadLetterCount > 0 ? `${toBn(deadLetterCount)}টি ডেড-লেটার` : "",
    failedOutboxCount > 0 ? `${toBn(failedOutboxCount)}টি ব্যর্থ` : "",
    conflictCount > 0 ? `${toBn(conflictCount)}টি কনফ্লিক্ট` : "",
  ].filter(Boolean);

  const summaryText = hasSyncError
    ? `সিঙ্ক ত্রুটি: ${issueParts.length > 0 ? issueParts.join(" • ") : (errorMessage ?? "ত্রুটি")}`
    : `${toBn(pendingOutboxCount)}টি পরিবর্তন সিঙ্ক অপেক্ষমাণ`;

  return (
    <div
      role={hasSyncError ? "alert" : "status"}
      aria-live="polite"
      className={`w-full px-4 py-1.5 text-caption font-heading font-semibold flex items-center justify-between gap-2 flex-wrap no-print ${
        hasSyncError
          ? "bg-danger-subtle text-danger border-b border-danger"
          : "bg-warning-subtle text-warning border-b border-warning"
      }`}
    >
      <span className="min-w-0 truncate">{summaryText}</span>
      <div className="flex items-center gap-2 shrink-0">
        {onRetrySync && (
          <button
            type="button"
            onClick={onRetrySync}
            className="min-h-[44px] px-3 py-1 rounded-lg bg-surface border border-border text-text-primary hover:bg-surface-raised text-xs font-bold transition-colors"
          >
            এখনই সিঙ্ক
          </button>
        )}
        {onInspectDetails && (
          <button
            type="button"
            onClick={onInspectDetails}
            className="min-h-[44px] px-3 py-1 rounded-lg bg-accent text-white hover:bg-accent-hover text-xs font-bold transition-colors"
          >
            বিস্তারিত
          </button>
        )}
        {onDismissTelemetry && (
          <button
            type="button"
            onClick={onDismissTelemetry}
            aria-label="বার্তা বন্ধ করুন"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-black/10 dark:hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent shrink-0"
          >
            <CloseIcon size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

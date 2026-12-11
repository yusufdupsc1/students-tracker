import { Button } from "../atoms";

export interface BackupWarningBannerProps {
  readonly message: string;
  readonly onBackupNow: () => void;
  readonly onDismiss: () => void;
}

/**
 * Stale-backup reminder banner organism displayed above main content.
 */
export function BackupWarningBanner({
  message,
  onBackupNow,
  onDismiss,
}: BackupWarningBannerProps) {
  return (
    <div
      role="alert"
      className="bg-warning-subtle border border-warning rounded-xl px-4 py-3 text-xs sm:text-sm text-text-primary flex items-center justify-between gap-3 font-medium mb-4 no-print shadow-xs"
    >
      <span className="flex items-center gap-2 min-w-0">
        <span className="w-2 h-2 rounded-full bg-warning animate-pulse shrink-0" />
        <span>{message}</span>
      </span>
      <div className="flex items-center gap-2 shrink-0">
        <Button size="sm" variant="primary" onClick={onBackupNow}>
          এখনই ব্যাকআপ নিন
        </Button>
        <button
          type="button"
          onClick={onDismiss}
          className="text-warning hover:opacity-80 min-w-[44px] min-h-[44px] flex items-center justify-center text-base leading-none rounded-lg"
          aria-label="ব্যাকআপ বার্তা বন্ধ করুন"
        >
          ×
        </button>
      </div>
    </div>
  );
}

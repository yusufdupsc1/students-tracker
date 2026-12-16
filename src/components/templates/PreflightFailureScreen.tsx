import type { PreflightReport } from "../../lib/bootPreflight";
import { Button } from "../atoms";
import { SchemaRecoveryPanel } from "../organisms/SchemaRecoveryPanel";

export interface PreflightFailureScreenProps {
  readonly report: PreflightReport;
  readonly onRetry?: (() => void) | undefined;
  /** Safely clear stale Service Worker / browser cache without deleting IndexedDB data, then reload. */
  readonly onRefreshAppCache?: (() => Promise<void>) | undefined;
  /** Download a raw rescue export of every local store (schema-failure recovery). */
  readonly onDownloadRescueBackup?: (() => Promise<void>) | undefined;
  /** Irreversibly delete the app database, then start fresh. */
  readonly onClearDatabase?: (() => Promise<void>) | undefined;
}

/**
 * Full-screen blocking recovery template rendered BEFORE the app shell when startup invariants fail.
 */
export function PreflightFailureScreen({
  report,
  onRetry,
  onRefreshAppCache,
  onDownloadRescueBackup,
  onClearDatabase,
}: PreflightFailureScreenProps) {
  const failedChecks = report.checks.filter((c) => !c.ok);
  const primary = report.blockingFailure ?? failedChecks[0];
  const showSchemaRecovery =
    primary?.code === "PREFLIGHT_UNSUPPORTED_SCHEMA" &&
    (onRefreshAppCache !== undefined ||
      onDownloadRescueBackup !== undefined ||
      onClearDatabase !== undefined);

  const handleRetry = () => {
    if (onRetry) {
      onRetry();
      return;
    }
    window.location.reload();
  };

  return (
    <main
      role="alert"
      aria-labelledby="preflight-failure-title"
      className="min-h-screen flex items-center justify-center bg-bg-secondary p-4 sm:p-6"
    >
      <div className="max-w-xl w-full rounded-2xl bg-surface border border-danger shadow-xl p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-full bg-danger-subtle text-danger flex items-center justify-center shrink-0 font-bold text-lg">
            !
          </div>
          <div className="min-w-0">
            <h1
              id="preflight-failure-title"
              className="text-lg sm:text-xl font-heading font-bold text-danger"
            >
              অ্যাপ চালু করার পূর্বশর্ত ব্যর্থ হয়েছে
            </h1>
            <p className="text-xs text-text-secondary mt-0.5">
              Startup Preflight Blocked • Code:{" "}
              {primary?.code ?? "PREFLIGHT_FAILED"}
            </p>
          </div>
        </div>

        {primary && (
          <div className="rounded-xl bg-danger-subtle border border-danger p-4 space-y-2">
            <p className="text-sm font-bold text-text-primary">
              {primary.messageBn}
            </p>
            <p className="text-xs text-danger">{primary.messageEn}</p>
            {primary.fixBn && (
              <div className="pt-2 border-t border-danger/30 space-y-1">
                <p className="text-xs font-bold text-text-primary">
                  করণীয় / How to fix:
                </p>
                <p className="text-xs text-text-primary">{primary.fixBn}</p>
                {primary.fixEn && (
                  <p className="text-xs text-text-secondary">{primary.fixEn}</p>
                )}
              </div>
            )}
          </div>
        )}

        {showSchemaRecovery && (
          <SchemaRecoveryPanel
            onRefreshAppCache={onRefreshAppCache}
            onDownloadRescueBackup={onDownloadRescueBackup}
            onClearDatabase={onClearDatabase}
          />
        )}

        <section aria-label="প্রিফ্লাইট চেক তালিকা" className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-text-secondary">
            সিস্টেম ডায়াগনস্টিকস
          </h2>
          <ul className="space-y-1.5">
            {report.checks.map((check) => (
              <li
                key={check.id}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                  check.ok
                    ? "bg-success-subtle border-success text-success"
                    : "bg-danger-subtle border-danger text-danger font-semibold"
                }`}
              >
                <span>{check.labelBn}</span>
                <span>{check.ok ? "সফল ✓" : `ব্যর্থ (${check.code}) ✕`}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-border">
          <Button variant="primary" onClick={handleRetry}>
            পুনরায় পরীক্ষা ও রিলোড করুন
          </Button>
        </div>
      </div>
    </main>
  );
}

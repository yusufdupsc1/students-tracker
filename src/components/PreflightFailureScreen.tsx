import type { PreflightReport } from "../lib/bootPreflight";

export interface PreflightFailureScreenProps {
  readonly report: PreflightReport;
  readonly onRetry?: (() => void) | undefined;
}

/**
 * Full-screen blocking recovery view rendered BEFORE the application shell whenever
 * startup preflight invariants fail — preventing half-initialized UI or silent data loss.
 */
export function PreflightFailureScreen({
  report,
  onRetry,
}: PreflightFailureScreenProps) {
  const failedChecks = report.checks.filter((c) => !c.ok);
  const primary = report.blockingFailure ?? failedChecks[0];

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
      className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4 sm:p-6"
    >
      <div className="max-w-xl w-full rounded-2xl bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 shadow-xl p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0 font-bold text-lg">
            !
          </div>
          <div className="min-w-0">
            <h1
              id="preflight-failure-title"
              className="text-lg sm:text-xl font-heading font-bold text-rose-900 dark:text-rose-200"
            >
              অ্যাপ চালু করার পূর্বশর্ত ব্যর্থ হয়েছে
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Startup Preflight Blocked • Code:{" "}
              {primary?.code ?? "PREFLIGHT_FAILED"}
            </p>
          </div>
        </div>

        {primary && (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-4 space-y-2">
            <p className="text-sm font-bold text-rose-950 dark:text-rose-100">
              {primary.messageBn}
            </p>
            <p className="text-xs text-rose-800 dark:text-rose-300">
              {primary.messageEn}
            </p>
            {primary.fixBn && (
              <div className="pt-2 border-t border-rose-200 dark:border-rose-800 space-y-1">
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  করণীয় / How to fix:
                </p>
                <p className="text-xs text-slate-800 dark:text-slate-200">
                  {primary.fixBn}
                </p>
                {primary.fixEn && (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {primary.fixEn}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <section aria-label="প্রিফ্লাইট চেক তালিকা" className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-300">
            সিস্টেম ডায়াগনস্টিকস
          </h2>
          <ul className="space-y-1.5">
            {report.checks.map((check) => (
              <li
                key={check.id}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                  check.ok
                    ? "bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900 text-emerald-950 dark:text-emerald-200"
                    : "bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800 text-rose-950 dark:text-rose-100 font-semibold"
                }`}
              >
                <span>{check.labelBn}</span>
                <span>{check.ok ? "সফল ✓" : `ব্যর্থ (${check.code}) ✕`}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={handleRetry}
            className="btn-primary px-5 py-2.5 text-sm font-bold"
          >
            পুনরায় পরীক্ষা ও রিলোড করুন
          </button>
        </div>
      </div>
    </main>
  );
}

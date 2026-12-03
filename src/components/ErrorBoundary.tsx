import { Component, type ErrorInfo, type ReactNode } from "react";
import { downloadBackup } from "../lib/backup";
import { reportError, type StructuredErrorEvent } from "../lib/errorReporter";
import { normalizeToAppError, type AppErrorKind } from "../lib/errors";

export interface ErrorUiMeta {
  readonly badgeBn: string;
  readonly badgeClass: string;
  readonly hintBn: string;
  readonly primaryActionLabel: string;
}

/**
 * Maps each error class in the AppError taxonomy to distinct UI copy & recovery affordance.
 */
export function getErrorUiMeta(kind: AppErrorKind): ErrorUiMeta {
  switch (kind) {
    case "validation":
      return {
        badgeBn: "তথ্য যাচাই ত্রুটি (Validation)",
        badgeClass:
          "bg-amber-50 dark:bg-amber-950/60 text-amber-950 dark:text-amber-200 border-amber-300 dark:border-amber-800",
        hintBn:
          "ইনপুট বা সংরক্ষিত ডেটার গঠন প্রত্যাশিত নিয়ম মেনে চলেনি। পুনরায় চেষ্টা করে ফর্ম বা পৃষ্ঠাটি রিসেট করুন।",
        primaryActionLabel: "পুনরায় চেষ্টা করুন",
      };
    case "authz":
      return {
        badgeBn: "অনুমতি সীমিত (Authorization)",
        badgeClass:
          "bg-rose-50 dark:bg-rose-950/60 text-rose-950 dark:text-rose-200 border-rose-300 dark:border-rose-800",
        hintBn:
          "এই পৃষ্ঠা বা কাজটির জন্য আপনার বর্তমান অ্যাকাউন্টের অনুমতি নেই। ড্যাশবোর্ডে ফিরে যান বা লগইন পরীক্ষা করুন।",
        primaryActionLabel: "পুনরায় চেষ্টা করুন",
      };
    case "conflict":
      return {
        badgeBn: "সংস্করণ দ্বন্দ্ব (Conflict)",
        badgeClass:
          "bg-purple-50 dark:bg-purple-950/60 text-purple-950 dark:text-purple-200 border-purple-300 dark:border-purple-800",
        hintBn:
          "একই তথ্য একই সময়ে অন্য কোথাও পরিবর্তিত হয়েছে। সর্বশেষ তথ্য লোড করে পুনরায় চেষ্টা করুন।",
        primaryActionLabel: "পুনরায় চেষ্টা করুন",
      };
    case "transient":
      return {
        badgeBn: "অস্থায়ী ত্রুটি (Retryable)",
        badgeClass:
          "bg-sky-50 dark:bg-sky-950/60 text-sky-950 dark:text-sky-200 border-sky-300 dark:border-sky-800",
        hintBn:
          "অস্থায়ী সংযোগ বা সময়সীমার কারণে লোড ব্যাহত হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।",
        primaryActionLabel: "পুনরায় চেষ্টা করুন",
      };
    case "not_found":
      return {
        badgeBn: "তথ্য পাওয়া যায়নি (Not Found)",
        badgeClass:
          "bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-700",
        hintBn:
          "অনুরোধকৃত রেকর্ড বা পৃষ্ঠাটি পাওয়া যায়নি। ড্যাশবোর্ডে ফিরে গিয়ে আবার নির্বাচন করুন।",
        primaryActionLabel: "পুনরায় চেষ্টা করুন",
      };
    case "fatal":
      return {
        badgeBn: "সিস্টেম ত্রুটি (Fatal)",
        badgeClass:
          "bg-rose-100 dark:bg-rose-950/80 text-rose-950 dark:text-rose-100 border-rose-300 dark:border-rose-800",
        hintBn:
          "অপ্রত্যাশিত সিস্টেম ত্রুটি হয়েছে। নিরাপত্তার জন্য নিচ থেকে ব্যাকআপ ডাউনলোড করে পৃষ্ঠা রিলোড করতে পারেন।",
        primaryActionLabel: "পুনরায় চেষ্টা করুন",
      };
  }
}

interface Props {
  readonly children: ReactNode;
  readonly routeName?: string | undefined;
  readonly resetKey?: string | number | undefined;
  readonly onReportError?: ((event: StructuredErrorEvent) => void) | undefined;
}

interface State {
  readonly error: Error | null;
  readonly backupMessage: string;
}

export default class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null, backupMessage: "" };

  static getDerivedStateFromError(error: Error): State {
    return { error, backupMessage: "" };
  }

  override componentDidUpdate(prevProps: Props): void {
    if (
      this.state.error !== null &&
      this.props.resetKey !== undefined &&
      prevProps.resetKey !== this.props.resetKey
    ) {
      this.setState({ error: null, backupMessage: "" });
    }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    const source = this.props.routeName
      ? `route:${this.props.routeName}`
      : "react.errorBoundary";
    const event = reportError(error, source, {
      componentStack: info.componentStack,
    });
    if (this.props.onReportError) {
      this.props.onReportError(event);
    }
  }

  handleRetry = (): void => {
    this.setState({ error: null, backupMessage: "" });
  };

  handleDashboard = (): void => {
    window.location.href = "/app";
  };

  handleBackupDownload = async (): Promise<void> => {
    try {
      await downloadBackup();
      this.setState({ backupMessage: "ব্যাকআপ ডাউনলোড করা হলো ✓" });
    } catch (err) {
      reportError(err, "errorBoundary.backupDownload");
      this.setState({ backupMessage: "ব্যাকআপ ডাউনলোড ব্যর্থ হয়েছে" });
    }
  };

  override render(): ReactNode {
    if (this.state.error) {
      const normalized = normalizeToAppError(this.state.error);
      const uiMeta = getErrorUiMeta(normalized.kind);

      return (
        <div
          role="alert"
          className="min-h-full flex items-center justify-center bg-gradient-to-br from-bd-green-50 via-white to-bd-green-50/50 dark:from-slate-950 dark:via-slate-900 dark:to-emerald-950/20 p-6"
        >
          <div className="max-w-md w-full glass-card p-8 text-center shadow-soft-lg">
            <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-bd-red-100 dark:bg-rose-950/60 flex items-center justify-center">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-8 w-8 text-bd-red-600"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
            </div>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border mb-3 ${uiMeta.badgeClass}`}
            >
              {uiMeta.badgeBn}
            </span>
            <h1 className="text-xl font-heading font-bold text-bd-red-700 dark:text-rose-400">
              কিছু একটা ভুল হয়েছে
            </h1>
            <p className="text-sm text-gray-700 dark:text-slate-200 mt-3 font-medium">
              পৃষ্ঠাটি লোড করা যায়নি। {normalized.userMessage.bn}
            </p>
            <p className="text-xs text-gray-600 dark:text-slate-400 mt-2">
              {uiMeta.hintBn}
            </p>
            <p className="text-xs text-gray-500 dark:text-slate-400 mt-1 font-mono">
              কোড: {normalized.code}
              {this.props.routeName ? ` • রুট: ${this.props.routeName}` : ""}
            </p>
            {this.state.backupMessage && (
              <p
                className={`mt-3 text-sm font-medium ${
                  this.state.backupMessage.includes("ব্যর্থ")
                    ? "text-bd-red-700 dark:text-rose-400"
                    : "text-bd-green-700 dark:text-emerald-400"
                }`}
              >
                {this.state.backupMessage}
              </p>
            )}
            <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
              <button
                type="button"
                onClick={this.handleRetry}
                className="btn-primary w-full sm:w-auto"
              >
                {uiMeta.primaryActionLabel}
              </button>
              <button
                type="button"
                onClick={this.handleDashboard}
                className="btn-secondary w-full sm:w-auto"
              >
                ড্যাশবোর্ডে ফিরুন
              </button>
              <button
                type="button"
                onClick={() => void this.handleBackupDownload()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-bd-green-600 dark:border-emerald-500 text-bd-green-700 dark:text-emerald-300 px-6 py-3 text-sm font-bold hover:bg-bd-green-50 dark:hover:bg-emerald-950/50 transition-colors"
              >
                <span>⤓</span>
                <span>ব্যাকআপ ডাউনলোড করুন</span>
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function RouteErrorBoundary({
  children,
  routeName,
  resetKey,
  onReportError,
}: Props) {
  return (
    <ErrorBoundary
      routeName={routeName}
      resetKey={resetKey}
      onReportError={onReportError}
    >
      {children}
    </ErrorBoundary>
  );
}

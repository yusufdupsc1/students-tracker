import type { AppError, AppErrorKind } from "../../lib/errors";
import { Badge, type BadgeTone } from "../atoms/Badge";
import { Button } from "../atoms/Button";
import { AlertCircleIcon } from "../atoms/Icons";

export interface ErrorUiMeta {
  readonly badgeBn: string;
  readonly tone: BadgeTone;
  readonly hintBn: string;
  readonly primaryActionLabel: string;
}

export function getErrorUiMeta(kind: AppErrorKind): ErrorUiMeta {
  switch (kind) {
    case "validation":
      return {
        badgeBn: "তথ্য যাচাই ত্রুটি (Validation)",
        tone: "warning",
        hintBn:
          "ইনপুট বা সংরক্ষিত ডেটার গঠন প্রত্যাশিত নিয়ম মেনে চলেনি। পুনরায় চেষ্টা করে ফর্ম বা পৃষ্ঠাটি রিসেট করুন।",
        primaryActionLabel: "পুনরায় চেষ্টা করুন",
      };
    case "authz":
      return {
        badgeBn: "অনুমতি সীমিত (Authorization)",
        tone: "danger",
        hintBn:
          "এই পৃষ্ঠা বা কাজটির জন্য আপনার বর্তমান অ্যাকাউন্টের অনুমতি নেই। ড্যাশবোর্ডে ফিরে যান বা লগইন পরীক্ষা করুন।",
        primaryActionLabel: "পুনরায় চেষ্টা করুন",
      };
    case "conflict":
      return {
        badgeBn: "সংস্করণ দ্বন্দ্ব (Conflict)",
        tone: "info",
        hintBn:
          "একই তথ্য একই সময়ে অন্য কোথাও পরিবর্তিত হয়েছে। সর্বশেষ তথ্য লোড করে পুনরায় চেষ্টা করুন।",
        primaryActionLabel: "পুনরায় চেষ্টা করুন",
      };
    case "transient":
      return {
        badgeBn: "অস্থায়ী ত্রুটি (Retryable)",
        tone: "info",
        hintBn:
          "অস্থায়ী সংযোগ বা সময়সীমার কারণে লোড ব্যাহত হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।",
        primaryActionLabel: "পুনরায় চেষ্টা করুন",
      };
    case "not_found":
      return {
        badgeBn: "তথ্য পাওয়া যায়নি (Not Found)",
        tone: "neutral",
        hintBn:
          "অনুরোধকৃত রেকর্ড বা পৃষ্ঠাটি পাওয়া যায়নি। ড্যাশবোর্ডে ফিরে গিয়ে আবার নির্বাচন করুন।",
        primaryActionLabel: "পুনরায় চেষ্টা করুন",
      };
    case "fatal":
      return {
        badgeBn: "সিস্টেম ত্রুটি (Fatal)",
        tone: "danger",
        hintBn:
          "অপ্রত্যাশিত সিস্টেম ত্রুটি হয়েছে। নিরাপত্তার জন্য নিচ থেকে ব্যাকআপ ডাউনলোড করে পৃষ্ঠা রিলোড করতে পারেন।",
        primaryActionLabel: "পুনরায় চেষ্টা করুন",
      };
  }
}

export interface ErrorFallbackCardProps {
  readonly error: AppError;
  readonly routeName?: string | undefined;
  readonly backupMessage?: string | undefined;
  readonly onRetry: () => void;
  readonly onDashboard: () => void;
  readonly onBackupDownload?: (() => void) | undefined;
}

/**
 * Pure presentation recovery card for route & root error boundaries.
 */
export function ErrorFallbackCard({
  error,
  routeName,
  backupMessage,
  onRetry,
  onDashboard,
  onBackupDownload,
}: ErrorFallbackCardProps) {
  const uiMeta = getErrorUiMeta(error.kind);

  return (
    <div
      role="alert"
      className="min-h-full flex items-center justify-center bg-gradient-to-br from-bd-green-50 via-white to-bd-green-50/50 dark:from-slate-950 dark:via-slate-900 dark:to-emerald-950/20 p-6"
    >
      <div className="max-w-md w-full glass-card p-8 text-center shadow-soft-lg">
        <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-bd-red-100 dark:bg-rose-950/60 flex items-center justify-center">
          <AlertCircleIcon size={32} className="text-bd-red-600" />
        </div>
        <Badge tone={uiMeta.tone} className="mb-3">
          {uiMeta.badgeBn}
        </Badge>
        <h1 className="text-xl font-heading font-bold text-bd-red-700 dark:text-rose-400">
          কিছু একটা ভুল হয়েছে
        </h1>
        <p className="text-body-sm text-text-primary mt-3 font-medium leading-relaxed">
          পৃষ্ঠাটি লোড করা যায়নি। {error.userMessage.bn}
        </p>
        <p className="text-caption text-text-secondary mt-2 leading-relaxed">
          {uiMeta.hintBn}
        </p>
        <p className="text-caption text-text-tertiary mt-1 font-mono">
          কোড: {error.code}
          {routeName ? ` • রুট: ${routeName}` : ""}
        </p>
        {backupMessage && (
          <p
            className={`mt-3 text-body-sm font-medium leading-relaxed ${
              backupMessage.includes("ব্যর্থ")
                ? "text-bd-red-700 dark:text-rose-400"
                : "text-bd-green-700 dark:text-emerald-400"
            }`}
          >
            {backupMessage}
          </p>
        )}
        <div className="mt-6 flex flex-col sm:flex-row gap-3 justify-center">
          <Button
            variant="primary"
            onClick={onRetry}
            className="w-full sm:w-auto"
          >
            {uiMeta.primaryActionLabel}
          </Button>
          <Button
            variant="secondary"
            onClick={onDashboard}
            className="w-full sm:w-auto"
          >
            ড্যাশবোর্ডে ফিরুন
          </Button>
          {onBackupDownload && (
            <Button
              variant="outline"
              onClick={onBackupDownload}
              className="w-full sm:w-auto border-bd-green-600 dark:border-emerald-500 text-bd-green-700 dark:text-emerald-300 hover:bg-bd-green-50 dark:hover:bg-emerald-950/50"
            >
              <span aria-hidden="true">⤓</span>
              <span>ব্যাকআপ ডাউনলোড করুন</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

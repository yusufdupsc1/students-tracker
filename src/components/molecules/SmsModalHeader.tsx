import { CloseIcon, KeyIcon, SmsIcon } from "../atoms";

export interface SmsModalHeaderProps {
  readonly showApiSettings: boolean;
  readonly gatewayReady: boolean;
  readonly onToggleApiSettings: () => void;
  readonly onClose: () => void;
}

export function SmsModalHeader({
  showApiSettings,
  gatewayReady,
  onToggleApiSettings,
  onClose,
}: SmsModalHeaderProps) {
  return (
    <div className="px-4 sm:px-5 py-3.5 border-b border-border bg-surface-raised flex items-center justify-between gap-2">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-accent-subtle text-accent flex items-center justify-center shrink-0">
          <SmsIcon size={18} />
        </div>
        <div className="min-w-0">
          <h2
            id="sms-modal-title"
            className="text-base sm:text-lg font-heading font-bold text-text-primary truncate"
          >
            অভিভাবক SMS গেটওয়ে
          </h2>
          <p className="text-xs text-text-secondary truncate">
            একক বা বাল্ক নির্বাচন করে ফলাফল বার্তা পাঠান
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleApiSettings}
          aria-expanded={showApiSettings}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-11 rounded-xl border text-xs font-semibold transition-all ${
            gatewayReady
              ? "bg-success-subtle border-success/30 text-success"
              : "bg-warning-subtle border-warning/40 text-warning"
          }`}
        >
          <KeyIcon size={14} className="shrink-0" />
          <span className="hidden sm:inline">
            {gatewayReady ? "API সংযুক্ত" : "API কী সেট করুন"}
          </span>
          <span className="sm:hidden">API</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="SMS উইন্ডো বন্ধ করুন"
          className="min-w-11 min-h-11 flex items-center justify-center rounded-xl text-text-secondary hover:bg-bg-secondary"
        >
          <CloseIcon size={18} />
        </button>
      </div>
    </div>
  );
}

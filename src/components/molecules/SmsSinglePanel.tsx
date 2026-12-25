import { toBn } from "../../lib/numerals";
import type { validateBdPhone } from "../../lib/phone";
import { buildDeviceSmsLink } from "../../lib/smsGateway";
import type { Student } from "../../types";
import { AlertCircleIcon, CheckIcon, SmsIcon } from "../atoms";

export interface SmsSinglePanelProps {
  readonly sortedStudents: readonly Student[];
  readonly studentId: string;
  readonly phone: string;
  readonly phoneValidation: ReturnType<typeof validateBdPhone>;
  readonly message: string;
  readonly segments: { readonly length: number; readonly segments: number };
  readonly sending: boolean;
  readonly gatewayReady: boolean;
  readonly result: { readonly ok: boolean; readonly text: string } | null;
  readonly onStudentChange: (id: string) => void;
  readonly onPhoneChange: (phone: string) => void;
  readonly onMessageChange: (message: string) => void;
  readonly onSend: () => void;
}

export function SmsSinglePanel({
  sortedStudents,
  studentId,
  phone,
  phoneValidation,
  message,
  segments,
  sending,
  gatewayReady,
  result,
  onStudentChange,
  onPhoneChange,
  onMessageChange,
  onSend,
}: SmsSinglePanelProps) {
  const canSend = phoneValidation.valid && Boolean(message.trim());

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block">
          <span className="block text-xs font-bold text-text-secondary mb-1">
            শিক্ষার্থী নির্বাচন
          </span>
          <select
            aria-label="SMS শিক্ষার্থী নির্বাচন"
            value={studentId}
            onChange={(e) => onStudentChange(e.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 min-h-11 text-sm font-semibold text-text-primary focus:border-accent focus:outline-none"
          >
            {sortedStudents.map((s) => (
              <option key={s.id} value={s.id}>
                রোল {toBn(s.roll)} — {s.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="block text-xs font-bold text-text-secondary mb-1">
            অভিভাবকের মোবাইল নম্বর (১১ ডিজিট)
          </span>
          <input
            type="tel"
            aria-label="SMS অভিভাবকের ফোন নম্বর"
            value={phone}
            onChange={(e) => onPhoneChange(e.target.value)}
            placeholder="017XXXXXXXX"
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 min-h-11 text-sm text-text-primary focus:border-accent focus:outline-none tabular-nums"
          />
        </label>
      </div>

      {phone.trim() && !phoneValidation.valid && (
        <p role="alert" className="text-xs text-danger font-medium">
          {phoneValidation.error ?? "সঠিক ১১ ডিজিট বাংলাদেশি নম্বর দিন।"}
        </p>
      )}

      <div>
        <div className="flex items-center justify-between mb-1 gap-2">
          <label
            htmlFor="single-sms-message"
            className="text-xs font-bold text-text-secondary"
          >
            SMS বার্তা
          </label>
          <span className="text-xs text-text-secondary tabular-nums">
            {toBn(segments.length)} অক্ষর • {toBn(segments.segments)} SMS
          </span>
        </div>
        <textarea
          id="single-sms-message"
          rows={5}
          value={message}
          onChange={(e) => onMessageChange(e.target.value)}
          className="w-full text-xs sm:text-sm p-3 rounded-xl bg-surface-raised border border-border text-text-primary leading-relaxed focus:bg-surface focus:border-accent focus:outline-none"
        />
      </div>

      {result && (
        <div
          role="status"
          className={`rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm font-medium flex items-center gap-2 ${
            result.ok
              ? "bg-success-subtle border-success/40 text-success"
              : "bg-danger-subtle border-danger/40 text-danger"
          }`}
        >
          {result.ok ? (
            <CheckIcon size={15} className="shrink-0" />
          ) : (
            <AlertCircleIcon size={15} className="shrink-0" />
          )}
          <span>{result.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-border">
        <a
          href={
            canSend && phoneValidation.normalizedLocal
              ? buildDeviceSmsLink(phoneValidation.normalizedLocal, message)
              : undefined
          }
          aria-disabled={!canSend}
          className={`w-full inline-flex items-center justify-center gap-2 rounded-xl border border-border px-4 py-2.5 min-h-11 text-xs sm:text-sm font-heading font-semibold transition-all ${
            canSend
              ? "bg-surface-raised hover:bg-bg-secondary text-text-primary"
              : "opacity-50 pointer-events-none bg-bg-secondary text-text-tertiary"
          }`}
        >
          <SmsIcon size={15} />
          <span>ফোন SMS অ্যাপে খুলুন</span>
        </a>

        <button
          type="button"
          disabled={sending || (gatewayReady && !canSend)}
          onClick={onSend}
          className="btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-11 rounded-xl text-xs sm:text-sm font-heading font-semibold disabled:opacity-50"
        >
          <SmsIcon size={15} />
          <span>
            {sending
              ? "পাঠানো হচ্ছে…"
              : gatewayReady
                ? "API দিয়ে SMS পাঠান"
                : "API কী যোগ করে পাঠান"}
          </span>
        </button>
      </div>
    </div>
  );
}

import { useMemo, useState } from "react";
import {
  parseBulkStudentLines,
  type ParsedBulkStudent,
} from "../../lib/bulkStudentParser";
import { toBn } from "../../lib/numerals";
import { ModalDialog } from "../molecules/ModalDialog";

export interface QuickBulkStudentModalProps {
  readonly isOpen: boolean;
  readonly className: string;
  readonly nextRoll: number;
  readonly saving: boolean;
  readonly error: string | null;
  readonly onClose: () => void;
  readonly onSaveBatch: (rows: ParsedBulkStudent[]) => Promise<void>;
}

/**
 * Fast multi-student admission modal for pasting or typing a list of new students
 * (especially useful for adding all new Class 1 students at the start of a new year).
 */
export default function QuickBulkStudentModal({
  isOpen,
  className,
  nextRoll,
  saving,
  error,
  onClose,
  onSaveBatch,
}: QuickBulkStudentModalProps) {
  const [rawText, setRawText] = useState("");
  const parsed = useMemo(
    () => parseBulkStudentLines(rawText, nextRoll),
    [rawText, nextRoll],
  );

  async function handleSubmit() {
    if (parsed.length === 0 || saving) return;
    await onSaveBatch(parsed);
    setRawText("");
  }

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      labelledBy="quick-bulk-student-title"
      title={`${className} — একসাথে একাধিক শিক্ষার্থী যোগ`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <p className="text-xs sm:text-sm text-text-secondary">
          প্রতি লাইনে একজন শিক্ষার্থীর নাম লিখুন বা তালিকা পেস্ট করুন। ঐচ্ছিকভাবে কমা
          দিয়ে অভিভাবক, মোবাইল ও লিঙ্গ যোগ করতে পারেন (যেমন:{" "}
          <span className="font-semibold text-text-primary">
            আরাফাত হোসেন, কামাল উদ্দিন, ০১৭১১০০০০০০, ছেলে
          </span>
          )। রোল নম্বর স্বয়ংক্রিয়ভাবে{" "}
          <b className="text-text-primary tabular-nums">{toBn(nextRoll)}</b>{" "}
          থেকে বসবে।
        </p>

        <textarea
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          rows={6}
          placeholder={
            "আরাফাত হোসেন, কামাল উদ্দিন, ০১৭১১০০০০০০, ছেলে\nসুমাইয়া আক্তার, রফিকুল ইসলাম, ০১৮১২০০০০০০, মেয়ে\nতানভীর ইসলাম"
          }
          aria-label="একাধিক শিক্ষার্থীর তালিকা"
          className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-text-primary outline-none focus:border-bd-green-700 focus:ring-2 focus:ring-bd-green-700/20"
        />

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger/40 bg-danger-subtle px-3.5 py-2.5 text-xs font-semibold text-danger"
          >
            {error}
          </div>
        )}

        {parsed.length > 0 && (
          <div className="rounded-xl border border-border bg-surface-raised overflow-hidden">
            <div className="px-3.5 py-2 border-b border-border flex items-center justify-between text-xs font-semibold text-text-secondary">
              <span>প্রিভিউ ({toBn(parsed.length)} জন শিক্ষার্থী)</span>
              <span className="tabular-nums">
                রোল {toBn(parsed[0]!.roll)} –{" "}
                {toBn(parsed[parsed.length - 1]!.roll)}
              </span>
            </div>
            <div className="max-h-48 overflow-y-auto divide-y divide-border-hairline text-xs">
              {parsed.map((row) => (
                <div
                  key={`${row.roll}-${row.name}`}
                  className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-bd-green-900 dark:text-emerald-200 font-bold tabular-nums shrink-0">
                      রোল {toBn(row.roll)}
                    </span>
                    <span className="font-semibold text-text-primary truncate">
                      {row.name}
                    </span>
                  </div>
                  <div className="text-text-secondary flex items-center gap-2">
                    {row.guardian && <span>{row.guardian}</span>}
                    {row.phone && (
                      <span className="tabular-nums">{row.phone}</span>
                    )}
                    {row.gender && (
                      <span>{row.gender === "male" ? "ছেলে" : "মেয়ে"}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-border bg-surface hover:bg-surface-raised text-xs sm:text-sm font-semibold text-text-primary cursor-pointer"
          >
            বাতিল
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={parsed.length === 0 || saving}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-bd-green-800 hover:bg-bd-green-900 text-white text-xs sm:text-sm font-heading font-bold shadow-xs cursor-pointer disabled:opacity-50"
          >
            {saving
              ? "সংরক্ষণ হচ্ছে…"
              : `${toBn(parsed.length)} জন শিক্ষার্থী যোগ করুন`}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}

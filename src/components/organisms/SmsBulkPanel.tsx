import { toBn } from "../../lib/numerals";
import type { validateBdPhone } from "../../lib/phone";
import type { BulkSmsItemStatus, SmsMessageFormat } from "../../lib/smsGateway";
import type { Student } from "../../types";
import { Button, SmsIcon } from "../atoms";
import { SmsBulkRecipientList } from "../molecules/SmsBulkRecipientList";

export interface SmsBulkPanelProps {
  readonly sortedStudents: readonly Student[];
  readonly validCount: number;
  readonly selectedBulkCount: number;
  readonly selectedIds: ReadonlySet<string>;
  readonly validatedMap: ReadonlyMap<
    string,
    ReturnType<typeof validateBdPhone>
  >;
  readonly gatewayReady: boolean;
  readonly smsFormat: SmsMessageFormat;
  readonly bulkMessageMode: "personalized" | "custom";
  readonly bulkCustomMessage: string;
  readonly bulkPreviewText: string;
  readonly bulkSegments: { readonly length: number; readonly segments: number };
  readonly bulkTotalSegments: number;
  readonly bulkSending: boolean;
  readonly bulkResults: Readonly<Record<string, BulkSmsItemStatus>>;
  readonly onOpenApiSettings: () => void;
  readonly onToggleStudent: (id: string) => void;
  readonly onSelectAllValid: () => void;
  readonly onClearSelection: () => void;
  readonly onSmsFormatChange: (format: SmsMessageFormat) => void;
  readonly onMessageModeChange: (mode: "personalized" | "custom") => void;
  readonly onCustomMessageChange: (msg: string) => void;
  readonly onSendBulk: () => void;
  readonly onClose: () => void;
}

export function SmsBulkPanel({
  sortedStudents,
  validCount,
  selectedBulkCount,
  selectedIds,
  validatedMap,
  gatewayReady,
  smsFormat,
  bulkMessageMode,
  bulkCustomMessage,
  bulkPreviewText,
  bulkSegments,
  bulkTotalSegments,
  bulkSending,
  bulkResults,
  onOpenApiSettings,
  onToggleStudent,
  onSelectAllValid,
  onClearSelection,
  onSmsFormatChange,
  onMessageModeChange,
  onCustomMessageChange,
  onSendBulk,
  onClose,
}: SmsBulkPanelProps) {
  const bulkDoneCount = Object.keys(bulkResults).length;
  const bulkSuccessCount = Object.values(bulkResults).filter(
    (r) => r.ok,
  ).length;
  const bulkFailCount = bulkDoneCount - bulkSuccessCount;

  return (
    <div className="space-y-4">
      {!gatewayReady && (
        <div className="rounded-xl bg-warning-subtle border border-warning/40 px-3.5 py-2.5 text-xs text-warning font-medium flex flex-wrap items-center justify-between gap-2">
          <span>
            বাল্ক SMS পাঠাতে উপরের <strong>API কী সেট করুন</strong> বাটনে ক্লিক করে
            আপনার SMS API Key যোগ করুন।
          </span>
          <button
            type="button"
            onClick={onOpenApiSettings}
            className="underline font-bold"
          >
            এখনই সেট করুন
          </button>
        </div>
      )}

      <SmsBulkRecipientList
        sortedStudents={sortedStudents}
        validCount={validCount}
        selectedCount={selectedBulkCount}
        selectedIds={selectedIds}
        validatedMap={validatedMap}
        bulkResults={bulkResults}
        bulkSending={bulkSending}
        onToggle={onToggleStudent}
        onSelectAllValid={onSelectAllValid}
        onClearSelection={onClearSelection}
      />

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg bg-surface-raised p-0.5 border border-border text-xs font-semibold">
            {(["personalized", "custom"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onMessageModeChange(m)}
                className={`px-3 py-1.5 rounded-md transition-all ${bulkMessageMode === m ? "bg-surface text-accent shadow-xs font-bold" : "text-text-secondary"}`}
              >
                {m === "personalized"
                  ? "ব্যক্তিগত ফলাফল বার্তা"
                  : "কাস্টম বার্তা (সবার জন্য)"}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {bulkMessageMode === "personalized" && (
              <button
                type="button"
                onClick={() =>
                  onSmsFormatChange(
                    smsFormat === "compact" ? "full" : "compact",
                  )
                }
                className="px-2 py-1 rounded-md border border-border bg-surface text-micro font-bold text-accent"
              >
                {smsFormat === "compact" ? "সংক্ষিপ্ত ✓" : "পূর্ণ বার্তা"}
              </button>
            )}
            <span className="text-xs text-text-secondary tabular-nums">
              {toBn(bulkSegments.segments)} SMS/জন • মোট ~
              {toBn(bulkTotalSegments)} SMS
            </span>
          </div>
        </div>

        {bulkMessageMode === "custom" ? (
          <textarea
            rows={4}
            aria-label="বাল্ক কাস্টম SMS বার্তা"
            value={bulkCustomMessage}
            onChange={(e) => onCustomMessageChange(e.target.value)}
            placeholder="নির্বাচিত সকল অভিভাবকের জন্য কাস্টম বার্তা লিখুন…"
            className="w-full text-xs sm:text-sm p-3 rounded-xl bg-surface-raised border border-border text-text-primary leading-relaxed focus:bg-surface focus:border-accent focus:outline-none"
          />
        ) : (
          <div className="rounded-xl bg-surface-raised border border-border p-3 text-xs text-text-secondary leading-relaxed max-h-28 overflow-y-auto whitespace-pre-line">
            {bulkPreviewText ||
              "প্রিভিউ দেখতে অন্তত একজন বৈধ নম্বরধারী শিক্ষার্থী নির্বাচন করুন।"}
          </div>
        )}
      </div>

      {bulkDoneCount > 0 && (
        <div
          role="status"
          className="rounded-xl border border-border bg-surface-raised px-3.5 py-2.5 text-xs sm:text-sm font-semibold flex flex-wrap items-center justify-between gap-2"
        >
          <span className="text-text-primary">
            অগ্রগতি: {toBn(bulkDoneCount)} / {toBn(selectedBulkCount)} জন
          </span>
          <div className="flex items-center gap-3">
            <span className="text-success">সফল: {toBn(bulkSuccessCount)}</span>
            {bulkFailCount > 0 && (
              <span className="text-danger">ব্যর্থ: {toBn(bulkFailCount)}</span>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2 border-t border-border">
        <Button variant="secondary" size="sm" onClick={onClose}>
          বন্ধ করুন
        </Button>
        <button
          type="button"
          disabled={
            bulkSending ||
            selectedBulkCount === 0 ||
            (bulkMessageMode === "custom" && !bulkCustomMessage.trim())
          }
          onClick={onSendBulk}
          className="btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-11 rounded-xl text-xs sm:text-sm font-heading font-semibold disabled:opacity-50"
        >
          <SmsIcon size={15} />
          <span>
            {bulkSending
              ? `পাঠানো হচ্ছে (${toBn(bulkDoneCount)}/${toBn(selectedBulkCount)})…`
              : `নির্বাচিতদের SMS পাঠান (${toBn(selectedBulkCount)} জন)`}
          </span>
        </button>
      </div>
    </div>
  );
}

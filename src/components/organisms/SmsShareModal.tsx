import { useRef } from "react";
import { useDialogFocusTrap } from "../../hooks/useDialogFocusTrap";
import {
  useSmsShareModalState,
  type SmsModalMode,
} from "../../hooks/useSmsShareModalState";
import { toBn } from "../../lib/numerals";
import type { Student } from "../../types";
import { SmsApiSettingsPanel } from "../molecules/SmsApiSettingsPanel";
import { SmsModalHeader } from "../molecules/SmsModalHeader";
import { SmsSinglePanel } from "../molecules/SmsSinglePanel";
import { SmsBulkPanel } from "./SmsBulkPanel";

export type { SmsModalMode };

export interface SmsShareModalProps {
  readonly isOpen: boolean;
  readonly sortedStudents: readonly Student[];
  readonly selectedStudent: Student | undefined;
  readonly defaultMode?: SmsModalMode;
  readonly buildMessageForStudent: (student: Student) => string;
  readonly onClose: () => void;
}

/** Accessible Guardian SMS modal supporting Single & Bulk sending + API Key config. */
export function SmsShareModal({
  isOpen,
  sortedStudents,
  selectedStudent,
  defaultMode = "single",
  buildMessageForStudent,
  onClose,
}: SmsShareModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const s = useSmsShareModalState({
    isOpen,
    sortedStudents,
    selectedStudent,
    defaultMode,
    buildMessageForStudent,
  });

  useDialogFocusTrap({
    active: isOpen,
    containerRef: modalRef,
    onClose,
    initialFocusSelector: "button, input, select",
    restoreFocus: false,
  });

  if (!isOpen) return null;

  const tabs: readonly {
    id: SmsModalMode;
    label: string;
    activeClass: string;
  }[] = [
    {
      id: "single",
      label: "একক SMS",
      activeClass: "bg-surface text-accent shadow-xs",
    },
    {
      id: "bulk",
      label: `বাল্ক SMS (${toBn(s.validStudents.length)} বৈধ নম্বর)`,
      activeClass: "bg-bd-green-800 text-white shadow-xs",
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-sm no-print"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sms-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-surface border border-border rounded-2xl shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col max-h-[92vh]"
      >
        <SmsModalHeader
          showApiSettings={s.showApiSettings}
          gatewayReady={s.gatewayReady}
          onToggleApiSettings={() => {
            s.setShowApiSettings((v) => {
              const next = !v;
              if (next)
                bodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
              return next;
            });
          }}
          onClose={onClose}
        />

        <div ref={bodyRef} className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {s.showApiSettings && (
            <SmsApiSettingsPanel
              config={s.config}
              configSavedNotice={s.configSavedNotice}
              onChange={s.setConfig}
              onSave={s.handleSaveConfig}
              onClear={s.handleClearConfig}
            />
          )}

          <div
            className="grid grid-cols-2 rounded-xl bg-surface-raised p-1 border border-border gap-1"
            role="tablist"
            aria-label="SMS পাঠানোর ধরন"
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={s.mode === tab.id}
                onClick={() => s.setMode(tab.id)}
                className={`min-h-11 rounded-lg px-3 py-2 text-xs sm:text-sm font-heading font-bold transition-all ${
                  s.mode === tab.id
                    ? tab.activeClass
                    : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {s.mode === "single" ? (
            <SmsSinglePanel
              sortedStudents={sortedStudents}
              studentId={s.singleStudentId}
              phone={s.singlePhone}
              phoneValidation={s.singlePhoneVal}
              smsFormat={s.smsFormat}
              message={s.singleMessage}
              segments={s.singleSegments}
              sending={s.singleSending}
              gatewayReady={s.gatewayReady}
              result={s.singleResult}
              onStudentChange={s.handleSingleStudentChange}
              onPhoneChange={s.setSinglePhone}
              onSmsFormatChange={s.handleSmsFormatChange}
              onMessageChange={s.setSingleMessage}
              onSend={() => {
                if (!s.gatewayReady) {
                  bodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                }
                void s.handleSendSingle();
              }}
            />
          ) : (
            <SmsBulkPanel
              sortedStudents={sortedStudents}
              validCount={s.validStudents.length}
              selectedBulkCount={s.selectedBulkStudents.length}
              selectedIds={s.selectedIds}
              validatedMap={s.validatedMap}
              gatewayReady={s.gatewayReady}
              smsFormat={s.smsFormat}
              bulkMessageMode={s.bulkMessageMode}
              bulkCustomMessage={s.bulkCustomMessage}
              bulkPreviewText={s.bulkPreviewText}
              bulkSegments={s.bulkSegments}
              bulkTotalSegments={s.bulkTotalSegments}
              bulkSending={s.bulkSending}
              bulkResults={s.bulkResults}
              onOpenApiSettings={() => {
                s.setShowApiSettings(true);
                bodyRef.current?.scrollTo({ top: 0, behavior: "smooth" });
              }}
              onToggleStudent={s.toggleStudentSelection}
              onSelectAllValid={s.handleSelectAllValid}
              onClearSelection={s.handleClearSelection}
              onSmsFormatChange={s.handleSmsFormatChange}
              onMessageModeChange={s.setBulkMessageMode}
              onCustomMessageChange={s.setBulkCustomMessage}
              onSendBulk={() => void s.handleSendBulk()}
              onClose={onClose}
            />
          )}
        </div>
      </div>
    </div>
  );
}

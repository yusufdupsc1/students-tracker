import { useEffect, useMemo, useRef, useState } from "react";
import { useDialogFocusTrap } from "../../hooks/useDialogFocusTrap";
import { toBn } from "../../lib/numerals";
import { validateBdPhone } from "../../lib/phone";
import {
  buildDeviceSmsLink,
  clearSmsConfig,
  countSmsSegments,
  DEFAULT_SMS_CONFIG,
  isSmsGatewayReady,
  loadSmsConfig,
  saveSmsConfig,
  sendBulkSms,
  sendSmsViaGateway,
  SMS_PROVIDERS,
  type BulkSmsItemStatus,
  type SmsGatewayConfig,
  type SmsProviderId,
} from "../../lib/smsGateway";
import type { Student } from "../../types";
import {
  AlertCircleIcon,
  Button,
  CheckIcon,
  CloseIcon,
  EyeIcon,
  EyeOffIcon,
  KeyIcon,
  SmsIcon,
} from "../atoms";

export type SmsModalMode = "single" | "bulk";

export interface SmsShareModalProps {
  readonly isOpen: boolean;
  readonly sortedStudents: readonly Student[];
  readonly selectedStudent: Student | undefined;
  readonly defaultMode?: SmsModalMode;
  readonly buildMessageForStudent: (student: Student) => string;
  readonly onClose: () => void;
}

/**
 * Accessible Guardian SMS sending widget supporting Single & Bulk Selection
 * with plug-and-play Bangladesh SMS API Key configuration and native device SMS fallback.
 */
export function SmsShareModal({
  isOpen,
  sortedStudents,
  selectedStudent,
  defaultMode = "single",
  buildMessageForStudent,
  onClose,
}: SmsShareModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<SmsModalMode>(defaultMode);
  const [config, setConfig] = useState<SmsGatewayConfig>(() => loadSmsConfig());
  const [showApiSettings, setShowApiSettings] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [configSavedNotice, setConfigSavedNotice] = useState(false);

  // Single SMS state
  const [singleStudentId, setSingleStudentId] = useState<string>(
    selectedStudent?.id ?? sortedStudents[0]?.id ?? "",
  );
  const [singlePhone, setSinglePhone] = useState<string>(
    selectedStudent?.phone ?? sortedStudents[0]?.phone ?? "",
  );
  const [singleMessage, setSingleMessage] = useState<string>("");
  const [singleSending, setSingleSending] = useState(false);
  const [singleResult, setSingleResult] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Bulk SMS state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkMessageMode, setBulkMessageMode] = useState<
    "personalized" | "custom"
  >("personalized");
  const [bulkCustomMessage, setBulkCustomMessage] = useState<string>("");
  const [bulkSending, setBulkSending] = useState(false);
  const [bulkResults, setBulkResults] = useState<
    Record<string, BulkSmsItemStatus>
  >({});

  const validatedMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof validateBdPhone>>();
    for (const s of sortedStudents) {
      map.set(s.id, validateBdPhone(s.phone ?? ""));
    }
    return map;
  }, [sortedStudents]);

  const validStudents = useMemo(
    () => sortedStudents.filter((s) => validatedMap.get(s.id)?.valid),
    [sortedStudents, validatedMap],
  );

  // Reset state whenever the modal opens
  useEffect(() => {
    if (!isOpen) return;
    const loaded = loadSmsConfig();
    setConfig(loaded);
    setMode(defaultMode);
    setShowApiSettings(false);
    setConfigSavedNotice(false);
    setSingleResult(null);
    setBulkResults({});

    const initialStudent = selectedStudent ?? sortedStudents[0];
    setSingleStudentId(initialStudent?.id ?? "");
    setSinglePhone(initialStudent?.phone ?? "");
    setSingleMessage(
      initialStudent ? buildMessageForStudent(initialStudent) : "",
    );

    const nextValidIds = new Set<string>();
    for (const s of sortedStudents) {
      if (validateBdPhone(s.phone ?? "").valid) {
        nextValidIds.add(s.id);
      }
    }
    setSelectedIds(nextValidIds);
    setBulkMessageMode("personalized");
    setBulkCustomMessage("");
  }, [
    isOpen,
    defaultMode,
    selectedStudent,
    sortedStudents,
    buildMessageForStudent,
  ]);

  useDialogFocusTrap({
    active: isOpen,
    containerRef: modalRef,
    onClose,
    initialFocusSelector: "button, input, select",
    restoreFocus: false,
  });

  if (!isOpen) return null;

  const gatewayReady = isSmsGatewayReady(config);
  const activeProviderMeta =
    SMS_PROVIDERS.find((p) => p.id === config.provider) ?? SMS_PROVIDERS[0]!;

  const singlePhoneVal = validateBdPhone(singlePhone);
  const singleSegments = countSmsSegments(singleMessage);

  const selectedBulkStudents = sortedStudents.filter(
    (s) => selectedIds.has(s.id) && validatedMap.get(s.id)?.valid,
  );
  const bulkPreviewText =
    bulkMessageMode === "custom"
      ? bulkCustomMessage
      : selectedBulkStudents[0]
        ? buildMessageForStudent(selectedBulkStudents[0])
        : "";
  const bulkSegments = countSmsSegments(bulkPreviewText);

  const handleSingleStudentChange = (nextId: string) => {
    setSingleStudentId(nextId);
    setSingleResult(null);
    const found = sortedStudents.find((s) => s.id === nextId);
    if (found) {
      setSinglePhone(found.phone ?? "");
      setSingleMessage(buildMessageForStudent(found));
    }
  };

  const handleSaveConfig = () => {
    saveSmsConfig(config);
    setConfig(loadSmsConfig());
    setConfigSavedNotice(true);
    setTimeout(() => setConfigSavedNotice(false), 2500);
  };

  const handleClearConfig = () => {
    clearSmsConfig();
    setConfig(DEFAULT_SMS_CONFIG);
    setConfigSavedNotice(false);
  };

  const handleSendSingle = async () => {
    if (!gatewayReady) {
      setShowApiSettings(true);
      setSingleResult({
        ok: false,
        text: "API দিয়ে SMS পাঠাতে নিচে আপনার SMS API Key যোগ করে সংরক্ষণ করুন।",
      });
      return;
    }
    if (!singlePhoneVal.valid || !singleMessage.trim()) return;
    setSingleSending(true);
    setSingleResult(null);
    const res = await sendSmsViaGateway(config, {
      phone: singlePhone,
      message: singleMessage,
    });
    setSingleSending(false);
    setSingleResult({
      ok: res.ok,
      text: res.ok
        ? `সফলভাবে ${singlePhoneVal.normalizedLocal} নম্বরে SMS পাঠানো হয়েছে।`
        : (res.error ?? "SMS পাঠাতে ব্যর্থ হয়েছে।"),
    });
  };

  const toggleStudentSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllValid = () => {
    setSelectedIds(new Set(validStudents.map((s) => s.id)));
  };

  const handleClearSelection = () => {
    setSelectedIds(new Set());
  };

  const handleSendBulk = async () => {
    if (!gatewayReady) {
      setShowApiSettings(true);
      return;
    }
    if (selectedBulkStudents.length === 0) return;
    if (bulkMessageMode === "custom" && !bulkCustomMessage.trim()) return;

    setBulkSending(true);
    setBulkResults({});

    const recipients = selectedBulkStudents.map((s) => ({
      studentId: s.id,
      studentName: s.name,
      phone: s.phone ?? "",
      message:
        bulkMessageMode === "custom"
          ? bulkCustomMessage.trim()
          : buildMessageForStudent(s),
    }));

    await sendBulkSms(config, recipients, (status) => {
      setBulkResults((prev) => ({ ...prev, [status.studentId]: status }));
    });
    setBulkSending(false);
  };

  const bulkDoneCount = Object.keys(bulkResults).length;
  const bulkSuccessCount = Object.values(bulkResults).filter(
    (r) => r.ok,
  ).length;
  const bulkFailCount = bulkDoneCount - bulkSuccessCount;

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
        {/* Header */}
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
              onClick={() => setShowApiSettings((v) => !v)}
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

        {/* Scrollable Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {/* Collapsible API Key Setup Panel */}
          {showApiSettings && (
            <div className="rounded-xl border border-border bg-surface-raised p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyIcon size={15} className="text-accent shrink-0" />
                  <h3 className="text-sm font-heading font-bold text-text-primary">
                    SMS API কনফিগারেশন (একবার সেট করলেই চালু)
                  </h3>
                </div>
                {configSavedNotice && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-success">
                    <CheckIcon size={13} /> সংরক্ষিত
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-semibold text-text-secondary mb-1">
                    SMS প্রোভাইডার
                  </span>
                  <select
                    aria-label="SMS প্রোভাইডার"
                    value={config.provider}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        provider: e.target.value as SmsProviderId,
                      }))
                    }
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 min-h-11 text-sm text-text-primary focus:border-accent focus:outline-none"
                  >
                    {SMS_PROVIDERS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="block text-xs font-semibold text-text-secondary mb-1">
                    Sender ID / SID
                  </span>
                  <input
                    type="text"
                    value={config.senderId}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        senderId: e.target.value,
                      }))
                    }
                    placeholder={activeProviderMeta.senderIdPlaceholder}
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 min-h-11 text-sm text-text-primary focus:border-accent focus:outline-none"
                  />
                </label>
              </div>

              <div>
                <label
                  htmlFor="sms-api-key-input"
                  className="block text-xs font-semibold text-text-secondary mb-1"
                >
                  API Key / Token
                </label>
                <div className="relative flex items-center">
                  <input
                    id="sms-api-key-input"
                    type={showApiKey ? "text" : "password"}
                    value={config.apiKey}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, apiKey: e.target.value }))
                    }
                    placeholder="আপনার SMS গেটওয়ে API Key এখানে পেস্ট করুন"
                    className="w-full rounded-xl border border-border bg-surface pl-3 pr-12 py-2 min-h-11 text-sm text-text-primary focus:border-accent focus:outline-none font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((v) => !v)}
                    aria-label={showApiKey ? "API কী লুকান" : "API কী দেখুন"}
                    className="absolute right-1 min-w-10 min-h-10 flex items-center justify-center rounded-lg text-text-secondary hover:bg-bg-secondary"
                  >
                    {showApiKey ? (
                      <EyeOffIcon size={16} />
                    ) : (
                      <EyeIcon size={16} />
                    )}
                  </button>
                </div>
              </div>

              {config.provider === "custom" && (
                <label className="block">
                  <span className="block text-xs font-semibold text-text-secondary mb-1">
                    কাস্টম গেটওয়ে Endpoint URL
                  </span>
                  <input
                    type="url"
                    value={config.customEndpoint}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        customEndpoint: e.target.value,
                      }))
                    }
                    placeholder="https://your-gateway.example.com/api/send-sms"
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 min-h-11 text-sm text-text-primary focus:border-accent focus:outline-none font-mono"
                  />
                </label>
              )}

              <p className="text-xs text-text-secondary">
                {activeProviderMeta.helperText}। API Key শুধুমাত্র আপনার এই
                ডিভাইসের ব্রাউজারে নিরাপদে সংরক্ষিত থাকে।
              </p>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleClearConfig}
                >
                  মুছুন
                </Button>
                <Button variant="primary" size="sm" onClick={handleSaveConfig}>
                  API কী সংরক্ষণ করুন
                </Button>
              </div>
            </div>
          )}

          {/* Mode Tabs: Single vs Bulk */}
          <div
            className="grid grid-cols-2 rounded-xl bg-surface-raised p-1 border border-border gap-1"
            role="tablist"
            aria-label="SMS পাঠানোর ধরন"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "single"}
              onClick={() => setMode("single")}
              className={`min-h-11 rounded-lg px-3 py-2 text-xs sm:text-sm font-heading font-bold transition-all ${
                mode === "single"
                  ? "bg-surface text-accent shadow-xs"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              একক SMS
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "bulk"}
              onClick={() => setMode("bulk")}
              className={`min-h-11 rounded-lg px-3 py-2 text-xs sm:text-sm font-heading font-bold transition-all ${
                mode === "bulk"
                  ? "bg-bd-green-800 text-white shadow-xs"
                  : "text-text-secondary hover:text-text-primary"
              }`}
            >
              বাল্ক SMS ({toBn(validStudents.length)} বৈধ নম্বর)
            </button>
          </div>

          {/* SINGLE SMS MODE */}
          {mode === "single" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-bold text-text-secondary mb-1">
                    শিক্ষার্থী নির্বাচন
                  </span>
                  <select
                    aria-label="SMS শিক্ষার্থী নির্বাচন"
                    value={singleStudentId}
                    onChange={(e) => handleSingleStudentChange(e.target.value)}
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
                    value={singlePhone}
                    onChange={(e) => {
                      setSinglePhone(e.target.value);
                      setSingleResult(null);
                    }}
                    placeholder="017XXXXXXXX"
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 min-h-11 text-sm text-text-primary focus:border-accent focus:outline-none tabular-nums"
                  />
                </label>
              </div>

              {singlePhone.trim() && !singlePhoneVal.valid && (
                <p role="alert" className="text-xs text-danger font-medium">
                  {singlePhoneVal.error ?? "সঠিক ১১ ডিজিট বাংলাদেশি নম্বর দিন।"}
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
                    {toBn(singleSegments.length)} অক্ষর •{" "}
                    {toBn(singleSegments.segments)} SMS
                  </span>
                </div>
                <textarea
                  id="single-sms-message"
                  rows={5}
                  value={singleMessage}
                  onChange={(e) => setSingleMessage(e.target.value)}
                  className="w-full text-xs sm:text-sm p-3 rounded-xl bg-surface-raised border border-border text-text-primary leading-relaxed focus:bg-surface focus:border-accent focus:outline-none"
                />
              </div>

              {singleResult && (
                <div
                  role="status"
                  className={`rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm font-medium flex items-center gap-2 ${
                    singleResult.ok
                      ? "bg-success-subtle border-success/40 text-success"
                      : "bg-danger-subtle border-danger/40 text-danger"
                  }`}
                >
                  {singleResult.ok ? (
                    <CheckIcon size={15} className="shrink-0" />
                  ) : (
                    <AlertCircleIcon size={15} className="shrink-0" />
                  )}
                  <span>{singleResult.text}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-border">
                <a
                  href={
                    singlePhoneVal.valid &&
                    singlePhoneVal.normalizedLocal &&
                    singleMessage.trim()
                      ? buildDeviceSmsLink(
                          singlePhoneVal.normalizedLocal,
                          singleMessage,
                        )
                      : undefined
                  }
                  aria-disabled={!singlePhoneVal.valid || !singleMessage.trim()}
                  className={`w-full inline-flex items-center justify-center gap-2 rounded-xl border border-border px-4 py-2.5 min-h-11 text-xs sm:text-sm font-heading font-semibold transition-all ${
                    singlePhoneVal.valid && singleMessage.trim()
                      ? "bg-surface-raised hover:bg-bg-secondary text-text-primary"
                      : "opacity-50 pointer-events-none bg-bg-secondary text-text-tertiary"
                  }`}
                >
                  <SmsIcon size={15} />
                  <span>ফোন SMS অ্যাপে খুলুন</span>
                </a>

                <button
                  type="button"
                  disabled={
                    singleSending ||
                    !singlePhoneVal.valid ||
                    !singleMessage.trim()
                  }
                  onClick={() => void handleSendSingle()}
                  className="btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-11 rounded-xl text-xs sm:text-sm font-heading font-semibold disabled:opacity-50"
                >
                  <SmsIcon size={15} />
                  <span>
                    {singleSending
                      ? "পাঠানো হচ্ছে…"
                      : gatewayReady
                        ? "API দিয়ে SMS পাঠান"
                        : "API কী যোগ করে পাঠান"}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            /* BULK SELECTION SMS MODE */
            <div className="space-y-4">
              {!gatewayReady && (
                <div className="rounded-xl bg-warning-subtle border border-warning/40 px-3.5 py-2.5 text-xs text-warning font-medium flex flex-wrap items-center justify-between gap-2">
                  <span>
                    বাল্ক SMS পাঠাতে উপরের <strong>API কী সেট করুন</strong> বাটনে
                    ক্লিক করে আপনার SMS API Key যোগ করুন।
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowApiSettings(true)}
                    className="underline font-bold"
                  >
                    এখনই সেট করুন
                  </button>
                </div>
              )}

              {/* Student Selection Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-text-secondary">
                  নির্বাচিত:{" "}
                  <span className="text-text-primary font-bold tabular-nums">
                    {toBn(selectedBulkStudents.length)}
                  </span>{" "}
                  / {toBn(sortedStudents.length)} জন
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSelectAllValid}
                    className="px-3 py-1.5 min-h-9 rounded-lg border border-border bg-surface-raised hover:bg-bg-secondary text-xs font-semibold text-text-primary"
                  >
                    বৈধ সব নির্বাচন ({toBn(validStudents.length)})
                  </button>
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className="px-3 py-1.5 min-h-9 rounded-lg border border-border bg-surface hover:bg-bg-secondary text-xs font-semibold text-text-secondary"
                  >
                    মুছুন
                  </button>
                </div>
              </div>

              {/* Student Checklist */}
              <div className="rounded-xl border border-border divide-y divide-border max-h-52 overflow-y-auto bg-surface">
                {sortedStudents.map((s) => {
                  const pVal = validatedMap.get(s.id);
                  const isValid = Boolean(pVal?.valid);
                  const isChecked = isValid && selectedIds.has(s.id);
                  const status = bulkResults[s.id];

                  return (
                    <label
                      key={s.id}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 min-h-11 transition-colors ${
                        isValid
                          ? "cursor-pointer hover:bg-surface-raised"
                          : "opacity-60 cursor-not-allowed bg-bg-secondary/40"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          disabled={!isValid || bulkSending}
                          checked={isChecked}
                          onChange={() => toggleStudentSelection(s.id)}
                          className="w-4 h-4 accent-bd-green-700 shrink-0"
                        />
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-surface-raised border border-border text-xs font-bold text-text-secondary whitespace-nowrap tabular-nums">
                          রোল {toBn(s.roll)}
                        </span>
                        <span className="text-xs sm:text-sm font-semibold text-text-primary truncate">
                          {s.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {status ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold ${
                              status.ok
                                ? "bg-success-subtle text-success"
                                : "bg-danger-subtle text-danger"
                            }`}
                            title={status.error}
                          >
                            {status.ok ? "পাঠানো হয়েছে" : "ব্যর্থ"}
                          </span>
                        ) : isValid ? (
                          <span className="text-xs text-text-secondary font-mono tabular-nums">
                            {pVal?.masked}
                          </span>
                        ) : (
                          <span className="text-xs text-warning font-semibold">
                            নম্বর নেই
                          </span>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>

              {/* Bulk Message Content Selector */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg bg-surface-raised p-0.5 border border-border text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setBulkMessageMode("personalized")}
                      className={`px-3 py-1.5 rounded-md transition-all ${
                        bulkMessageMode === "personalized"
                          ? "bg-surface text-accent shadow-xs font-bold"
                          : "text-text-secondary"
                      }`}
                    >
                      ব্যক্তিগত ফলাফল বার্তা
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkMessageMode("custom")}
                      className={`px-3 py-1.5 rounded-md transition-all ${
                        bulkMessageMode === "custom"
                          ? "bg-surface text-accent shadow-xs font-bold"
                          : "text-text-secondary"
                      }`}
                    >
                      কাস্টম বার্তা (সবার জন্য)
                    </button>
                  </div>
                  <span className="text-xs text-text-secondary tabular-nums">
                    ~{toBn(bulkSegments.length)} অক্ষর •{" "}
                    {toBn(bulkSegments.segments)} SMS/জন
                  </span>
                </div>

                {bulkMessageMode === "custom" ? (
                  <textarea
                    rows={4}
                    aria-label="বাল্ক কাস্টম SMS বার্তা"
                    value={bulkCustomMessage}
                    onChange={(e) => setBulkCustomMessage(e.target.value)}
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

              {/* Bulk Progress Summary */}
              {bulkDoneCount > 0 && (
                <div
                  role="status"
                  className="rounded-xl border border-border bg-surface-raised px-3.5 py-2.5 text-xs sm:text-sm font-semibold flex flex-wrap items-center justify-between gap-2"
                >
                  <span className="text-text-primary">
                    অগ্রগতি: {toBn(bulkDoneCount)} /{" "}
                    {toBn(selectedBulkStudents.length)} জন
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="text-success">
                      সফল: {toBn(bulkSuccessCount)}
                    </span>
                    {bulkFailCount > 0 && (
                      <span className="text-danger">
                        ব্যর্থ: {toBn(bulkFailCount)}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Bulk Footer Actions */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2 border-t border-border">
                <Button variant="secondary" size="sm" onClick={onClose}>
                  বন্ধ করুন
                </Button>
                <button
                  type="button"
                  disabled={
                    bulkSending ||
                    selectedBulkStudents.length === 0 ||
                    (bulkMessageMode === "custom" && !bulkCustomMessage.trim())
                  }
                  onClick={() => void handleSendBulk()}
                  className="btn-primary inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-11 rounded-xl text-xs sm:text-sm font-heading font-semibold disabled:opacity-50"
                >
                  <SmsIcon size={15} />
                  <span>
                    {bulkSending
                      ? `পাঠানো হচ্ছে (${toBn(bulkDoneCount)}/${toBn(selectedBulkStudents.length)})…`
                      : `নির্বাচিতদের SMS পাঠান (${toBn(selectedBulkStudents.length)} জন)`}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

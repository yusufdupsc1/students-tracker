import { useEffect, useMemo, useRef, useState } from "react";
import { validateBdPhone } from "../lib/phone";
import {
  clearSmsConfig,
  compactSmsMessage,
  countSmsSegments,
  DEFAULT_SMS_CONFIG,
  isSmsGatewayReady,
  loadSmsConfig,
  saveSmsConfig,
  sendBulkSms,
  sendSmsViaGateway,
  type BulkSmsItemStatus,
  type SmsGatewayConfig,
  type SmsMessageFormat,
} from "../lib/smsGateway";
import type { Student } from "../types";

export type SmsModalMode = "single" | "bulk";
export type { SmsMessageFormat };

interface UseSmsShareModalStateOptions {
  readonly isOpen: boolean;
  readonly sortedStudents: readonly Student[];
  readonly selectedStudent: Student | undefined;
  readonly defaultMode: SmsModalMode;
  readonly buildMessageForStudent: (student: Student) => string;
}

export function useSmsShareModalState({
  isOpen,
  sortedStudents,
  selectedStudent,
  defaultMode,
  buildMessageForStudent,
}: UseSmsShareModalStateOptions) {
  const [mode, setMode] = useState<SmsModalMode>(defaultMode);
  const [smsFormat, setSmsFormat] = useState<SmsMessageFormat>("compact");
  const [config, setConfig] = useState<SmsGatewayConfig>(() => loadSmsConfig());
  const [showApiSettings, setShowApiSettings] = useState(false);
  const [configSavedNotice, setConfigSavedNotice] = useState(false);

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

  const wasOpenRef = useRef(false);
  const initDepsRef = useRef({
    defaultMode,
    selectedStudent,
    sortedStudents,
    buildMessageForStudent,
  });
  initDepsRef.current = {
    defaultMode,
    selectedStudent,
    sortedStudents,
    buildMessageForStudent,
  };

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const {
      defaultMode: initMode,
      selectedStudent: initSelected,
      sortedStudents: initSorted,
      buildMessageForStudent: initBuildMsg,
    } = initDepsRef.current;

    setConfig(loadSmsConfig());
    setMode(initMode);
    setSmsFormat("compact");
    setShowApiSettings(false);
    setConfigSavedNotice(false);
    setSingleResult(null);
    setBulkResults({});

    const initialStudent = initSelected ?? initSorted[0];
    setSingleStudentId(initialStudent?.id ?? "");
    setSinglePhone(initialStudent?.phone ?? "");
    setSingleMessage(
      initialStudent ? compactSmsMessage(initBuildMsg(initialStudent)) : "",
    );

    const nextValidIds = new Set<string>();
    for (const s of initSorted) {
      if (validateBdPhone(s.phone ?? "").valid) nextValidIds.add(s.id);
    }
    setSelectedIds(nextValidIds);
    setBulkMessageMode("personalized");
    setBulkCustomMessage("");
  }, [isOpen]);

  const gatewayReady = isSmsGatewayReady(config);
  const singlePhoneVal = validateBdPhone(singlePhone);
  const singleSegments = countSmsSegments(singleMessage);

  const selectedBulkStudents = sortedStudents.filter(
    (s) => selectedIds.has(s.id) && validatedMap.get(s.id)?.valid,
  );
  const formatStudentMessage = (
    student: Student,
    fmt: SmsMessageFormat = smsFormat,
  ): string => {
    const raw = buildMessageForStudent(student);
    return fmt === "compact" ? compactSmsMessage(raw) : raw;
  };

  const bulkPreviewText =
    bulkMessageMode === "custom"
      ? bulkCustomMessage
      : selectedBulkStudents[0]
        ? formatStudentMessage(selectedBulkStudents[0])
        : "";
  const bulkSegments = countSmsSegments(bulkPreviewText);
  const bulkTotalSegments = selectedBulkStudents.length * bulkSegments.segments;

  const handleSmsFormatChange = (nextFormat: SmsMessageFormat) => {
    setSmsFormat(nextFormat);
    const found = sortedStudents.find((s) => s.id === singleStudentId);
    if (found) {
      setSingleMessage(formatStudentMessage(found, nextFormat));
    }
  };

  const handleSingleStudentChange = (nextId: string) => {
    setSingleStudentId(nextId);
    setSingleResult(null);
    const found = sortedStudents.find((s) => s.id === nextId);
    if (found) {
      setSinglePhone(found.phone ?? "");
      setSingleMessage(formatStudentMessage(found));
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
          : formatStudentMessage(s),
    }));

    await sendBulkSms(config, recipients, (status) => {
      setBulkResults((prev) => ({ ...prev, [status.studentId]: status }));
    });
    setBulkSending(false);
  };

  return {
    mode,
    setMode,
    smsFormat,
    handleSmsFormatChange,
    config,
    setConfig,
    showApiSettings,
    setShowApiSettings,
    configSavedNotice,
    gatewayReady,
    validatedMap,
    validStudents,
    singleStudentId,
    singlePhone,
    setSinglePhone: (value: string) => {
      setSinglePhone(value);
      setSingleResult(null);
    },
    singlePhoneVal,
    singleMessage,
    setSingleMessage,
    singleSegments,
    singleSending,
    singleResult,
    handleSingleStudentChange,
    handleSaveConfig,
    handleClearConfig,
    handleSendSingle,
    selectedIds,
    selectedBulkStudents,
    bulkMessageMode,
    setBulkMessageMode,
    bulkCustomMessage,
    setBulkCustomMessage,
    bulkPreviewText,
    bulkSegments,
    bulkTotalSegments,
    bulkSending,
    bulkResults,
    toggleStudentSelection,
    handleSelectAllValid,
    handleClearSelection,
    handleSendBulk,
  };
}

import { validateBdPhone } from "./phone";

export type SmsProviderId = "bulksmsbd" | "sslwireless" | "alphasms" | "custom";
export type SmsMessageFormat = "compact" | "full";

export interface SmsGatewayConfig {
  readonly provider: SmsProviderId;
  readonly apiKey: string;
  readonly senderId: string;
  readonly customEndpoint: string;
}

export interface SmsProviderMeta {
  readonly id: SmsProviderId;
  readonly label: string;
  readonly senderIdPlaceholder: string;
  readonly helperText: string;
}

export const SMS_PROVIDERS: readonly SmsProviderMeta[] = [
  {
    id: "bulksmsbd",
    label: "BulkSMSBD (bulksmsbd.net)",
    senderIdPlaceholder: "8809617612345 বা ব্র্যান্ড নাম",
    helperText: "BulkSMSBD ড্যাশবোর্ড থেকে API Key ও Sender ID দিন",
  },
  {
    id: "sslwireless",
    label: "SSL Wireless (smsplus.sslwireless.com)",
    senderIdPlaceholder: "SID (যেমন: SCHOOLSMS)",
    helperText: "SSL Wireless API Token এবং অনুমোদিত SID দিন",
  },
  {
    id: "alphasms",
    label: "Alpha SMS (sms.net.bd)",
    senderIdPlaceholder: "ঐচ্ছিক Sender ID",
    helperText: "sms.net.bd থেকে প্রাপ্ত API Key পেস্ট করুন",
  },
  {
    id: "custom",
    label: "কাস্টম SMS গেটওয়ে (REST API)",
    senderIdPlaceholder: "ঐচ্ছিক Sender ID",
    helperText:
      "POST JSON { api_key, sender_id, to, message } সমর্থনকারী আপনার API URL দিন",
  },
];

const STORAGE_KEY = "bdgps_sms_gateway_v1";

export const DEFAULT_SMS_CONFIG: SmsGatewayConfig = {
  provider: "bulksmsbd",
  apiKey: "",
  senderId: "",
  customEndpoint: "",
};

/**
 * Loads saved SMS gateway settings from localStorage safely.
 */
export function loadSmsConfig(): SmsGatewayConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SMS_CONFIG;
    const parsed = JSON.parse(raw) as Partial<SmsGatewayConfig>;
    const provider: SmsProviderId =
      parsed.provider === "bulksmsbd" ||
      parsed.provider === "sslwireless" ||
      parsed.provider === "alphasms" ||
      parsed.provider === "custom"
        ? parsed.provider
        : "bulksmsbd";
    return {
      provider,
      apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey : "",
      senderId: typeof parsed.senderId === "string" ? parsed.senderId : "",
      customEndpoint:
        typeof parsed.customEndpoint === "string" ? parsed.customEndpoint : "",
    };
  } catch {
    return DEFAULT_SMS_CONFIG;
  }
}

/**
 * Persists SMS gateway settings in localStorage for one-click single & bulk SMS.
 */
export function saveSmsConfig(config: SmsGatewayConfig): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        provider: config.provider,
        apiKey: config.apiKey.trim(),
        senderId: config.senderId.trim(),
        customEndpoint: config.customEndpoint.trim(),
      }),
    );
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

/**
 * Clears saved SMS gateway credentials from localStorage.
 */
export function clearSmsConfig(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Checks whether the current config has enough credentials to dispatch via API.
 */
export function isSmsGatewayReady(config: SmsGatewayConfig): boolean {
  if (!config.apiKey.trim()) return false;
  if (config.provider === "custom" && !config.customEndpoint.trim()) {
    return false;
  }
  return true;
}

export interface SmsSegmentStats {
  readonly length: number;
  readonly segments: number;
  readonly isUnicode: boolean;
  readonly limitPerSegment: number;
}

/**
 * Computes SMS length and billing segment count (Unicode/Bengali: 70/67, GSM-7: 160/153).
 */
export function countSmsSegments(text: string): SmsSegmentStats {
  const length = text.length;
  const isUnicode = /[^\x20-\x7E\r\n]/.test(text);
  if (length === 0) {
    return {
      length: 0,
      segments: 0,
      isUnicode,
      limitPerSegment: isUnicode ? 70 : 160,
    };
  }
  const singleLimit = isUnicode ? 70 : 160;
  const multiLimit = isUnicode ? 67 : 153;
  const segments = length <= singleLimit ? 1 : Math.ceil(length / multiLimit);
  return {
    length,
    segments,
    isUnicode,
    limitPerSegment: length <= singleLimit ? singleLimit : multiLimit,
  };
}

/**
 * Builds a device-native `sms:` URI for instant single-student fallback without an API key.
 */
export function buildDeviceSmsLink(
  normalizedLocal: string,
  message: string,
): string {
  return `sms:${normalizedLocal}?body=${encodeURIComponent(message)}`;
}

/**
 * Builds a free WhatsApp click-to-chat URL (`https://wa.me/8801...`) for instant guardian sharing.
 */
export function buildWhatsAppLink(
  whatsappNumber: string,
  message: string,
): string {
  return `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
}

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]|\uFE0F/gu;

/**
 * Compacts a long WhatsApp-style guardian report into a cost-saving SMS draft
 * by stripping emojis, dashed dividers, and verbose boilerplate while preserving
 * school, student, term, marks, GPA, grade, rank, and attendance.
 */
export function compactSmsMessage(message: string): string {
  const rawLines = message
    .replace(EMOJI_RE, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const headerLines: string[] = [];
  const metricParts: string[] = [];

  for (const line of rawLines) {
    if (/^-{3,}$/.test(line)) continue;
    if (line.startsWith("সম্মানিত অভিভাবক")) continue;
    if (line.startsWith("আপনার সন্তানের সার্বিক অগ্রগতিতে")) continue;

    if (line.includes("-এর পক্ষ থেকে শুভেচ্ছা")) {
      const school = line.replace(/-এর পক্ষ থেকে শুভেচ্ছা।?$/, "").trim();
      if (school) headerLines.push(school);
      continue;
    }

    if (
      line.startsWith("মোট নম্বর:") ||
      line.startsWith("প্রাপ্ত গড়:") ||
      line.startsWith("জিপিএ (GPA):") ||
      line.startsWith("গ্রেড:") ||
      line.startsWith("মেধা স্থান:") ||
      line.startsWith("উপস্থিতি:")
    ) {
      const shortMetric = line
        .replace(/^মোট নম্বর:/, "মোট:")
        .replace(/^প্রাপ্ত গড়:/, "গড়:")
        .replace(/^জিপিএ \(GPA\):/, "জিপিএ:")
        .replace(/^মেধা স্থান:/, "মেধা:")
        .trim();
      metricParts.push(shortMetric);
      continue;
    }

    headerLines.push(line);
  }

  const lines = [...headerLines];
  if (metricParts.length > 0) {
    lines.push(metricParts.join(" | "));
  }
  return lines.join("\n").trim();
}

export interface SmsDispatchResult {
  readonly ok: boolean;
  readonly error?: string;
  readonly providerResponse?: string;
}

export interface SmsSendPayload {
  readonly phone: string;
  readonly message: string;
}

/**
 * Sends a single SMS through the configured Bangladesh SMS Gateway API.
 */
export async function sendSmsViaGateway(
  config: SmsGatewayConfig,
  payload: SmsSendPayload,
  fetchImpl: typeof fetch = fetch,
): Promise<SmsDispatchResult> {
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    return { ok: false, error: "SMS API কী সেট করা হয়নি।" };
  }

  const phoneVal = validateBdPhone(payload.phone);
  if (!phoneVal.valid || !phoneVal.whatsappNumber) {
    return {
      ok: false,
      error: phoneVal.error ?? "অবৈধ ১১ ডিজিট বাংলাদেশি মোবাইল নম্বর।",
    };
  }

  const message = payload.message.trim();
  if (!message) {
    return { ok: false, error: "SMS বার্তা খালি রাখা যাবে না।" };
  }

  const senderId = config.senderId.trim();
  const recipient880 = phoneVal.whatsappNumber;

  try {
    let response: Response;

    if (config.provider === "bulksmsbd") {
      const form = new URLSearchParams({
        api_key: apiKey,
        type: "text",
        number: recipient880,
        message,
      });
      if (senderId) form.set("senderid", senderId);
      response = await fetchImpl("https://bulksmsbd.net/api/smsapi", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      });
    } else if (config.provider === "sslwireless") {
      response = await fetchImpl(
        "https://smsplus.sslwireless.com/api/v3/send-sms",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            api_token: apiKey,
            sid: senderId || "SCHOOLSMS",
            msisdn: recipient880,
            sms: message,
            csms_id: `bdgps_${Date.now()}`,
          }),
        },
      );
    } else if (config.provider === "alphasms") {
      const form = new URLSearchParams({
        api_key: apiKey,
        msg: message,
        to: recipient880,
      });
      if (senderId) form.set("sender_id", senderId);
      response = await fetchImpl("https://api.sms.net.bd/sendsms", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      });
    } else {
      const endpoint = config.customEndpoint.trim();
      if (!endpoint) {
        return { ok: false, error: "কাস্টম গেটওয়ে URL দিন।" };
      }
      response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          api_key: apiKey,
          sender_id: senderId || undefined,
          to: recipient880,
          message,
        }),
      });
    }

    const rawText = await response.text();
    if (!response.ok) {
      return {
        ok: false,
        error: `গেটওয়ে ত্রুটি (HTTP ${response.status})`,
        providerResponse: rawText.slice(0, 200),
      };
    }

    // Parse common BD gateway error payloads even when HTTP 200 is returned
    try {
      const json = JSON.parse(rawText) as Record<string, unknown>;
      if (
        config.provider === "bulksmsbd" &&
        typeof json.response_code === "number" &&
        json.response_code !== 202
      ) {
        return {
          ok: false,
          error:
            typeof json.error_message === "string" && json.error_message
              ? json.error_message
              : `BulkSMSBD কোড ${json.response_code}`,
          providerResponse: rawText.slice(0, 200),
        };
      }
      if (
        config.provider === "sslwireless" &&
        typeof json.status === "string" &&
        json.status.toUpperCase() === "FAILED"
      ) {
        return {
          ok: false,
          error:
            typeof json.error_message === "string"
              ? json.error_message
              : "SSL Wireless SMS ব্যর্থ হয়েছে।",
          providerResponse: rawText.slice(0, 200),
        };
      }
      if (
        config.provider === "alphasms" &&
        typeof json.error === "number" &&
        json.error !== 0
      ) {
        return {
          ok: false,
          error:
            typeof json.msg === "string"
              ? json.msg
              : `Alpha SMS ত্রুটি (${json.error})`,
          providerResponse: rawText.slice(0, 200),
        };
      }
    } catch {
      // Non-JSON 2xx response is treated as accepted
    }

    return { ok: true, providerResponse: rawText.slice(0, 200) };
  } catch (err) {
    const detail = err instanceof Error ? err.message : "নেটওয়ার্ক ত্রুটি";
    return {
      ok: false,
      error: `SMS গেটওয়েতে সংযোগ ব্যর্থ (${detail})। ব্রাউজার CORS সীমাবদ্ধতা থাকলে সার্ভার প্রক্সি বা কাস্টম URL ব্যবহার করুন।`,
    };
  }
}

export interface BulkSmsRecipient {
  readonly studentId: string;
  readonly studentName: string;
  readonly phone: string;
  readonly message: string;
}

export interface BulkSmsItemStatus {
  readonly studentId: string;
  readonly ok: boolean;
  readonly error?: string | undefined;
}

/**
 * Dispatches SMS sequentially to a list of selected students, reporting per-item progress.
 */
export async function sendBulkSms(
  config: SmsGatewayConfig,
  recipients: readonly BulkSmsRecipient[],
  onProgress?: (status: BulkSmsItemStatus) => void,
  fetchImpl: typeof fetch = fetch,
): Promise<BulkSmsItemStatus[]> {
  const results: BulkSmsItemStatus[] = [];
  for (const item of recipients) {
    const res = await sendSmsViaGateway(
      config,
      { phone: item.phone, message: item.message },
      fetchImpl,
    );
    const status: BulkSmsItemStatus = {
      studentId: item.studentId,
      ok: res.ok,
      error: res.error,
    };
    results.push(status);
    onProgress?.(status);
  }
  return results;
}

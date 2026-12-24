import { beforeEach, describe, expect, it, vi } from "vitest";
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
} from "./smsGateway";

describe("smsGateway", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("persists and clears SMS gateway config in localStorage", () => {
    expect(loadSmsConfig()).toEqual(DEFAULT_SMS_CONFIG);
    saveSmsConfig({
      provider: "bulksmsbd",
      apiKey: "  test-key-123  ",
      senderId: "  BDGPS  ",
      customEndpoint: "",
    });
    const loaded = loadSmsConfig();
    expect(loaded).toEqual({
      provider: "bulksmsbd",
      apiKey: "test-key-123",
      senderId: "BDGPS",
      customEndpoint: "",
    });
    expect(isSmsGatewayReady(loaded)).toBe(true);

    clearSmsConfig();
    expect(loadSmsConfig()).toEqual(DEFAULT_SMS_CONFIG);
    expect(isSmsGatewayReady(loadSmsConfig())).toBe(false);
  });

  it("counts Bengali Unicode and GSM-7 SMS segments accurately", () => {
    const bnShort = countSmsSegments("ফলাফল: মেঘনা রোল ১ পাস করেছে।");
    expect(bnShort.isUnicode).toBe(true);
    expect(bnShort.segments).toBe(1);
    expect(bnShort.limitPerSegment).toBe(70);

    const bnLong = countSmsSegments("অ".repeat(135));
    expect(bnLong.isUnicode).toBe(true);
    expect(bnLong.segments).toBe(3);

    const enShort = countSmsSegments("Hello guardian, result published.");
    expect(enShort.isUnicode).toBe(false);
    expect(enShort.segments).toBe(1);
    expect(enShort.limitPerSegment).toBe(160);
  });

  it("builds a device-native sms: URI", () => {
    const link = buildDeviceSmsLink("01712345678", "হ্যালো");
    expect(link).toBe(
      "sms:01712345678?body=%E0%A6%B9%E0%A7%8D%E0%A6%AF%E0%A6%BE%E0%A6%B2%E0%A7%8B",
    );
  });

  it("dispatches BulkSMSBD single & bulk messages when API key is configured", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          response_code: 202,
          success_message: "SMS Submitted",
        }),
    }) as unknown as typeof fetch;

    const config = {
      provider: "bulksmsbd" as const,
      apiKey: "my-secret-key",
      senderId: "8809617612345",
      customEndpoint: "",
    };

    const single = await sendSmsViaGateway(
      config,
      { phone: "01712345678", message: "রোল ১ মেঘনা ফলাফল: পাস" },
      mockFetch,
    );
    expect(single.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const progress: string[] = [];
    const bulk = await sendBulkSms(
      config,
      [
        {
          studentId: "s1",
          studentName: "মেঘনা",
          phone: "01712345678",
          message: "বার্তা ১",
        },
        {
          studentId: "s2",
          studentName: "রওজা",
          phone: "01812345678",
          message: "বার্তা ২",
        },
      ],
      (status) => progress.push(`${status.studentId}:${status.ok}`),
      mockFetch,
    );
    expect(bulk).toHaveLength(2);
    expect(bulk.every((b) => b.ok)).toBe(true);
    expect(progress).toEqual(["s1:true", "s2:true"]);
  });

  it("returns Bengali error when API key is missing", async () => {
    const res = await sendSmsViaGateway(DEFAULT_SMS_CONFIG, {
      phone: "01712345678",
      message: "টেস্ট",
    });
    expect(res.ok).toBe(false);
    expect(res.error).toContain("API কী");
  });
});

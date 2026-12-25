import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildDeviceSmsLink,
  buildWhatsAppLink,
  clearSmsConfig,
  compactSmsMessage,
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

  it("persists, validates, and clears SMS gateway config in localStorage", () => {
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
    expect(
      isSmsGatewayReady({
        provider: "custom",
        apiKey: "k",
        senderId: "",
        customEndpoint: "",
      }),
    ).toBe(false);

    // Handles corrupted JSON and unknown provider gracefully
    window.localStorage.setItem("bdgps_sms_gateway_v1", "{bad");
    expect(loadSmsConfig()).toEqual(DEFAULT_SMS_CONFIG);
    window.localStorage.setItem(
      "bdgps_sms_gateway_v1",
      JSON.stringify({ provider: "unknown", apiKey: 123 }),
    );
    expect(loadSmsConfig().provider).toBe("bulksmsbd");

    clearSmsConfig();
    expect(loadSmsConfig()).toEqual(DEFAULT_SMS_CONFIG);
    expect(isSmsGatewayReady(loadSmsConfig())).toBe(false);
  });

  it("counts empty, Bengali Unicode, and GSM-7 SMS segments accurately", () => {
    expect(countSmsSegments("")).toEqual({
      length: 0,
      segments: 0,
      isUnicode: false,
      limitPerSegment: 160,
    });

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

    const enLong = countSmsSegments("A".repeat(165));
    expect(enLong.isUnicode).toBe(false);
    expect(enLong.segments).toBe(2);
    expect(enLong.limitPerSegment).toBe(153);
  });

  it("builds a device-native sms: URI", () => {
    const link = buildDeviceSmsLink("01712345678", "হ্যালো");
    expect(link).toBe(
      "sms:01712345678?body=%E0%A6%B9%E0%A7%8D%E0%A6%AF%E0%A6%BE%E0%A6%B2%E0%A7%8B",
    );
  });

  it("builds a free WhatsApp wa.me link", () => {
    const link = buildWhatsAppLink("8801712345678", "ফলাফল: পাস");
    expect(link).toBe(
      `https://wa.me/8801712345678?text=${encodeURIComponent("ফলাফল: পাস")}`,
    );
  });

  it("compacts verbose WhatsApp guardian reports to cut SMS segment costs", () => {
    const verbose = [
      "সম্মানিত অভিভাবক,",
      "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়-এর পক্ষ থেকে শুভেচ্ছা।",
      "",
      "শিক্ষার্থী: মেঘনা (শ্রেণি: ১, রোল: ১)",
      "পরীক্ষা: ১ম প্রান্তিক",
      "--------------------------",
      "📊 মোট নম্বর: ৩৫০",
      "📈 প্রাপ্ত গড়: ৫৮.৩%",
      "🎯 জিপিএ (GPA): ৩.০০",
      "🏆 গ্রেড: B",
      "🏅 মেধা স্থান: ৩৩তম",
      "📅 উপস্থিতি: ১০০%",
      "--------------------------",
      "আপনার সন্তানের সার্বিক অগ্রগতিতে আমাদের সাথে যোগাযোগ রাখুন। ধন্যবাদ।",
    ].join("\n");

    const fullStats = countSmsSegments(verbose);
    const compact = compactSmsMessage(verbose);
    const compactStats = countSmsSegments(compact);

    expect(compactStats.segments).toBeLessThan(fullStats.segments);
    expect(compactStats.segments).toBeLessThanOrEqual(3);
    expect(compact).toContain("বেজখণ্ড সঃ প্রাঃ বিদ্যালয়");
    expect(compact).toContain("মেঘনা");
    expect(compact).toContain("মোট: ৩৫০");
    expect(compact).toContain("জিপিএ: ৩.০০");
    expect(compact).toContain("গ্রেড: B");
    expect(compact).toContain("উপস্থিতি: ১০০%");
    expect(compact).not.toContain("--------------------------");
    expect(compact).not.toContain("📊");
  });

  it("dispatches BulkSMSBD, SSL Wireless, Alpha SMS, and Custom REST payloads", async () => {
    const okFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          response_code: 202,
          status: "SUCCESS",
          error: 0,
        }),
    }) as unknown as typeof fetch;

    const bulkProvider = {
      provider: "bulksmsbd" as const,
      apiKey: "k1",
      senderId: "SID1",
      customEndpoint: "",
    };
    const providers = [
      bulkProvider,
      {
        provider: "sslwireless" as const,
        apiKey: "k2",
        senderId: "",
        customEndpoint: "",
      },
      {
        provider: "alphasms" as const,
        apiKey: "k3",
        senderId: "SID3",
        customEndpoint: "",
      },
      {
        provider: "custom" as const,
        apiKey: "k4",
        senderId: "",
        customEndpoint: "https://example.test/sms",
      },
    ];

    for (const cfg of providers) {
      const res = await sendSmsViaGateway(
        cfg,
        { phone: "01712345678", message: "রোল ১ মেঘনা ফলাফল: পাস" },
        okFetch,
      );
      expect(res.ok).toBe(true);
    }
    expect(okFetch).toHaveBeenCalledTimes(4);

    const progress: string[] = [];
    const bulk = await sendBulkSms(
      bulkProvider,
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
      okFetch,
    );
    expect(bulk).toHaveLength(2);
    expect(bulk.every((b) => b.ok)).toBe(true);
    expect(progress).toEqual(["s1:true", "s2:true"]);
  });

  it("handles validation errors, HTTP errors, gateway JSON errors, and network failures", async () => {
    // Missing API key
    expect(
      (
        await sendSmsViaGateway(DEFAULT_SMS_CONFIG, {
          phone: "01712345678",
          message: "টেস্ট",
        })
      ).error,
    ).toContain("API কী");

    // Invalid phone & empty message
    const baseCfg = {
      provider: "bulksmsbd" as const,
      apiKey: "k",
      senderId: "",
      customEndpoint: "",
    };
    expect(
      (
        await sendSmsViaGateway(baseCfg, {
          phone: "1234",
          message: "টেস্ট",
        })
      ).ok,
    ).toBe(false);
    expect(
      (
        await sendSmsViaGateway(baseCfg, {
          phone: "01712345678",
          message: "   ",
        })
      ).error,
    ).toContain("খালি");

    // Custom provider without URL
    expect(
      (
        await sendSmsViaGateway(
          { provider: "custom", apiKey: "k", senderId: "", customEndpoint: "" },
          { phone: "01712345678", message: "hi" },
        )
      ).error,
    ).toContain("URL");

    // HTTP 500
    const httpErrFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => "Internal Error",
    }) as unknown as typeof fetch;
    expect(
      (
        await sendSmsViaGateway(
          baseCfg,
          { phone: "01712345678", message: "hi" },
          httpErrFetch,
        )
      ).error,
    ).toContain("500");

    // Provider-specific 200 error payloads
    const bulkErrFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({ response_code: 1005, error_message: "Invalid Key" }),
    }) as unknown as typeof fetch;
    expect(
      (
        await sendSmsViaGateway(
          baseCfg,
          { phone: "01712345678", message: "hi" },
          bulkErrFetch,
        )
      ).error,
    ).toBe("Invalid Key");

    const sslErrFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({ status: "FAILED", error_message: "Bad SID" }),
    }) as unknown as typeof fetch;
    expect(
      (
        await sendSmsViaGateway(
          { ...baseCfg, provider: "sslwireless" },
          { phone: "01712345678", message: "hi" },
          sslErrFetch,
        )
      ).error,
    ).toBe("Bad SID");

    const alphaErrFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ error: 405, msg: "No balance" }),
    }) as unknown as typeof fetch;
    expect(
      (
        await sendSmsViaGateway(
          { ...baseCfg, provider: "alphasms" },
          { phone: "01712345678", message: "hi" },
          alphaErrFetch,
        )
      ).error,
    ).toBe("No balance");

    // Plain-text 200 accepted & network throw handled
    const plainOkFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => "OK",
    }) as unknown as typeof fetch;
    expect(
      (
        await sendSmsViaGateway(
          baseCfg,
          { phone: "01712345678", message: "hi" },
          plainOkFetch,
        )
      ).ok,
    ).toBe(true);

    const netErrFetch = vi
      .fn()
      .mockRejectedValue(new Error("CORS blocked")) as unknown as typeof fetch;
    expect(
      (
        await sendSmsViaGateway(
          baseCfg,
          { phone: "01712345678", message: "hi" },
          netErrFetch,
        )
      ).error,
    ).toContain("CORS blocked");
  });
});

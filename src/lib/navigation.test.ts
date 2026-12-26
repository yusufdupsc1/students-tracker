import { describe, it, expect } from "vitest";
import { sanitizeReturnUrl, getAppRouteTitle } from "./navigation";

describe("sanitizeReturnUrl", () => {
  it("allows valid internal paths with query parameters and hashes", () => {
    expect(sanitizeReturnUrl("/app")).toBe("/app");
    expect(sanitizeReturnUrl("/app/roster?classId=2")).toBe(
      "/app/roster?classId=2",
    );
    expect(
      sanitizeReturnUrl("/app/report-card?class=3&roll=5&term=term2"),
    ).toBe("/app/report-card?class=3&roll=5&term=term2");
    expect(sanitizeReturnUrl("/app/settings#danger-zone")).toBe(
      "/app/settings#danger-zone",
    );
    expect(sanitizeReturnUrl("/")).toBe("/");
  });

  it("rejects external URLs with absolute schemes", () => {
    expect(sanitizeReturnUrl("https://evil.com")).toBe("/app");
    expect(sanitizeReturnUrl("http://evil.com/app")).toBe("/app");
    expect(sanitizeReturnUrl("ftp://evil.com")).toBe("/app");
    expect(sanitizeReturnUrl("file:///etc/passwd")).toBe("/app");
  });

  it("rejects protocol-relative URLs (//) and encoded slash/authority tricks", () => {
    expect(sanitizeReturnUrl("//evil.com")).toBe("/app");
    expect(sanitizeReturnUrl("//evil.com/app/report-card")).toBe("/app");
    expect(sanitizeReturnUrl("///evil.com")).toBe("/app");
    expect(sanitizeReturnUrl("/%2f/evil.com")).toBe("/app");
    expect(sanitizeReturnUrl("/@evil.com")).toBe("/app");
    expect(sanitizeReturnUrl("https:evil.com")).toBe("/app");
  });

  it("rejects backslash and encoded-backslash obfuscation", () => {
    expect(sanitizeReturnUrl("/\\evil.com")).toBe("/app");
    expect(sanitizeReturnUrl("\\evil.com")).toBe("/app");
    expect(sanitizeReturnUrl("/app\\something")).toBe("/app");
    expect(sanitizeReturnUrl("/%5cevil.com")).toBe("/app");
    expect(sanitizeReturnUrl("/app/%5cevil")).toBe("/app");
  });

  it("rejects script execution schemes (javascript:, data:, vbscript:)", () => {
    expect(sanitizeReturnUrl("javascript:alert(1)")).toBe("/app");
    expect(sanitizeReturnUrl("javascript:void(0)")).toBe("/app");
    expect(
      sanitizeReturnUrl(
        "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
      ),
    ).toBe("/app");
  });

  it("enforces strict /app boundary and rejects non-app routes or prefix lookalikes", () => {
    expect(sanitizeReturnUrl("/admin")).toBe("/app");
    expect(sanitizeReturnUrl("/api/internal")).toBe("/app");
    expect(sanitizeReturnUrl("/apparatus")).toBe("/app");
    expect(sanitizeReturnUrl("/app-evil/phish")).toBe("/app");
    expect(sanitizeReturnUrl("/apple")).toBe("/app");
    expect(sanitizeReturnUrl("/login-evil")).toBe("/app");
    expect(sanitizeReturnUrl("/signup-evil")).toBe("/app");
  });

  it("falls back to custom fallback if provided", () => {
    expect(sanitizeReturnUrl("https://evil.com", "/app/roster")).toBe(
      "/app/roster",
    );
    expect(sanitizeReturnUrl(null, "/app/search")).toBe("/app/search");
    expect(sanitizeReturnUrl("", "/app/settings")).toBe("/app/settings");
  });

  it("handles null, undefined, empty, or whitespace-only targets safely", () => {
    expect(sanitizeReturnUrl(null)).toBe("/app");
    expect(sanitizeReturnUrl(undefined)).toBe("/app");
    expect(sanitizeReturnUrl("")).toBe("/app");
    expect(sanitizeReturnUrl("   ")).toBe("/app");
    expect(sanitizeReturnUrl("/app\n/evil")).toBe("/app");
    expect(sanitizeReturnUrl("/app\r\nevil")).toBe("/app");
    expect(sanitizeReturnUrl("/login")).toBe("/login");
    expect(sanitizeReturnUrl("/signup")).toBe("/signup");
  });

  it("handles URL constructor failures or host mismatch gracefully", () => {
    // Test catch block by passing target that causes URL constructor to throw
    const originalURL = globalThis.URL;
    // @ts-expect-error test mock
    globalThis.URL = class MockURL {
      constructor() {
        throw new Error("Invalid URL");
      }
    };
    expect(sanitizeReturnUrl("/app/test")).toBe("/app");
    globalThis.URL = originalURL;
  });
});

describe("getAppRouteTitle", () => {
  it("returns appropriate Bengali labels for routes", () => {
    expect(getAppRouteTitle("/app")).toBe("ড্যাশবোর্ড");
    expect(getAppRouteTitle("/app/fln")).toBe("FLN ককপিট");
    expect(getAppRouteTitle("/app/dashboard")).toBe("ড্যাশবোর্ড");
    expect(getAppRouteTitle("/app/report-card")).toBe("ফলাফল কার্ড");
    expect(getAppRouteTitle("/app/roster")).toBe("শ্রেণি তালিকা");
    expect(getAppRouteTitle("/app/attendance")).toBe("দৈনিক উপস্থিতি");
    expect(getAppRouteTitle("/app/mtr")).toBe("FLN ও MTR ট্র্যাকিং");
    expect(getAppRouteTitle("/app/data-entry")).toBe("ডেটা এন্ট্রি ককপিট");
    expect(getAppRouteTitle("/app/fln-entry")).toBe("FLN রুব্রিক এন্ট্রি");
    expect(getAppRouteTitle("/app/skill-gap")).toBe("স্কিল-গ্যাপ হিটম্যাপ");
    expect(getAppRouteTitle("/app/search")).toBe("শিক্ষার্থী অনুসন্ধান");
    expect(getAppRouteTitle("/app/import")).toBe("ইমপোর্ট ও ব্যাকআপ");
    expect(getAppRouteTitle("/app/settings")).toBe("সিস্টেম সেটিংস");
    expect(getAppRouteTitle("/app/qr-ids")).toBe("আইডি কার্ড ও সনদপত্র");
    expect(getAppRouteTitle("/app/admin")).toBe("অ্যাডমিন ড্যাশবোর্ড");
    expect(getAppRouteTitle("/login")).toBe("লগইন");
    expect(getAppRouteTitle("/signup")).toBe("সাইন আপ");
    expect(getAppRouteTitle("/")).toBe("হোম");
    expect(getAppRouteTitle("/app/unknown-subroute")).toBe("স্কুল ম্যানেজমেন্ট");
  });
});

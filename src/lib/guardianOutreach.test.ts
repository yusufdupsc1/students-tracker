import { describe, expect, it } from "vitest";
import {
  buildAchievedGuardianMessage,
  buildAtRiskGuardianMessage,
  buildBulkAbsenteeSmsBody,
  buildBulkDeviceSmsLink,
  buildGuardianFollowupDigest,
  resolveStudentPhone,
} from "./guardianOutreach";

describe("guardianOutreach", () => {
  it("prefers guardianPhone over phone when both exist and falls back cleanly", () => {
    const both = resolveStudentPhone({
      guardianPhone: "01711223344",
      phone: "01811223344",
    });
    expect(both.valid).toBe(true);
    expect(both.normalizedLocal).toBe("01711223344");

    const fallback = resolveStudentPhone({
      guardianPhone: "",
      phone: "০১৮১১-২২৩৩৪৪",
    });
    expect(fallback.valid).toBe(true);
    expect(fallback.normalizedLocal).toBe("01811223344");

    const invalidPrimaryFallsBack = resolveStudentPhone({
      guardianPhone: "123",
      phone: "01911223344",
    });
    expect(invalidPrimaryFallsBack.valid).toBe(true);
    expect(invalidPrimaryFallsBack.normalizedLocal).toBe("01911223344");
  });

  it("builds a deduplicated bulk device sms: URI and returns null when no valid phones exist", () => {
    expect(buildBulkDeviceSmsLink([], "হ্যালো")).toBeNull();
    expect(buildBulkDeviceSmsLink(["invalid", "12345"], "হ্যালো")).toBeNull();

    const uri = buildBulkDeviceSmsLink(
      ["01711223344", "01811223344", "01711223344", "bad"],
      "অনুপস্থিতি বার্তা",
    );
    expect(uri).toBe(
      `sms:01711223344,01811223344?body=${encodeURIComponent("অনুপস্থিতি বার্তা")}`,
    );
  });

  it("builds Bengali at-risk, achieved, and absentee messages with Bengali numerals", () => {
    const atRisk = buildAtRiskGuardianMessage({
      student: { name: "তানভীর", roll: 4 },
      className: "পঞ্চম",
      term: "term2",
      avgPct: 42.5,
      weakestSubject: { subjectName: "গণিত", pct: 34 },
      schoolName: "বেজখন্ড সঃ প্রাঃ বিদ্যালয়",
    });
    expect(atRisk).toContain("তানভীর");
    expect(atRisk).toContain("রোল ৪");
    expect(atRisk).toContain("৪২.৫%");
    expect(atRisk).toContain("গণিত বিষয়ে (৩৪%)");

    const achieved = buildAchievedGuardianMessage({
      student: { name: "সাদিয়া", roll: 1 },
      className: "চতুর্থ",
      term: "term1",
      avgPct: 91.2,
      grade: "A+",
    });
    expect(achieved).toContain("অভিনন্দন");
    expect(achieved).toContain("৯১.২%");
    expect(achieved).toContain("গ্রেড A+");

    const absentee = buildBulkAbsenteeSmsBody(
      "2026-12-27",
      "বেজখন্ড সঃ প্রাঃ বিদ্যালয়",
    );
    expect(absentee).toContain("২০২৬-১২-২৭");
  });

  it("formats a numbered Bengali follow-up digest for clipboard sharing", () => {
    const digest = buildGuardianFollowupDigest("ঝুঁকিপূর্ণ শিক্ষার্থী", [
      {
        name: "রাফি",
        className: "তৃতীয়",
        roll: 7,
        phone: "01711223344",
        detail: "গড় ৪৫.০%",
      },
    ]);
    expect(digest).toContain("ঝুঁকিপূর্ণ শিক্ষার্থী (মোট ১ জন)");
    expect(digest).toContain(
      "১. রাফি (তৃতীয়, রোল ৭) — গড় ৪৫.০% | ফোন: 01711223344",
    );
  });
});

import { describe, expect, it } from "vitest";
import { parseBulkStudentLines } from "./bulkStudentParser";

describe("parseBulkStudentLines", () => {
  it("parses name-only and comma/tab-delimited rows with sequential rolls", () => {
    const input = [
      "আরাফাত হোসেন",
      "সুমাইয়া আক্তার, কামাল হোসেন, ০১৭১১-২২৩৩৪৪, মেয়ে",
      "তানভীর ইসলাম\tরফিকুল ইসলাম\t01812345678\tmale",
      "",
      "   ",
      "নুসরাত জাহান | সেলিম মিয়া | 01900001111 | girl",
    ].join("\n");

    const rows = parseBulkStudentLines(input, 1);
    expect(rows).toEqual([
      { roll: 1, name: "আরাফাত হোসেন" },
      {
        roll: 2,
        name: "সুমাইয়া আক্তার",
        guardian: "কামাল হোসেন",
        phone: "01711223344",
        gender: "female",
      },
      {
        roll: 3,
        name: "তানভীর ইসলাম",
        guardian: "রফিকুল ইসলাম",
        phone: "01812345678",
        gender: "male",
      },
      {
        roll: 4,
        name: "নুসরাত জাহান",
        guardian: "সেলিম মিয়া",
        phone: "01900001111",
        gender: "female",
      },
    ]);
  });

  it("handles invalid startRoll and short invalid phones gracefully", () => {
    const rows = parseBulkStudentLines("রহিম, করিম, 123, অজানা", 0);
    expect(rows).toEqual([{ roll: 1, name: "রহিম", guardian: "করিম" }]);
  });
});

import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Landing from "./Landing";

describe("Landing page", () => {
  afterEach(() => {
    cleanup();
    document.documentElement.classList.remove("dark");
  });

  it("uses valid dark mode surfaces for all feature cards instead of falling back to bg-white", () => {
    document.documentElement.classList.add("dark");
    const { container } = render(
      <MemoryRouter>
        <Landing />
      </MemoryRouter>,
    );

    const featureHeadings = [
      "ড্যাশবোর্ড ও ক্লাস্টার অ্যানালিটিক্স",
      "স্কিল-গ্যাপ হিটম্যাপ ও ইন্টারভেনশন",
      "ডেটা এন্ট্রি কনসোল ও ককপিট",
      "বার্ষিক সমন্বিত ফলাফল কার্ড",
      "FLN ও MTR ট্র্যাকিং",
      "QR আইডি ও ডিজিটাল হাজিরা",
      "স্মার্ট মাল্টি-ফরম্যাট ইমপোর্ট",
      "১০০% অফলাইন PWA আর্কিটেকচার",
    ];

    for (const title of featureHeadings) {
      const card = screen.getByRole("heading", { name: title }).closest("div");
      expect(card).not.toBeNull();
      const cls = card?.className ?? "";
      expect(cls).not.toContain("dark:bg-slate-850");
      if (cls.includes("bg-white")) {
        expect(cls).toContain("dark:bg-slate-800/60");
      }
    }

    // White pill CTA buttons must keep dark text in dark mode so index.css
    // dark-surface text overrides don't turn them light emerald on white.
    const whiteButtons = container.querySelectorAll("a.bg-white");
    expect(whiteButtons.length).toBeGreaterThan(0);
    for (const btn of whiteButtons) {
      if (btn.className.includes("text-bd-green-900")) {
        expect(btn.className).toContain("dark:text-bd-green-900");
      }
    }
  });
});

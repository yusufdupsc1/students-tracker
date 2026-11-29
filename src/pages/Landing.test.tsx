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

  it("prevents small-device header and CTA overflow using responsive stacking and wrapping", () => {
    const { container } = render(
      <MemoryRouter>
        <Landing />
      </MemoryRouter>,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain("overflow-x-hidden");

    // Top nav stacks below md (768px) so AppLogo is never squeezed next to nav actions on 360px-600px devices
    const nav = container.querySelector("nav");
    expect(nav).not.toBeNull();
    expect(nav?.className).toContain("flex-col");
    expect(nav?.className).toContain("md:flex-row");

    // All three top nav actions remain accessible and wrap cleanly on small devices
    const loginLink = screen.getByRole("link", { name: "লগইন" });
    const adminLink = screen.getByRole("link", { name: "অ্যাডমিন লগইন" });
    const startLink = screen.getByRole("link", { name: "শুরু করুন" });
    expect(loginLink.closest("div")?.className).toContain("flex-wrap");
    expect(loginLink.closest("div")?.className).not.toContain("hidden");
    expect(adminLink.className).toContain("whitespace-nowrap");
    expect(startLink.className).toContain("whitespace-nowrap");

    // AppLogo stays bounded within its container
    const brandTitle = screen.getByText("Students Management System");
    const brandWrapper = brandTitle.closest("div.inline-flex");
    expect(brandWrapper?.className).toContain("max-w-full");
    expect(brandWrapper?.className).toContain("min-w-0");

    // Primary CTA buttons constrain width to avoid overflowing narrow mobile cards
    const signupCta = screen.getByRole("link", {
      name: /বিনামূল্যে অ্যাকাউন্ট তৈরি করুন/,
    });
    expect(signupCta.className).toContain("max-w-full");
  });

  it("omits admin credential hints and unprofessional marketing copy", () => {
    render(
      <MemoryRouter>
        <Landing />
      </MemoryRouter>,
    );

    expect(screen.queryByText(/অ্যাডমিন লগইন ও নিরাপত্তা/)).toBeNull();
    expect(screen.queryByText(/সিস্টিম মাস্টার কী/)).toBeNull();
    expect(screen.queryByText(/ক্রেডিট কার্ড/)).toBeNull();
    expect(screen.queryByText(/১০\+ স্কুল/)).toBeNull();
  });
});

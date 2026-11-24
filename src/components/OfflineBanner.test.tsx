import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { OfflineBanner } from "./OfflineBanner";

describe("OfflineBanner", () => {
  const originalOnLine = navigator.onLine;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    Object.defineProperty(navigator, "onLine", {
      value: originalOnLine,
      configurable: true,
    });
  });

  it("renders offline banner when navigator.onLine is false", () => {
    Object.defineProperty(navigator, "onLine", {
      value: false,
      configurable: true,
    });

    render(<OfflineBanner />);
    expect(
      screen.getByText(/ইন্টারনেট সংযোগ নেই — ডেটা লোকালি সংরক্ষিত হচ্ছে/)
    ).toBeInTheDocument();
  });

  it("renders pending sync changes when online with outbox count", () => {
    Object.defineProperty(navigator, "onLine", {
      value: true,
      configurable: true,
    });

    const handleRetry = vi.fn();
    render(<OfflineBanner pendingOutboxCount={3} onRetrySync={handleRetry} />);

    expect(screen.getByText(/৩টি পরিবর্তন সিঙ্ক অপেক্ষমাণ/)).toBeInTheDocument();
    const retryBtn = screen.getByRole("button", { name: /এখনই সিঙ্ক/ });
    fireEvent.click(retryBtn);
    expect(handleRetry).toHaveBeenCalledTimes(1);
  });

  it("allows dismiss button click to hide the banner", () => {
    Object.defineProperty(navigator, "onLine", {
      value: false,
      configurable: true,
    });

    render(<OfflineBanner />);
    const dismissBtn = screen.getByRole("button", { name: /বার্তা বন্ধ করুন/ });
    fireEvent.click(dismissBtn);

    expect(
      screen.queryByText(/ইন্টারনেট সংযোগ নেই — ডেটা লোকালি সংরক্ষিত হচ্ছে/)
    ).not.toBeInTheDocument();
  });
});

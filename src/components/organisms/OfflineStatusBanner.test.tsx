import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { OfflineStatusBanner } from "./OfflineStatusBanner";

describe("OfflineStatusBanner", () => {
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

    render(<OfflineStatusBanner />);
    expect(
      screen.getByText(/ইন্টারনেট সংযোগ নেই — ডেটা লোকালি সংরক্ষিত হচ্ছে/),
    ).toBeInTheDocument();
  });

  it("renders pending sync changes when online with outbox count", () => {
    Object.defineProperty(navigator, "onLine", {
      value: true,
      configurable: true,
    });

    const handleRetry = vi.fn();
    render(
      <OfflineStatusBanner pendingOutboxCount={3} onRetrySync={handleRetry} />,
    );

    expect(screen.getByText(/৩টি পরিবর্তন সিঙ্ক অপেক্ষমাণ/)).toBeInTheDocument();
    const retryBtn = screen.getByRole("button", { name: /এখনই সিঙ্ক/ });
    fireEvent.click(retryBtn);
    expect(handleRetry).toHaveBeenCalledTimes(1);
  });

  it("suppresses pending-sync banner in local-only mode when sync endpoint is not configured", () => {
    Object.defineProperty(navigator, "onLine", {
      value: true,
      configurable: true,
    });

    const { container } = render(
      <OfflineStatusBanner syncConfigured={false} pendingOutboxCount={2} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("allows dismiss button click to hide the banner", () => {
    Object.defineProperty(navigator, "onLine", {
      value: false,
      configurable: true,
    });

    render(<OfflineStatusBanner />);
    const dismissBtn = screen.getByRole("button", { name: /বার্তা বন্ধ করুন/ });
    fireEvent.click(dismissBtn);

    expect(
      screen.queryByText(/ইন্টারনেট সংযোগ নেই — ডেটা লোকালি সংরক্ষিত হচ্ছে/),
    ).not.toBeInTheDocument();
  });

  it("supports dismissing the pending sync telemetry toast", () => {
    Object.defineProperty(navigator, "onLine", {
      value: true,
      configurable: true,
    });

    const handleDismiss = vi.fn();
    const { rerender } = render(
      <OfflineStatusBanner
        pendingOutboxCount={1}
        telemetryDismissed={false}
        onDismissTelemetry={handleDismiss}
      />,
    );

    expect(screen.getByText(/১টি পরিবর্তন সিঙ্ক অপেক্ষমাণ/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /বার্তা বন্ধ করুন/ }));
    expect(handleDismiss).toHaveBeenCalledTimes(1);

    rerender(
      <OfflineStatusBanner
        pendingOutboxCount={1}
        telemetryDismissed={true}
        onDismissTelemetry={handleDismiss}
      />,
    );
    expect(
      screen.queryByText(/১টি পরিবর্তন সিঙ্ক অপেক্ষমাণ/),
    ).not.toBeInTheDocument();
  });
});

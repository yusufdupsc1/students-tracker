import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import ErrorBoundary from "./ErrorBoundary";

vi.mock("../lib/backup", () => ({
  downloadBackup: vi.fn().mockResolvedValue(""),
}));
import { downloadBackup } from "../lib/backup";

let crashOnRender = true;
const Boom = () => {
  if (crashOnRender) {
    throw new Error("টেস্ট ক্র্যাশ");
  }
  return <div data-testid="recovered">ফিরে এসেছে</div>;
};

describe("ErrorBoundary", () => {
  beforeEach(() => {
    crashOnRender = true;
    vi.mocked(downloadBackup).mockResolvedValue("");
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders Bengali fallback with retry, dashboard, and backup buttons", () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByText(/কিছু একটা ভুল হয়েছে/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /পুনরায় চেষ্টা করুন/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /ড্যাশবোর্ডে ফিরুন/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /ব্যাকআপ ডাউনলোড করুন/ }),
    ).toBeInTheDocument();
  });

  it("retry restores the children", () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.queryByText(/কিছু একটা ভুল হয়ে/)).toBeInTheDocument();
    crashOnRender = false;
    fireEvent.click(screen.getByRole("button", { name: /পুনরায় চেষ্টা করুন/ }));
    expect(screen.getByTestId("recovered")).toBeInTheDocument();
    expect(screen.queryByText(/কিছু একটা ভুল হয়ে/)).not.toBeInTheDocument();
  });

  it("backup download button triggers downloadBackup", async () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /ব্যাকআপ ডাউনলোড করুন/ }),
    );
    await waitFor(() => expect(downloadBackup).toHaveBeenCalled());
    expect(screen.getByText(/ব্যাকআপ ডাউনলোড করা হলো/)).toBeInTheDocument();
  });
});

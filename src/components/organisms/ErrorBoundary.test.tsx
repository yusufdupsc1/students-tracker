import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import ErrorBoundary, {
  RouteErrorBoundary,
  getErrorUiMeta,
} from "./ErrorBoundary";
import {
  AuthzError,
  ConflictError,
  FatalError,
  NotFoundError,
  TransientError,
  ValidationError,
  type AppError,
} from "../../lib/errors";
import { clearErrorEvents } from "../../lib/errorReporter";

vi.mock("../../lib/backup", () => ({
  downloadBackup: vi.fn().mockResolvedValue(""),
}));
import { downloadBackup } from "../../lib/backup";

let crashOnRender = true;
const Boom = () => {
  if (crashOnRender) {
    throw new Error("টেস্ট ক্র্যাশ");
  }
  return <div data-testid="recovered">ফিরে এসেছে</div>;
};

const ThrowAppError = ({ error }: { error: AppError }) => {
  throw error;
};

describe("ErrorBoundary & RouteErrorBoundary", () => {
  beforeEach(() => {
    crashOnRender = true;
    clearErrorEvents();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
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
    fireEvent.click(screen.getByRole("button", { name: /ব্যাকআপ ডাউনলোড করুন/ }));
    await waitFor(() => expect(downloadBackup).toHaveBeenCalled());
    expect(screen.getByText(/ব্যাকআপ ডাউনলোড করা হলো/)).toBeInTheDocument();
  });

  it("maps every AppError taxonomy class to distinct UI badge, hint, code, and reporting hook", () => {
    const cases: Array<{ err: AppError; expectedBadge: string }> = [
      {
        err: new ValidationError({
          code: "UI_VAL",
          userMessage: { bn: "ইনপুট ভুল", en: "Bad input" },
        }),
        expectedBadge: getErrorUiMeta("validation").badgeBn,
      },
      {
        err: new AuthzError({
          code: "UI_AUTHZ",
          userMessage: { bn: "অনুমতি নেই", en: "Forbidden" },
        }),
        expectedBadge: getErrorUiMeta("authz").badgeBn,
      },
      {
        err: new ConflictError({
          code: "UI_CONF",
          userMessage: { bn: "সংস্করণ দ্বন্দ্ব", en: "Conflict" },
        }),
        expectedBadge: getErrorUiMeta("conflict").badgeBn,
      },
      {
        err: new TransientError({
          code: "UI_TRAN",
          userMessage: { bn: "অস্থায়ী ব্যর্থতা", en: "Retry later" },
        }),
        expectedBadge: getErrorUiMeta("transient").badgeBn,
      },
      {
        err: new NotFoundError({
          code: "UI_NF",
          userMessage: { bn: "রেকর্ড পাওয়া যায়নি", en: "Missing record" },
        }),
        expectedBadge: getErrorUiMeta("not_found").badgeBn,
      },
      {
        err: new FatalError({
          code: "UI_FAT",
          userMessage: { bn: "গুরুতর ত্রুটি", en: "Fatal" },
        }),
        expectedBadge: getErrorUiMeta("fatal").badgeBn,
      },
    ];

    for (const { err, expectedBadge } of cases) {
      const onReportError = vi.fn();
      render(
        <RouteErrorBoundary
          routeName={`test-${err.kind}`}
          onReportError={onReportError}
        >
          <ThrowAppError error={err} />
        </RouteErrorBoundary>,
      );

      const alert = screen.getByRole("alert");
      expect(alert).toHaveTextContent(expectedBadge);
      expect(alert).toHaveTextContent(err.code);
      expect(alert).toHaveTextContent(err.userMessage.bn);
      expect(alert).toHaveTextContent(getErrorUiMeta(err.kind).hintBn);
      expect(alert).toHaveTextContent(`রুট: test-${err.kind}`);

      expect(onReportError).toHaveBeenCalledTimes(1);
      expect(onReportError.mock.calls[0]?.[0]).toMatchObject({
        source: `route:test-${err.kind}`,
        error: { kind: err.kind, code: err.code },
      });

      cleanup();
    }
  });

  it("resets caught route error automatically when resetKey changes", () => {
    const err = new NotFoundError({
      code: "ROUTE_MISSING",
      userMessage: { bn: "পৃষ্ঠা পাওয়া যায়নি", en: "Not found" },
    });

    const { rerender } = render(
      <RouteErrorBoundary routeName="roster" resetKey="/app/roster">
        <ThrowAppError error={err} />
      </RouteErrorBoundary>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("ROUTE_MISSING");

    rerender(
      <RouteErrorBoundary routeName="dashboard" resetKey="/app">
        <div data-testid="new-route">নতুন রুট</div>
      </RouteErrorBoundary>,
    );
    expect(screen.getByTestId("new-route")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

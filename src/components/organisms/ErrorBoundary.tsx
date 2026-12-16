import { Component, type ErrorInfo, type ReactNode } from "react";
import { downloadBackup } from "../../lib/backup";
import { isChunkLoadError } from "../../lib/chunkReload";
import { reportError } from "../../lib/errorReporter";
import { type AppError, normalizeToAppError } from "../../lib/errors";
import {
  ErrorFallbackCard,
  getErrorUiMeta,
} from "../molecules/ErrorFallbackCard";

export { getErrorUiMeta };

export interface ReportedErrorPayload {
  readonly source: string;
  readonly error: AppError;
  readonly info?: ErrorInfo | undefined;
}

interface Props {
  children: ReactNode;
  routeName?: string | undefined;
  resetKey?: string | number | undefined;
  onReset?: (() => void) | undefined;
  onReportError?: ((payload: ReportedErrorPayload) => void) | undefined;
  fallbackTitle?: string | undefined;
}

interface State {
  hasError: boolean;
  error: AppError | null;
  backupMessage: string;
}

/**
 * React error boundary organism delegating fallback presentation to ErrorFallbackCard.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    error: null,
    backupMessage: "",
  };

  static getDerivedStateFromError(rawError: unknown): Partial<State> {
    return {
      hasError: true,
      error: normalizeToAppError(rawError, { code: "REACT_BOUNDARY" }),
    };
  }

  componentDidUpdate(prevProps: Props) {
    if (
      this.state.hasError &&
      this.props.resetKey !== undefined &&
      this.props.resetKey !== prevProps.resetKey
    ) {
      this.setState({ hasError: false, error: null, backupMessage: "" });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const source = this.props.routeName
      ? `route:${this.props.routeName}`
      : "root";
    const appError =
      this.state.error ??
      normalizeToAppError(error, { code: "REACT_BOUNDARY" });
    reportError(error, `ErrorBoundary:${source}`, {
      componentStack: info.componentStack ?? "",
    });
    this.props.onReportError?.({ source, error: appError, info });
  }

  private handleRetry = () => {
    if (isChunkLoadError(this.state.error)) {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false, error: null, backupMessage: "" });
    this.props.onReset?.();
  };

  private handleBackupDownload = async () => {
    try {
      await downloadBackup();
      this.setState({ backupMessage: "ব্যাকআপ ডাউনলোড করা হলো" });
    } catch (err) {
      reportError(err, "ErrorBoundary.backupDownload");
      this.setState({ backupMessage: "ব্যাকআপ তৈরি করা যায়নি" });
    }
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    const appError =
      this.state.error ?? normalizeToAppError(new Error("Unknown error"));

    return (
      <ErrorFallbackCard
        error={appError}
        routeName={this.props.routeName}
        backupMessage={this.state.backupMessage}
        onRetry={this.handleRetry}
        onDashboard={() => {
          window.location.href = "/app";
        }}
        onBackupDownload={() => {
          void this.handleBackupDownload();
        }}
      />
    );
  }
}

export function RouteErrorBoundary({
  children,
  routeName,
  resetKey,
  onReportError,
}: {
  children: ReactNode;
  routeName: string;
  resetKey?: string | number | undefined;
  onReportError?: ((payload: ReportedErrorPayload) => void) | undefined;
}) {
  return (
    <ErrorBoundary
      routeName={routeName}
      resetKey={resetKey}
      onReportError={onReportError}
    >
      {children}
    </ErrorBoundary>
  );
}

export default ErrorBoundary;

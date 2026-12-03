import { useCallback, useEffect, useState } from "react";
import {
  clearErrorEvents,
  getRecentErrorEvents,
  reportError,
  subscribeErrorEvents,
  type StructuredErrorEvent,
} from "../lib/errorReporter";

export interface UseErrorReporterResult {
  readonly recentErrors: readonly StructuredErrorEvent[];
  readonly lastError: StructuredErrorEvent | null;
  readonly captureError: (
    err: unknown,
    source: string,
    context?: Readonly<Record<string, unknown>>,
  ) => StructuredErrorEvent;
  readonly clearErrors: () => void;
}

/**
 * React hook subscribing to structured global & route-level error events.
 */
export function useErrorReporter(): UseErrorReporterResult {
  const [recentErrors, setRecentErrors] = useState<
    readonly StructuredErrorEvent[]
  >(() => getRecentErrorEvents());

  useEffect(() => {
    setRecentErrors(getRecentErrorEvents());
    return subscribeErrorEvents(() => {
      setRecentErrors(getRecentErrorEvents());
    });
  }, []);

  const captureError = useCallback(
    (
      err: unknown,
      source: string,
      context?: Readonly<Record<string, unknown>>,
    ) => reportError(err, source, context),
    [],
  );

  const clearErrors = useCallback(() => {
    clearErrorEvents();
    setRecentErrors([]);
  }, []);

  return {
    recentErrors,
    lastError: recentErrors[recentErrors.length - 1] ?? null,
    captureError,
    clearErrors,
  };
}

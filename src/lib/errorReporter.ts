import {
  normalizeToAppError,
  serializeAppError,
  type AppError,
  type StructuredErrorPayload,
} from "./errors";
import { logger, redactLogContext } from "./logger";

export interface StructuredErrorEvent {
  readonly id: string;
  readonly timestamp: string;
  readonly source: string;
  readonly error: StructuredErrorPayload;
}

const MAX_BUFFER_EVENTS = 100;
const errorBuffer: StructuredErrorEvent[] = [];
const listeners = new Set<(event: StructuredErrorEvent) => void>();
let handlersInstalled = false;
let sequence = 0;

/**
 * Logs and records any runtime failure as a structured, redacted telemetry event.
 */
export function reportError(
  err: unknown,
  source: string,
  context?: Readonly<Record<string, unknown>>,
): StructuredErrorEvent {
  const normalized: AppError = normalizeToAppError(err, {
    context: context ? redactLogContext(context) : undefined,
  });
  const payload = serializeAppError(normalized);
  const redactedPayload: StructuredErrorPayload = {
    ...payload,
    context: redactLogContext({ ...payload.context, ...(context ?? {}) }),
  };

  sequence += 1;
  const event: StructuredErrorEvent = {
    id: `err-${Date.now()}-${sequence}`,
    timestamp: new Date().toISOString(),
    source,
    error: redactedPayload,
  };

  errorBuffer.push(event);
  if (errorBuffer.length > MAX_BUFFER_EVENTS) {
    errorBuffer.shift();
  }

  const level =
    redactedPayload.kind === "transient" || redactedPayload.kind === "not_found"
      ? "warn"
      : "error";
  logger[level](`error.${source}`, {
    errorCode: redactedPayload.code,
    errorKind: redactedPayload.kind,
    ...redactedPayload.context,
  });

  if (level === "warn") {
    console.warn(`[${source}]`, redactedPayload);
  } else {
    console.error(`[${source}]`, redactedPayload);
  }

  for (const listener of listeners) {
    try {
      listener(event);
    } catch (listenerErr) {
      // Telemetry listener failure must never cascade into an unhandled loop.
      console.warn(
        "[errorReporter] Listener threw while handling event:",
        listenerErr,
      );
    }
  }

  return event;
}

export function getRecentErrorEvents(): readonly StructuredErrorEvent[] {
  return [...errorBuffer];
}

export function clearErrorEvents(): void {
  errorBuffer.length = 0;
}

export function subscribeErrorEvents(
  listener: (event: StructuredErrorEvent) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Attaches global browser `error` and `unhandledrejection` handlers once.
 * Returns a cleanup callback suitable for tests or teardown.
 */
export function installGlobalErrorHandlers(
  target:
    | Pick<Window, "addEventListener" | "removeEventListener">
    | undefined = typeof window !== "undefined" ? window : undefined,
): () => void {
  if (!target || handlersInstalled) {
    return () => {};
  }

  const onWindowError = (ev: ErrorEvent) => {
    const err =
      ev.error ?? new Error(ev.message || "Unhandled global script error");
    reportError(err, "window.error", {
      filename: ev.filename || undefined,
      lineno: ev.lineno || undefined,
      colno: ev.colno || undefined,
    });
  };

  const onUnhandledRejection = (ev: PromiseRejectionEvent) => {
    reportError(ev.reason, "window.unhandledrejection");
  };

  target.addEventListener("error", onWindowError);
  target.addEventListener("unhandledrejection", onUnhandledRejection);
  handlersInstalled = true;

  return () => {
    target.removeEventListener("error", onWindowError);
    target.removeEventListener("unhandledrejection", onUnhandledRejection);
    handlersInstalled = false;
  };
}

import {
  normalizeToAppError,
  serializeAppError,
  type AppError,
  type StructuredErrorPayload,
} from "./errors";

export interface StructuredErrorEvent {
  readonly id: string;
  readonly timestamp: string;
  readonly source: string;
  readonly error: StructuredErrorPayload;
}

const SENSITIVE_KEY_RE =
  /(password|pass|salt|hash|token|secret|anonkey|authorization|cookie|pin|otp|phone|email)/i;

const MAX_BUFFER_EVENTS = 100;
const errorBuffer: StructuredErrorEvent[] = [];
const listeners = new Set<(event: StructuredErrorEvent) => void>();
let handlersInstalled = false;
let sequence = 0;

function redactValue(key: string, value: unknown): unknown {
  if (SENSITIVE_KEY_RE.test(key)) {
    return "[REDACTED]";
  }
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const nested: Record<string, unknown> = {};
    for (const [nk, nv] of Object.entries(value as Record<string, unknown>)) {
      nested[nk] = redactValue(nk, nv);
    }
    return nested;
  }
  return value;
}

function redactContext(
  ctx: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(ctx)) {
    clean[k] = redactValue(k, v);
  }
  return clean;
}

/**
 * Logs and records any runtime failure as a structured, redacted telemetry event.
 */
export function reportError(
  err: unknown,
  source: string,
  context?: Readonly<Record<string, unknown>>,
): StructuredErrorEvent {
  const normalized: AppError = normalizeToAppError(err, {
    context: context ? redactContext(context) : undefined,
  });
  const payload = serializeAppError(normalized);
  const redactedPayload: StructuredErrorPayload = {
    ...payload,
    context: redactContext({ ...payload.context, ...(context ?? {}) }),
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

  if (
    redactedPayload.kind === "transient" ||
    redactedPayload.kind === "not_found"
  ) {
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

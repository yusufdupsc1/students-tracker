/**
 * Structured, PII-redacted application telemetry logger.
 *
 * Guarantees:
 * - Never emits student/guardian names, phone numbers, emails, addresses,
 *   passwords/tokens, or academic marks/scores into console or log buffers.
 * - Captures monotonic sequence + ISO timestamp, severity level, operation/opId,
 *   actorId, role, and schoolId context for service outcomes and sync transitions.
 */

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface StructuredLogContext {
  readonly opId?: string | undefined;
  readonly actorId?: string | undefined;
  readonly role?: string | undefined;
  readonly schoolId?: string | undefined;
  readonly classId?: number | undefined;
  readonly operation?: string | undefined;
  readonly outcome?: string | undefined;
  readonly durationMs?: number | undefined;
  readonly entity?: string | undefined;
  readonly entityId?: string | undefined;
  readonly fromStatus?: string | undefined;
  readonly toStatus?: string | undefined;
  readonly status?: string | undefined;
  readonly attempts?: number | undefined;
  readonly category?: string | undefined;
  readonly errorCode?: string | undefined;
  readonly errorKind?: string | undefined;
  readonly [key: string]: unknown;
}

export interface StructuredLogEvent {
  readonly id: string;
  readonly seq: number;
  readonly timestamp: string;
  readonly level: LogLevel;
  readonly event: string;
  readonly opId?: string | undefined;
  readonly actorId?: string | undefined;
  readonly role?: string | undefined;
  readonly schoolId?: string | undefined;
  readonly context: Readonly<Record<string, unknown>>;
}

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

/**
 * Keys whose values must ALWAYS be scrubbed before logging or buffering.
 * Covers credentials, contact PII, student/guardian identities, and academic marks.
 */
const SENSITIVE_SUBSTRING_KEY_RE =
  /(password|pass|salt|hash|token|secret|anonkey|authorization|cookie|pin|otp|phone|mobile|whatsapp|email|guardian|fathername|mothername|birthdate|address|village|postoffice|upazila|district|termmarks|scorespatch|presentdays|totaldays|autoremark)/i;

const SENSITIVE_EXACT_KEY_RE =
  /^(name|fullname|full_name|studentname|dob|nid|marks|scores|score|gpa|grade|total|totalfull|obtained|percentage|pct|attendance|remarks|remark|before|after)$/i;

const BD_PHONE_RE = /(?:\+?880|0)1[3-9]\d{8}/g;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

const MAX_LOG_BUFFER = 200;
const logBuffer: StructuredLogEvent[] = [];
const listeners = new Set<(ev: StructuredLogEvent) => void>();

let minLevel: LogLevel = "info";
let sequence = 0;

export function setLogLevel(level: LogLevel): void {
  minLevel = level;
}

export function getLogLevel(): LogLevel {
  return minLevel;
}

export function scrubPiiFromString(input: string): string {
  return input
    .replace(EMAIL_RE, "[REDACTED_EMAIL]")
    .replace(BD_PHONE_RE, "[REDACTED_PHONE]");
}

/**
 * Recursively redacts sensitive keys and phone/email patterns from arbitrary log values.
 */
export function redactLogValue(
  key: string,
  value: unknown,
  depth = 0,
): unknown {
  if (
    key &&
    (SENSITIVE_SUBSTRING_KEY_RE.test(key) || SENSITIVE_EXACT_KEY_RE.test(key))
  ) {
    return "[REDACTED]";
  }
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return scrubPiiFromString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (depth >= 4) return "[TRUNCATED]";
  if (Array.isArray(value)) {
    return value.map((item) => redactLogValue(key, item, depth + 1));
  }
  if (typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [nk, nv] of Object.entries(value as Record<string, unknown>)) {
      if (nv !== undefined) {
        clean[nk] = redactLogValue(nk, nv, depth + 1);
      }
    }
    return clean;
  }
  return String(value);
}

export function redactLogContext(
  ctx: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(ctx)) {
    if (v !== undefined) {
      clean[k] = redactLogValue(k, v, 0);
    }
  }
  return clean;
}

function emitToConsole(ev: StructuredLogEvent): void {
  const line = {
    level: ev.level,
    event: ev.event,
    timestamp: ev.timestamp,
    ...(ev.opId ? { opId: ev.opId } : {}),
    ...(ev.actorId ? { actorId: ev.actorId } : {}),
    ...(ev.role ? { role: ev.role } : {}),
    ...(ev.schoolId ? { schoolId: ev.schoolId } : {}),
    ...ev.context,
  };
  if (ev.level === "error") console.error(`[log] ${ev.event}`, line);
  else if (ev.level === "warn") console.warn(`[log] ${ev.event}`, line);
  else if (ev.level === "debug") console.debug(`[log] ${ev.event}`, line);
  else console.info(`[log] ${ev.event}`, line);
}

export function logEvent(
  level: LogLevel,
  event: string,
  ctx: StructuredLogContext = {},
): StructuredLogEvent | null {
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[minLevel]) {
    return null;
  }

  const { opId, actorId, role, schoolId, ...rest } = ctx;
  const cleanContext = redactLogContext(rest);
  sequence += 1;
  const entry: StructuredLogEvent = {
    id: `log-${Date.now()}-${sequence}`,
    seq: sequence,
    timestamp: new Date().toISOString(),
    level,
    event,
    ...(typeof opId === "string" && opId ? { opId } : {}),
    ...(typeof actorId === "string" && actorId ? { actorId } : {}),
    ...(typeof role === "string" && role ? { role } : {}),
    ...(typeof schoolId === "string" && schoolId ? { schoolId } : {}),
    context: cleanContext,
  };

  logBuffer.push(entry);
  if (logBuffer.length > MAX_LOG_BUFFER) {
    logBuffer.shift();
  }

  emitToConsole(entry);

  for (const listener of listeners) {
    try {
      listener(entry);
    } catch (listenerErr) {
      // Never recurse into logger inside listener failure fallback.
      console.warn("[logger] Subscriber threw while handling event:", {
        message:
          listenerErr instanceof Error
            ? scrubPiiFromString(listenerErr.message)
            : "unknown",
      });
    }
  }

  return entry;
}

export const logger = {
  debug: (event: string, ctx?: StructuredLogContext) =>
    logEvent("debug", event, ctx),
  info: (event: string, ctx?: StructuredLogContext) =>
    logEvent("info", event, ctx),
  warn: (event: string, ctx?: StructuredLogContext) =>
    logEvent("warn", event, ctx),
  error: (event: string, ctx?: StructuredLogContext) =>
    logEvent("error", event, ctx),
};

export function getRecentLogEvents(): readonly StructuredLogEvent[] {
  return [...logBuffer];
}

export function clearLogEvents(): void {
  logBuffer.length = 0;
}

export function subscribeLogEvents(
  listener: (ev: StructuredLogEvent) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

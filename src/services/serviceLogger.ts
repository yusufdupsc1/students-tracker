import type { Actor } from "../auth/policy";
import { normalizeToAppError } from "../lib/errors";
import { logger } from "../lib/logger";

export interface ServiceCallLogParams<T> {
  readonly actor: Actor | null | undefined;
  readonly operation: string;
  readonly opId?: string | undefined;
  readonly meta?: Readonly<Record<string, unknown>> | undefined;
  readonly fn: (logMeta: Record<string, unknown>) => Promise<T>;
}

/**
 * Executes a service use-case and emits a structured, PII-redacted outcome log
 * (`success`, `replayed`, `denied`, or `error`) without altering return or error semantics.
 */
export async function runLoggedServiceCall<T>(
  params: ServiceCallLogParams<T>,
): Promise<T> {
  const { actor, operation, opId, meta, fn } = params;
  const startedAt = Date.now();
  const logMeta: Record<string, unknown> = {};

  try {
    const result = await fn(logMeta);
    const resolvedOpId = typeof logMeta.opId === "string" ? logMeta.opId : opId;
    logger.info("service.outcome", {
      operation,
      opId: resolvedOpId,
      actorId: actor?.userId,
      role: actor?.role,
      schoolId: actor?.scope?.schoolId,
      outcome: logMeta.replayed === true ? "replayed" : "success",
      durationMs: Math.max(0, Date.now() - startedAt),
      ...(meta ?? {}),
      ...logMeta,
    });
    return result;
  } catch (err) {
    const appErr = normalizeToAppError(err);
    const outcome = appErr.kind === "authz" ? "denied" : "error";
    const level = appErr.kind === "fatal" ? "error" : "warn";
    logger[level]("service.outcome", {
      operation,
      opId: typeof logMeta.opId === "string" ? logMeta.opId : opId,
      actorId: actor?.userId,
      role: actor?.role,
      schoolId: actor?.scope?.schoolId,
      outcome,
      errorCode: appErr.code,
      errorKind: appErr.kind,
      durationMs: Math.max(0, Date.now() - startedAt),
      ...(meta ?? {}),
      ...logMeta,
    });
    throw err;
  }
}

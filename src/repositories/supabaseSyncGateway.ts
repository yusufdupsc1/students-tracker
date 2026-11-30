import {
  classifySyncError,
  type SyncEntity,
  type SyncOutboxRecord,
} from "../domain";

export class SyncTransportError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly sqlState?: string;
  readonly retryAfterHeader?: string | null;
  readonly isTimeout?: boolean;
  readonly isNetworkError?: boolean;
  readonly serverRecord?: Record<string, unknown>;
  readonly serverVersion?: number;

  constructor(
    message: string,
    meta: {
      status?: number;
      code?: string;
      sqlState?: string;
      retryAfterHeader?: string | null;
      isTimeout?: boolean;
      isNetworkError?: boolean;
      serverRecord?: Record<string, unknown>;
      serverVersion?: number;
    } = {},
  ) {
    super(message);
    this.name = meta.isTimeout ? "TimeoutError" : "SyncTransportError";
    this.status = meta.status;
    this.code = meta.code;
    this.sqlState = meta.sqlState;
    this.retryAfterHeader = meta.retryAfterHeader;
    this.isTimeout = meta.isTimeout;
    this.isNetworkError = meta.isNetworkError;
    this.serverRecord = meta.serverRecord;
    this.serverVersion = meta.serverVersion;
  }
}

export interface SyncPushResult {
  readonly applied: boolean;
  readonly serverVersion?: number;
  readonly serverRecord?: Record<string, unknown>;
}

export interface SyncRemoteFetchResult {
  readonly found: boolean;
  readonly serverVersion?: number;
  readonly record?: Record<string, unknown>;
}

export interface SyncTransport {
  push: (
    item: SyncOutboxRecord,
    opts: { signal: AbortSignal },
  ) => Promise<SyncPushResult>;
  fetchEntity: (
    schoolId: string,
    entity: SyncEntity,
    entityId: string,
    opts: { signal: AbortSignal },
  ) => Promise<SyncRemoteFetchResult>;
}

export interface SupabaseSyncGatewayConfig {
  readonly baseUrl: string;
  readonly anonKey: string;
  readonly getAccessToken?: () =>
    Promise<string | undefined> | string | undefined;
  readonly fetchImpl?: typeof fetch;
  readonly defaultTimeoutMs?: number;
}

const ENTITY_TO_TABLE: Record<SyncEntity, string> = {
  student: "students",
  marks: "students",
  attendance: "attendance",
  fln: "fln_phases",
  mtr: "mtr_records",
  school: "schools",
  grading_scale: "grading_scale",
  classes: "classes",
  user: "profiles",
  batch_import: "students",
};

export function readSupabaseEnvConfig(): {
  baseUrl: string;
  anonKey: string;
} | null {
  try {
    const env = (import.meta as { env?: Record<string, unknown> }).env ?? {};
    const url =
      typeof env.VITE_SUPABASE_URL === "string"
        ? env.VITE_SUPABASE_URL.trim().replace(/\/+$/, "")
        : "";
    const anonKey =
      typeof env.VITE_SUPABASE_ANON_KEY === "string"
        ? env.VITE_SUPABASE_ANON_KEY.trim()
        : "";
    if (!url || !anonKey) return null;
    return { baseUrl: url, anonKey };
  } catch {
    return null;
  }
}

export function isRemoteSyncConfigured(): boolean {
  return readSupabaseEnvConfig() !== null;
}

async function fetchWithTimeout(params: {
  fetchImpl: typeof fetch;
  url: string;
  init: RequestInit;
  timeoutMs: number;
  externalSignal?: AbortSignal;
}): Promise<Response> {
  const { fetchImpl, url, init, timeoutMs, externalSignal } = params;
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(
    () => {
      timedOut = true;
      controller.abort();
    },
    Math.max(1, timeoutMs),
  );

  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      throw new SyncTransportError(`Request timed out after ${timeoutMs}ms`, {
        isTimeout: true,
        code: "TIMEOUT",
      });
    }
    const errObj = err as { name?: string; message?: string };
    const isAbort = errObj?.name === "AbortError";
    throw new SyncTransportError(errObj?.message || "Network request failed", {
      isTimeout: isAbort,
      isNetworkError: !isAbort,
      code: isAbort ? "ABORTED" : "NETWORK_ERROR",
    });
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

async function parseErrorResponse(res: Response): Promise<SyncTransportError> {
  const retryAfterHeader = res.headers?.get?.("Retry-After") ?? null;
  let body: Record<string, unknown> = {};
  try {
    const parsed = (await res.json()) as unknown;
    if (typeof parsed === "object" && parsed !== null) {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    // non-JSON body handled via HTTP status
  }

  const message =
    (typeof body.message === "string" && body.message) ||
    (typeof body.error === "string" && body.error) ||
    `Supabase RPC failed (${res.status})`;
  const sqlState = typeof body.code === "string" ? body.code : undefined;
  const details = typeof body.details === "string" ? body.details : undefined;
  const code =
    details === "VERSION_CONFLICT" || message.includes("VERSION_CONFLICT")
      ? "VERSION_CONFLICT"
      : sqlState;
  const serverRecord =
    typeof body.serverRecord === "object" && body.serverRecord !== null
      ? (body.serverRecord as Record<string, unknown>)
      : undefined;
  const serverVersion =
    typeof body.serverVersion === "number"
      ? body.serverVersion
      : typeof serverRecord?.version === "number"
        ? serverRecord.version
        : undefined;

  return new SyncTransportError(message, {
    status: res.status,
    code,
    sqlState,
    retryAfterHeader,
    serverRecord,
    serverVersion,
  });
}

/**
 * Creates a bounded-timeout HTTP/RPC SyncTransport targeting Supabase PostgREST.
 * Uses `AbortController` on every call; never hangs unboundedly.
 */
export function createSupabaseHttpTransport(
  config: SupabaseSyncGatewayConfig,
): SyncTransport {
  const baseUrl = config.baseUrl.replace(/\/+$/, "");
  const fetchImpl = config.fetchImpl ?? globalThis.fetch;
  const defaultTimeoutMs = config.defaultTimeoutMs ?? 10_000;

  async function buildHeaders(): Promise<Record<string, string>> {
    const token = config.getAccessToken
      ? await config.getAccessToken()
      : undefined;
    return {
      "Content-Type": "application/json",
      apikey: config.anonKey,
      Authorization: `Bearer ${token || config.anonKey}`,
    };
  }

  return {
    async push(
      item: SyncOutboxRecord,
      opts: { signal: AbortSignal },
    ): Promise<SyncPushResult> {
      const headers = await buildHeaders();
      const url = `${baseUrl}/rest/v1/rpc/apply_sync_mutation`;
      const res = await fetchWithTimeout({
        fetchImpl,
        url,
        timeoutMs: defaultTimeoutMs,
        externalSignal: opts.signal,
        init: {
          method: "POST",
          headers,
          body: JSON.stringify({
            p_op_id: item.opId,
            p_school_id: item.schoolId,
            p_entity: item.entity,
            p_entity_id: item.entityId,
            p_class_id: item.classId ?? null,
            p_operation: item.operation,
            p_base_version: item.baseVersion ?? null,
            p_payload: item.payload,
          }),
        },
      });

      if (!res.ok) {
        throw await parseErrorResponse(res);
      }

      const data = (await res.json()) as Record<string, unknown>;
      return {
        applied: data.applied !== false,
        serverVersion:
          typeof data.serverVersion === "number"
            ? data.serverVersion
            : undefined,
        serverRecord:
          typeof data.serverRecord === "object" && data.serverRecord !== null
            ? (data.serverRecord as Record<string, unknown>)
            : undefined,
      };
    },

    async fetchEntity(
      schoolId: string,
      entity: SyncEntity,
      entityId: string,
      opts: { signal: AbortSignal },
    ): Promise<SyncRemoteFetchResult> {
      const table = ENTITY_TO_TABLE[entity];
      if (!table) {
        return { found: false };
      }
      const headers = await buildHeaders();
      const params = new URLSearchParams({
        school_id: `eq.${schoolId}`,
        limit: "1",
      });
      if (entity === "school") {
        params.delete("school_id");
        params.set("id", `eq.${schoolId}`);
      } else {
        params.set("id", `eq.${entityId}`);
      }
      const url = `${baseUrl}/rest/v1/${table}?${params.toString()}`;
      const res = await fetchWithTimeout({
        fetchImpl,
        url,
        timeoutMs: defaultTimeoutMs,
        externalSignal: opts.signal,
        init: { method: "GET", headers },
      });

      if (!res.ok) {
        const err = await parseErrorResponse(res);
        const cls = classifySyncError(err);
        if (res.status === 404 || cls.category === "permanent") {
          return { found: false };
        }
        throw err;
      }

      const rows = (await res.json()) as Array<Record<string, unknown>>;
      const first = rows?.[0];
      if (!first) return { found: false };
      return {
        found: true,
        serverVersion:
          typeof first.version === "number" ? first.version : undefined,
        record: first,
      };
    },
  };
}

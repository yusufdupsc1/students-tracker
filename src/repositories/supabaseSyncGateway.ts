import {
  classifySyncError,
  isRemoteSyncEntity,
  type SyncEntity,
  type SyncOutboxRecord,
} from "../domain";
import { ValidationError } from "../lib/errors";
import { reportError } from "../lib/errorReporter";

// boundarySchemas (zod) is loaded lazily once and cached in memory so hot
// sync loops pay zero repeated dynamic-import overhead.
type BoundarySchemasModule = typeof import("../lib/boundarySchemas");
let cachedBoundarySchemas: BoundarySchemasModule | null = null;
const loadBoundarySchemas = async (): Promise<BoundarySchemasModule> => {
  if (cachedBoundarySchemas) return cachedBoundarySchemas;
  cachedBoundarySchemas = await import("../lib/boundarySchemas");
  return cachedBoundarySchemas;
};

export class SyncTransportError extends Error {
  readonly status?: number | undefined;
  readonly code?: string | undefined;
  readonly sqlState?: string | undefined;
  readonly retryAfterHeader?: string | null | undefined;
  readonly isTimeout?: boolean | undefined;
  readonly isNetworkError?: boolean | undefined;
  readonly serverRecord?: Record<string, unknown> | undefined;
  readonly serverVersion?: number | undefined;

  constructor(
    message: string,
    meta: {
      status?: number | undefined;
      code?: string | undefined;
      sqlState?: string | undefined;
      retryAfterHeader?: string | null | undefined;
      isTimeout?: boolean | undefined;
      isNetworkError?: boolean | undefined;
      serverRecord?: Record<string, unknown> | undefined;
      serverVersion?: number | undefined;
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
  readonly serverVersion?: number | undefined;
  readonly serverRecord?: Record<string, unknown> | undefined;
}

export interface SyncRemoteFetchResult {
  readonly found: boolean;
  readonly serverVersion?: number | undefined;
  readonly record?: Record<string, unknown> | undefined;
}

export interface SyncBatchItemResult {
  readonly opId: string;
  readonly ok: boolean;
  readonly result?: SyncPushResult | undefined;
  readonly error?: SyncTransportError | undefined;
}

export interface SyncRemoteSnapshot {
  readonly schools: readonly Record<string, unknown>[];
  readonly students: readonly Record<string, unknown>[];
  readonly attendance: readonly Record<string, unknown>[];
  readonly flnPhases: readonly Record<string, unknown>[];
  readonly mtrRecords: readonly Record<string, unknown>[];
  /** Max `updatedAt` ISO timestamp observed across returned rows (for incremental delta cursor). */
  readonly serverCursorIso?: string | undefined;
}

export interface SyncTransport {
  push: (
    item: SyncOutboxRecord,
    opts: { signal: AbortSignal },
  ) => Promise<SyncPushResult>;
  pushBatch?: (
    items: readonly SyncOutboxRecord[],
    opts: { signal: AbortSignal },
  ) => Promise<readonly SyncBatchItemResult[]>;
  fetchEntity: (
    schoolId: string,
    entity: SyncEntity,
    entityId: string,
    opts: { signal: AbortSignal },
  ) => Promise<SyncRemoteFetchResult>;
  pullSchoolSnapshot?: (
    schoolId: string,
    opts: { signal: AbortSignal; sinceIso?: string | undefined },
  ) => Promise<SyncRemoteSnapshot>;
}

export interface SupabaseSyncGatewayConfig {
  readonly baseUrl: string;
  readonly anonKey: string;
  readonly getAccessToken?: () =>
    Promise<string | undefined> | string | undefined;
  readonly requireAccessToken?: boolean;
  readonly fetchImpl?: typeof fetch;
  readonly defaultTimeoutMs?: number;
}

const SERVER_TO_CAMEL_KEY: Record<string, string> = {
  school_id: "schoolId",
  class_id: "classId",
  student_id: "studentId",
  term_marks: "termMarks",
  updated_at: "updatedAt",
  created_at: "createdAt",
  deleted_at: "deletedAt",
  bangla_reading: "banglaReading",
  math_four_rules: "mathFourRules",
  english_reading: "englishReading",
  post_office: "postOffice",
  term_weights: "termWeights",
  at_risk_cutoff: "atRiskCutoff",
  on_track_cutoff: "onTrackCutoff",
  blood_group: "bloodGroup",
  logo_data_url: "logoDataUrl",
  head_teacher: "headTeacher",
  class_teacher: "classTeacher",
  photo_url: "photoUrl",
  special_needs: "specialNeeds",
  head_teacher_signature_url: "headTeacherSignatureUrl",
  school_seal_url: "schoolSealUrl",
};

/**
 * Normalizes snake_case columns returned by Postgres `to_jsonb(...)` / PostgREST
 * into the camelCase keys expected by Dexie and ADR-003 conflict resolution.
 */
export function normalizeServerRecord(
  raw: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!raw) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v === null || v === undefined) continue;
    out[SERVER_TO_CAMEL_KEY[k] ?? k] = v;
  }
  return out;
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
    if (!url && !anonKey) return null;
    const invalid = (msg: string) =>
      new ValidationError({
        code: "SCHEMA_VALIDATION_ERROR",
        userMessage: {
          bn: "পরিবেশ ভেরিয়েবল (Env Vars) সঠিক নয়",
          en: msg,
        },
      });
    if (url && !anonKey) {
      throw invalid(
        "VITE_SUPABASE_ANON_KEY must be set when VITE_SUPABASE_URL is configured",
      );
    }
    if (!url && anonKey) {
      throw invalid(
        "VITE_SUPABASE_URL must be set when VITE_SUPABASE_ANON_KEY is configured",
      );
    }
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw invalid("VITE_SUPABASE_URL is not a valid URL");
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw invalid("VITE_SUPABASE_URL must use http:// or https://");
    }
    return { baseUrl: url, anonKey };
  } catch (err) {
    reportError(err, "supabaseSyncGateway.readEnv");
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
  const { parseSupabaseErrorBody } = await loadBoundarySchemas();
  let body: ReturnType<typeof parseSupabaseErrorBody> = {};
  try {
    const parsed = (await res.json()) as unknown;
    body = parseSupabaseErrorBody(parsed);
  } catch (err) {
    reportError(err, "supabaseSyncGateway.parseErrorResponse", {
      status: res.status,
    });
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
  const serverRecord = normalizeServerRecord(body.serverRecord ?? undefined);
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

  // Fail closed by default: require an authenticated Supabase JWT unless
  // explicitly opted out (e.g., in targeted unit tests).
  const requireAccessToken = config.requireAccessToken ?? true;

  // Short-lived in-memory JWT cache avoids 200+ redundant async token reads
  // during high-concurrency HTTP/2 sync bursts; invalidated immediately on 401.
  let cachedToken: string | undefined;
  let cachedTokenAt = 0;
  const TOKEN_CACHE_TTL_MS = 25_000;

  let batchRpcAvailable = true;

  function invalidateTokenCache(): void {
    cachedToken = undefined;
    cachedTokenAt = 0;
  }

  async function buildHeaders(): Promise<Record<string, string>> {
    let token: string | undefined;
    if (config.getAccessToken) {
      const now = Date.now();
      if (cachedToken && now - cachedTokenAt < TOKEN_CACHE_TTL_MS) {
        token = cachedToken;
      } else {
        token = await config.getAccessToken();
        if (token) {
          cachedToken = token;
          cachedTokenAt = now;
        } else {
          invalidateTokenCache();
        }
      }
    }
    if (requireAccessToken && !token) {
      throw new SyncTransportError(
        "Supabase Auth access token is required for sync (refusing anonymous Bearer fallback).",
        {
          status: 401,
          code: "AUTH_REQUIRED",
        },
      );
    }
    return {
      "Content-Type": "application/json",
      Accept: "application/json",
      apikey: config.anonKey,
      Authorization: `Bearer ${token || config.anonKey}`,
    };
  }

  const isDirectDeleteEntity = (entity: SyncEntity): boolean =>
    entity === "student" ||
    entity === "attendance" ||
    entity === "fln" ||
    entity === "mtr";

  async function executeDirectDelete(
    item: SyncOutboxRecord,
    opts: { signal: AbortSignal },
  ): Promise<SyncPushResult> {
    const table = ENTITY_TO_TABLE[item.entity];
    if (!table) {
      throw new SyncTransportError(
        `Unsupported remote sync entity: ${item.entity}`,
        {
          status: 400,
          code: "UNSUPPORTED_SYNC_ENTITY",
          sqlState: "0A000",
        },
      );
    }
    const headers = await buildHeaders();
    const params = new URLSearchParams({
      school_id: `eq.${item.schoolId}`,
      id: `eq.${item.entityId}`,
    });
    const url = `${baseUrl}/rest/v1/${table}?${params.toString()}`;
    const res = await fetchWithTimeout({
      fetchImpl,
      url,
      timeoutMs: defaultTimeoutMs,
      externalSignal: opts.signal,
      init: {
        method: "DELETE",
        headers: {
          ...headers,
          Prefer: "return=minimal",
        },
      },
    });
    if (!res.ok) {
      if (res.status === 401) invalidateTokenCache();
      throw await parseErrorResponse(res);
    }
    return {
      applied: true,
      serverVersion: (item.baseVersion ?? 0) + 1,
      serverRecord: { id: item.entityId, deleted: true },
    };
  }

  return {
    async push(
      item: SyncOutboxRecord,
      opts: { signal: AbortSignal },
    ): Promise<SyncPushResult> {
      if (!isRemoteSyncEntity(item.entity)) {
        throw new SyncTransportError(
          `Unsupported remote sync entity: ${item.entity}`,
          {
            status: 400,
            code: "UNSUPPORTED_SYNC_ENTITY",
            sqlState: "0A000",
          },
        );
      }
      if (item.operation === "delete" && isDirectDeleteEntity(item.entity)) {
        return executeDirectDelete(item, opts);
      }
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
            p_payload:
              item.entity === "student" &&
              item.operation === "upsert" &&
              item.payload &&
              item.payload.attendance === undefined
                ? { ...item.payload, attendance: null }
                : item.payload,
          }),
        },
      });

      if (!res.ok) {
        if (res.status === 401) invalidateTokenCache();
        throw await parseErrorResponse(res);
      }

      const rawData: unknown = await res.json();
      const { parseSupabasePushResponse } = await loadBoundarySchemas();
      return parseSupabasePushResponse(rawData);
    },

    async pushBatch(
      items: readonly SyncOutboxRecord[],
      opts: { signal: AbortSignal },
    ): Promise<readonly SyncBatchItemResult[]> {
      if (items.length === 0) return [];

      const directDeleteItems = items.filter(
        (item) =>
          item.operation === "delete" && isDirectDeleteEntity(item.entity),
      );
      const rpcItems = items.filter(
        (item) =>
          !(item.operation === "delete" && isDirectDeleteEntity(item.entity)),
      );

      const resultsByOpId = new Map<string, SyncBatchItemResult>();

      if (rpcItems.length > 0) {
        if (!batchRpcAvailable) {
          throw new SyncTransportError("apply_sync_batch RPC unavailable", {
            status: 404,
            code: "BATCH_RPC_UNAVAILABLE",
          });
        }
        const headers = await buildHeaders();
        const url = `${baseUrl}/rest/v1/rpc/apply_sync_batch`;
        const opsPayload = rpcItems.map((item) => ({
          opId: item.opId,
          schoolId: item.schoolId,
          entity: item.entity,
          entityId: item.entityId,
          classId: item.classId ?? null,
          operation: item.operation,
          baseVersion: item.baseVersion ?? null,
          payload:
            item.entity === "student" &&
            item.operation === "upsert" &&
            item.payload &&
            item.payload.attendance === undefined
              ? { ...item.payload, attendance: null }
              : item.payload,
        }));
        const res = await fetchWithTimeout({
          fetchImpl,
          url,
          timeoutMs: Math.max(defaultTimeoutMs, 15_000),
          externalSignal: opts.signal,
          init: {
            method: "POST",
            headers,
            body: JSON.stringify({ p_ops: opsPayload }),
          },
        });

        if (!res.ok) {
          if (res.status === 401) invalidateTokenCache();
          const parsedErr = await parseErrorResponse(res);
          if (
            res.status === 404 ||
            parsedErr.code === "PGRST202" ||
            parsedErr.sqlState === "42883"
          ) {
            batchRpcAvailable = false;
            throw new SyncTransportError("apply_sync_batch RPC unavailable", {
              status: res.status,
              code: "BATCH_RPC_UNAVAILABLE",
              sqlState: parsedErr.sqlState,
            });
          }
          throw parsedErr;
        }

        const rawList: unknown = await res.json();
        if (!Array.isArray(rawList)) {
          batchRpcAvailable = false;
          throw new SyncTransportError("apply_sync_batch RPC unavailable", {
            status: 404,
            code: "BATCH_RPC_UNAVAILABLE",
          });
        }
        const { parseSupabasePushResponse } = await loadBoundarySchemas();
        rawList.forEach((entry: unknown, idx: number) => {
          const rec =
            entry && typeof entry === "object"
              ? (entry as Record<string, unknown>)
              : {};
          const opId =
            typeof rec.opId === "string" && rec.opId
              ? rec.opId
              : (rpcItems[idx]?.opId ?? "");
          if (rec.ok === true) {
            resultsByOpId.set(opId, {
              opId,
              ok: true,
              result: parseSupabasePushResponse(rec.result),
            });
            return;
          }
          const sqlState =
            typeof rec.sqlState === "string" ? rec.sqlState : undefined;
          const details =
            typeof rec.details === "string" ? rec.details : undefined;
          const msg =
            typeof rec.message === "string" && rec.message
              ? rec.message
              : "Sync batch item failed";
          const code =
            typeof rec.code === "string" && rec.code
              ? rec.code
              : details === "VERSION_CONFLICT" ||
                  msg.includes("VERSION_CONFLICT")
                ? "VERSION_CONFLICT"
                : sqlState;
          const status =
            code === "VERSION_CONFLICT" || sqlState === "23505"
              ? 409
              : sqlState === "42501"
                ? 403
                : 400;
          resultsByOpId.set(opId, {
            opId,
            ok: false,
            error: new SyncTransportError(msg, {
              status,
              code,
              sqlState,
            }),
          });
        });
      }

      for (const delItem of directDeleteItems) {
        try {
          const delRes = await executeDirectDelete(delItem, opts);
          resultsByOpId.set(delItem.opId, {
            opId: delItem.opId,
            ok: true,
            result: delRes,
          });
        } catch (err) {
          resultsByOpId.set(delItem.opId, {
            opId: delItem.opId,
            ok: false,
            error:
              err instanceof SyncTransportError
                ? err
                : new SyncTransportError(
                    err instanceof Error ? err.message : "Delete sync failed",
                    { status: 500 },
                  ),
          });
        }
      }

      return items.map(
        (item): SyncBatchItemResult =>
          resultsByOpId.get(item.opId) ?? {
            opId: item.opId,
            ok: false,
            error: new SyncTransportError("Missing batch sync result", {
              status: 500,
            }),
          },
      );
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

      const rawRows: unknown = await res.json();
      const { parseSupabaseRemoteRows } = await loadBoundarySchemas();
      const rows = parseSupabaseRemoteRows(rawRows);
      const first = rows[0];
      if (!first) return { found: false };
      return {
        found: true,
        serverVersion: first.version,
        record: normalizeServerRecord(first) ?? first,
      };
    },

    async pullSchoolSnapshot(
      schoolId: string,
      opts: { signal: AbortSignal; sinceIso?: string | undefined },
    ): Promise<SyncRemoteSnapshot> {
      const headers = await buildHeaders();
      const sinceIso =
        typeof opts.sinceIso === "string" && opts.sinceIso.trim().length > 0
          ? opts.sinceIso.trim()
          : undefined;
      const fetchTable = async (
        table: string,
        filterKey: "school_id" | "id" = "school_id",
      ): Promise<Record<string, unknown>[]> => {
        const params = new URLSearchParams({
          [filterKey]: `eq.${schoolId}`,
          select: "*",
        });
        if (sinceIso) {
          params.set("updated_at", `gt.${sinceIso}`);
        }
        const res = await fetchWithTimeout({
          fetchImpl,
          url: `${baseUrl}/rest/v1/${table}?${params.toString()}`,
          timeoutMs: defaultTimeoutMs,
          externalSignal: opts.signal,
          init: { method: "GET", headers },
        });
        if (!res.ok) {
          if (res.status === 401) invalidateTokenCache();
          throw await parseErrorResponse(res);
        }
        const raw: unknown = await res.json();
        if (!Array.isArray(raw)) return [];
        return raw
          .filter(
            (r): r is Record<string, unknown> =>
              typeof r === "object" && r !== null,
          )
          .map((r) => normalizeServerRecord(r) ?? r);
      };

      const [schools, students, attendance, flnPhases, mtrRecords] =
        await Promise.all([
          fetchTable("schools", "id"),
          fetchTable("students"),
          fetchTable("attendance"),
          fetchTable("fln_phases"),
          fetchTable("mtr_records"),
        ]);

      let maxUpdatedMs = 0;
      for (const list of [
        schools,
        students,
        attendance,
        flnPhases,
        mtrRecords,
      ]) {
        for (const row of list) {
          if (typeof row.updatedAt === "string") {
            const parsed = Date.parse(row.updatedAt);
            if (Number.isFinite(parsed) && parsed > maxUpdatedMs) {
              maxUpdatedMs = parsed;
            }
          }
        }
      }
      const serverCursorIso =
        maxUpdatedMs > 0 ? new Date(maxUpdatedMs).toISOString() : undefined;

      return {
        schools,
        students,
        attendance,
        flnPhases,
        mtrRecords,
        serverCursorIso,
      };
    },
  };
}

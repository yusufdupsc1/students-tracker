import { readValidatedStorage, validateEnvVars } from "./lightweightParsers";
import { reportError } from "./errorReporter";

const CLOUD_AUTH_STORAGE_KEY = "bejkhonda-cloud-auth";
const CLOUD_AUTH_EVENT = "bejkhonda-cloud-auth-change";
const AUTH_TIMEOUT_MS = 8_000;
const REFRESH_BUFFER_MS = 60_000;

export interface CloudAuthSession {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresAtMs: number;
  readonly userId: string;
  readonly email: string;
}

function isCloudAuthSession(val: unknown): val is CloudAuthSession {
  if (!val || typeof val !== "object") return false;
  const r = val as Record<string, unknown>;
  return (
    typeof r.accessToken === "string" &&
    r.accessToken.length > 0 &&
    typeof r.refreshToken === "string" &&
    r.refreshToken.length > 0 &&
    typeof r.expiresAtMs === "number" &&
    Number.isFinite(r.expiresAtMs) &&
    r.expiresAtMs > 0 &&
    typeof r.userId === "string" &&
    r.userId.length > 0 &&
    typeof r.email === "string" &&
    r.email.length > 0
  );
}

export const CloudAuthSessionSchema = {
  safeParse(
    val: unknown,
  ): { success: true; data: CloudAuthSession } | { success: false } {
    return isCloudAuthSession(val)
      ? { success: true, data: val }
      : { success: false };
  },
};

interface SupabaseAuthConfig {
  readonly url: string;
  readonly anonKey: string;
}

interface AuthApiResponse {
  readonly access_token?: unknown;
  readonly refresh_token?: unknown;
  readonly expires_in?: unknown;
  readonly expires_at?: unknown;
  readonly user?: { readonly id?: unknown; readonly email?: unknown };
  readonly error_code?: unknown;
  readonly msg?: unknown;
  readonly error_description?: unknown;
}

const listeners = new Set<() => void>();
let inFlightRefresh: Promise<string | undefined> | null = null;

function notifyCloudAuthListeners(): void {
  for (const cb of listeners) {
    try {
      cb();
    } catch (err) {
      reportError(err, "supabaseAuth.listener");
    }
  }
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent(CLOUD_AUTH_EVENT));
    } catch {
      // Ignore non-browser dispatch errors
    }
  }
}

export function subscribeCloudAuth(cb: () => void): () => void {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === CLOUD_AUTH_STORAGE_KEY) cb();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(cb);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

export function getSupabaseAuthConfig(): SupabaseAuthConfig | null {
  try {
    const rawEnv = (import.meta as { env?: Record<string, unknown> }).env ?? {};
    const parsed = validateEnvVars(rawEnv);
    if (!parsed.supabase) return null;
    return { url: parsed.supabase.baseUrl, anonKey: parsed.supabase.anonKey };
  } catch {
    return null;
  }
}

export function isSupabaseEnvConfigured(): boolean {
  return getSupabaseAuthConfig() !== null;
}

export function getStoredCloudSession(): CloudAuthSession | null {
  if (typeof window === "undefined") return null;
  return readValidatedStorage({
    storage: window.localStorage,
    key: CLOUD_AUTH_STORAGE_KEY,
    validate: isCloudAuthSession,
    parseAsJson: true,
    source: "supabaseAuth.getStoredCloudSession",
    removeOnInvalid: true,
  });
}

export function hasStoredCloudSession(): boolean {
  return getStoredCloudSession() !== null;
}

function saveCloudSession(session: CloudAuthSession): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      CLOUD_AUTH_STORAGE_KEY,
      JSON.stringify(session),
    );
    notifyCloudAuthListeners();
  } catch (err) {
    reportError(err, "supabaseAuth.saveCloudSession");
  }
}

export function clearCloudSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(CLOUD_AUTH_STORAGE_KEY);
    notifyCloudAuthListeners();
  } catch (err) {
    reportError(err, "supabaseAuth.clearCloudSession");
  }
}

function parseSessionPayload(
  data: AuthApiResponse,
  fallbackEmail: string,
  nowMs = Date.now(),
): CloudAuthSession | null {
  if (
    typeof data.access_token !== "string" ||
    !data.access_token ||
    typeof data.refresh_token !== "string" ||
    !data.refresh_token
  ) {
    return null;
  }
  const expiresAtMs =
    typeof data.expires_at === "number" && Number.isFinite(data.expires_at)
      ? data.expires_at * 1000
      : typeof data.expires_in === "number" && Number.isFinite(data.expires_in)
        ? nowMs + data.expires_in * 1000
        : nowMs + 3_600_000;

  const userId =
    typeof data.user?.id === "string" && data.user.id
      ? data.user.id
      : "supabase-user";
  const email =
    typeof data.user?.email === "string" && data.user.email
      ? data.user.email
      : fallbackEmail;

  const validated = CloudAuthSessionSchema.safeParse({
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAtMs,
    userId,
    email,
  });
  return validated.success ? validated.data : null;
}

async function fetchAuthJson(
  url: string,
  anonKey: string,
  body: Record<string, unknown>,
  bearerToken?: string,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<{ status: number; data: AuthApiResponse }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: anonKey,
        ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text().catch(() => "");
    let data: AuthApiResponse = {};
    if (text) {
      try {
        data = JSON.parse(text) as AuthApiResponse;
      } catch {
        data = {};
      }
    }
    return { status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

export interface CloudAuthResult {
  readonly ok: boolean;
  readonly session?: CloudAuthSession;
  readonly status?: number;
  readonly reason?: string;
}

export async function signInSupabase(
  email: string,
  password: string,
  opts?: {
    readonly config?: SupabaseAuthConfig | null;
    readonly fetchImpl?: typeof fetch;
  },
): Promise<CloudAuthResult> {
  const cfg =
    opts?.config !== undefined ? opts.config : getSupabaseAuthConfig();
  if (!cfg) return { ok: false, reason: "unconfigured" };
  try {
    const { status, data } = await fetchAuthJson(
      `${cfg.url}/auth/v1/token?grant_type=password`,
      cfg.anonKey,
      { email: email.trim().toLowerCase(), password },
      undefined,
      opts?.fetchImpl,
    );
    if (status >= 200 && status < 300) {
      const session = parseSessionPayload(data, email.trim().toLowerCase());
      if (session) {
        saveCloudSession(session);
        return { ok: true, session, status };
      }
    }
    return {
      ok: false,
      status,
      reason:
        typeof data.error_code === "string"
          ? data.error_code
          : typeof data.error_description === "string"
            ? data.error_description
            : typeof data.msg === "string"
              ? data.msg
              : `HTTP_${status}`,
    };
  } catch (err) {
    reportError(err, "supabaseAuth.signIn");
    return { ok: false, reason: "network_error" };
  }
}

export async function signUpSupabase(
  email: string,
  password: string,
  fullName: string,
  schoolName: string,
  opts?: {
    readonly config?: SupabaseAuthConfig | null;
    readonly fetchImpl?: typeof fetch;
    readonly schoolId?: string | undefined;
    readonly schoolMode?: "create" | "join" | undefined;
    readonly upazila?: string | undefined;
    readonly district?: string | undefined;
  },
): Promise<CloudAuthResult> {
  const cfg =
    opts?.config !== undefined ? opts.config : getSupabaseAuthConfig();
  if (!cfg) return { ok: false, reason: "unconfigured" };
  const normalizedEmail = email.trim().toLowerCase();
  try {
    const { status, data } = await fetchAuthJson(
      `${cfg.url}/auth/v1/signup`,
      cfg.anonKey,
      {
        email: normalizedEmail,
        password,
        data: {
          full_name: fullName.trim(),
          school_name: schoolName.trim(),
          ...(opts?.schoolId ? { school_id: opts.schoolId.trim() } : {}),
          ...(opts?.schoolMode ? { school_mode: opts.schoolMode } : {}),
          ...(opts?.upazila ? { upazila: opts.upazila.trim() } : {}),
          ...(opts?.district ? { district: opts.district.trim() } : {}),
        },
      },
      undefined,
      opts?.fetchImpl,
    );
    if (status >= 200 && status < 300) {
      const session = parseSessionPayload(data, normalizedEmail);
      if (session) {
        saveCloudSession(session);
        return { ok: true, session, status };
      }
      return { ok: false, status, reason: "confirmation_required" };
    }
    // If user already exists in Supabase Auth, seamlessly sign in instead
    if (status === 422 || data.error_code === "user_already_exists") {
      return signInSupabase(normalizedEmail, password, opts);
    }
    return {
      ok: false,
      status,
      reason:
        typeof data.error_code === "string"
          ? data.error_code
          : typeof data.msg === "string"
            ? data.msg
            : `HTTP_${status}`,
    };
  } catch (err) {
    reportError(err, "supabaseAuth.signUp");
    return { ok: false, reason: "network_error" };
  }
}

export async function getValidCloudAccessToken(opts?: {
  readonly config?: SupabaseAuthConfig | null;
  readonly fetchImpl?: typeof fetch;
  readonly nowMs?: () => number;
}): Promise<string | undefined> {
  const cfg =
    opts?.config !== undefined ? opts.config : getSupabaseAuthConfig();
  if (!cfg) return undefined;

  const session = getStoredCloudSession();
  if (!session) return undefined;

  const now = opts?.nowMs ? opts.nowMs() : Date.now();
  if (session.expiresAtMs - now > REFRESH_BUFFER_MS) {
    return session.accessToken;
  }

  if (inFlightRefresh) return inFlightRefresh;

  inFlightRefresh = (async () => {
    try {
      const { status, data } = await fetchAuthJson(
        `${cfg.url}/auth/v1/token?grant_type=refresh_token`,
        cfg.anonKey,
        { refresh_token: session.refreshToken },
        undefined,
        opts?.fetchImpl,
      );
      if (status >= 200 && status < 300) {
        const refreshed = parseSessionPayload(data, session.email, now);
        if (refreshed) {
          saveCloudSession(refreshed);
          return refreshed.accessToken;
        }
      }
      if (status === 400 || status === 401 || status === 403) {
        clearCloudSession();
      }
      return undefined;
    } catch (err) {
      reportError(err, "supabaseAuth.refreshToken");
      return undefined;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export async function signOutSupabase(opts?: {
  readonly config?: SupabaseAuthConfig | null;
  readonly fetchImpl?: typeof fetch;
}): Promise<void> {
  const session = getStoredCloudSession();
  const cfg =
    opts?.config !== undefined ? opts.config : getSupabaseAuthConfig();
  clearCloudSession();
  if (!cfg || !session) return;
  try {
    await fetchAuthJson(
      `${cfg.url}/auth/v1/logout`,
      cfg.anonKey,
      {},
      session.accessToken,
      opts?.fetchImpl,
    );
  } catch {
    // Best-effort remote logout; local session is already cleared
  }
}

export interface CloudProfileRecord {
  readonly id: string;
  readonly school_id: string;
  readonly email: string;
  readonly full_name: string;
  readonly role: "admin" | "teacher";
  readonly approved: boolean;
  readonly assigned_class_ids: number[];
}

export async function fetchSupabaseProfile(
  session: CloudAuthSession,
  opts?: {
    readonly config?: SupabaseAuthConfig | null;
    readonly fetchImpl?: typeof fetch;
  },
): Promise<CloudProfileRecord | null> {
  const cfg =
    opts?.config !== undefined ? opts.config : getSupabaseAuthConfig();
  if (!cfg || !session.accessToken || !session.userId) return null;
  const fetchImpl = opts?.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
  try {
    const url = `${cfg.url}/rest/v1/profiles?id=eq.${encodeURIComponent(session.userId)}&select=id,school_id,email,full_name,role,approved,assigned_class_ids`;
    const res = await fetchImpl(url, {
      method: "GET",
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${session.accessToken}`,
        Accept: "application/json",
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as unknown;
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const row = rows[0] as Record<string, unknown>;
    const role = row.role === "admin" ? "admin" : "teacher";
    const assigned = Array.isArray(row.assigned_class_ids)
      ? row.assigned_class_ids.filter((n): n is number => typeof n === "number")
      : [];
    return {
      id: typeof row.id === "string" ? row.id : session.userId,
      school_id: typeof row.school_id === "string" ? row.school_id : "school",
      email: typeof row.email === "string" ? row.email : session.email,
      full_name:
        typeof row.full_name === "string" && row.full_name.trim()
          ? row.full_name.trim()
          : session.email.split("@")[0] || "শিক্ষক",
      role,
      approved: row.approved === true,
      assigned_class_ids: assigned,
    };
  } catch (err) {
    reportError(err, "supabaseAuth.fetchProfile");
    return null;
  } finally {
    clearTimeout(timer);
  }
}

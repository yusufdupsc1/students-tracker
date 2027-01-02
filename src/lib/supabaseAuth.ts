import { readValidatedStorage, validateEnvVars } from "./lightweightParsers";
import { reportError } from "./errorReporter";
import { VALID_ACCESS_PRIVILEGES, type AccessPrivilege } from "../auth/policy";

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
    readonly emailRedirectTo?: string | undefined;
    readonly skipSaveSession?: boolean | undefined;
  },
): Promise<CloudAuthResult> {
  const cfg =
    opts?.config !== undefined ? opts.config : getSupabaseAuthConfig();
  if (!cfg) return { ok: false, reason: "unconfigured" };
  const normalizedEmail = email.trim().toLowerCase();
  const defaultRedirectTo =
    typeof window !== "undefined" &&
    window.location?.origin &&
    window.location.origin !== "null"
      ? `${window.location.origin}/login?verified=1&email=${encodeURIComponent(normalizedEmail)}`
      : undefined;
  const redirectTo =
    opts?.emailRedirectTo !== undefined
      ? opts.emailRedirectTo
      : defaultRedirectTo;
  const query = redirectTo
    ? `?redirect_to=${encodeURIComponent(redirectTo)}`
    : "";
  try {
    const { status, data } = await fetchAuthJson(
      `${cfg.url}/auth/v1/signup${query}`,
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
        if (!opts?.skipSaveSession) {
          saveCloudSession(session);
        }
        return { ok: true, session, status };
      }
      return { ok: false, status, reason: "confirmation_required" };
    }
    // If user already exists in Supabase Auth, seamlessly sign in instead
    // (unless skipSaveSession is set, e.g. Central Admin creating another user)
    if (status === 422 || data.error_code === "user_already_exists") {
      if (opts?.skipSaveSession) {
        return { ok: false, status, reason: "user_already_exists" };
      }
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

export type CloudProfileRole = "admin" | "head_teacher" | "teacher" | "viewer";

export interface CloudProfileRecord {
  readonly id: string;
  readonly school_id: string;
  readonly email: string;
  readonly full_name: string;
  readonly role: CloudProfileRole;
  readonly approved: boolean;
  readonly assigned_class_ids: number[];
  readonly custom_privileges?: AccessPrivilege[] | null | undefined;
  readonly created_at?: string | undefined;
  readonly updated_at?: string | undefined;
  readonly version?: number | undefined;
}

function normalizeCloudRole(raw: unknown): CloudProfileRole {
  if (raw === "admin") return "admin";
  if (raw === "head_teacher" || raw === "headteacher") return "head_teacher";
  if (raw === "viewer") return "viewer";
  return "teacher";
}

function parseCloudProfileRow(
  row: Record<string, unknown>,
  fallback?: { readonly id?: string; readonly email?: string },
): CloudProfileRecord | null {
  const id =
    typeof row.id === "string" && row.id.trim()
      ? row.id.trim()
      : (fallback?.id ?? "");
  const emailRaw =
    typeof row.email === "string" && row.email.trim()
      ? row.email.trim().toLowerCase()
      : (fallback?.email?.trim().toLowerCase() ?? "");
  if (!id || !emailRaw || !emailRaw.includes("@")) return null;
  const schoolId =
    typeof row.school_id === "string" && row.school_id.trim()
      ? row.school_id.trim()
      : "school";
  const fullName =
    typeof row.full_name === "string" && row.full_name.trim()
      ? row.full_name.trim()
      : emailRaw.split("@")[0] || "শিক্ষক";
  const assigned = Array.isArray(row.assigned_class_ids)
    ? row.assigned_class_ids.filter(
        (n): n is number => typeof n === "number" && Number.isInteger(n),
      )
    : [];
  const rawPrivs = row.custom_privileges;
  const parsedPrivs: AccessPrivilege[] | null | undefined =
    rawPrivs === null
      ? null
      : Array.isArray(rawPrivs)
        ? rawPrivs.filter((item): item is AccessPrivilege =>
            VALID_ACCESS_PRIVILEGES.has(item as AccessPrivilege),
          )
        : undefined;
  return {
    id,
    school_id: schoolId,
    email: emailRaw,
    full_name: fullName,
    role: normalizeCloudRole(row.role),
    approved: row.approved === true,
    assigned_class_ids: assigned,
    ...(parsedPrivs !== undefined ? { custom_privileges: parsedPrivs } : {}),
    ...(typeof row.created_at === "string"
      ? { created_at: row.created_at }
      : {}),
    ...(typeof row.updated_at === "string"
      ? { updated_at: row.updated_at }
      : {}),
    ...(typeof row.version === "number" && Number.isFinite(row.version)
      ? { version: row.version }
      : {}),
  };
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
    const baseSelect =
      "id,school_id,email,full_name,role,approved,assigned_class_ids,created_at,updated_at,version";
    const fullUrl = `${cfg.url}/rest/v1/profiles?id=eq.${encodeURIComponent(session.userId)}&select=${baseSelect},custom_privileges`;
    let res = await fetchImpl(fullUrl, {
      method: "GET",
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${session.accessToken}`,
        Accept: "application/json",
      },
      signal: controller.signal,
    });
    if (res.status === 400) {
      const legacyUrl = `${cfg.url}/rest/v1/profiles?id=eq.${encodeURIComponent(session.userId)}&select=${baseSelect}`;
      res = await fetchImpl(legacyUrl, {
        method: "GET",
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${session.accessToken}`,
          Accept: "application/json",
        },
        signal: controller.signal,
      });
    }
    if (!res.ok) return null;
    const rows = (await res.json()) as unknown;
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return parseCloudProfileRow(rows[0] as Record<string, unknown>, {
      id: session.userId,
      email: session.email,
    });
  } catch (err) {
    reportError(err, "supabaseAuth.fetchProfile");
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchSchoolCloudProfiles(
  schoolId: string,
  opts?: {
    readonly config?: SupabaseAuthConfig | null;
    readonly fetchImpl?: typeof fetch;
  },
): Promise<{
  readonly ok: boolean;
  readonly profiles: CloudProfileRecord[];
  readonly reason?: string;
}> {
  const trimmedSchool = schoolId.trim();
  if (!trimmedSchool || trimmedSchool === "__central__") {
    return { ok: false, profiles: [], reason: "invalid_school_scope" };
  }
  const cfg =
    opts?.config !== undefined ? opts.config : getSupabaseAuthConfig();
  if (!cfg) return { ok: false, profiles: [], reason: "unconfigured" };
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { ok: false, profiles: [], reason: "offline" };
  }
  const token = await getValidCloudAccessToken({
    config: cfg,
    ...(opts?.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
  });
  if (!token) return { ok: false, profiles: [], reason: "no_cloud_session" };

  const fetchImpl = opts?.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
  try {
    const baseSelect =
      "id,school_id,email,full_name,role,approved,assigned_class_ids,created_at,updated_at,version";
    const fullUrl = `${cfg.url}/rest/v1/profiles?school_id=eq.${encodeURIComponent(trimmedSchool)}&select=${baseSelect},custom_privileges&order=full_name.asc`;
    let res = await fetchImpl(fullUrl, {
      method: "GET",
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      signal: controller.signal,
    });
    if (res.status === 400) {
      const legacyUrl = `${cfg.url}/rest/v1/profiles?school_id=eq.${encodeURIComponent(trimmedSchool)}&select=${baseSelect}&order=full_name.asc`;
      res = await fetchImpl(legacyUrl, {
        method: "GET",
        headers: {
          apikey: cfg.anonKey,
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        signal: controller.signal,
      });
    }
    if (!res.ok) {
      return { ok: false, profiles: [], reason: `HTTP_${res.status}` };
    }
    const rows = (await res.json()) as unknown;
    if (!Array.isArray(rows)) {
      return { ok: false, profiles: [], reason: "invalid_payload" };
    }
    const profiles: CloudProfileRecord[] = [];
    for (const raw of rows) {
      if (!raw || typeof raw !== "object") continue;
      const parsed = parseCloudProfileRow(raw as Record<string, unknown>);
      if (parsed && parsed.school_id === trimmedSchool) {
        profiles.push(parsed);
      }
    }
    return { ok: true, profiles };
  } catch (err) {
    reportError(err, "supabaseAuth.fetchSchoolCloudProfiles");
    return { ok: false, profiles: [], reason: "network_error" };
  } finally {
    clearTimeout(timer);
  }
}

export async function updateSchoolCloudProfile(
  schoolId: string,
  userId: string,
  patch: {
    readonly full_name?: string | undefined;
    readonly role?: CloudProfileRole | undefined;
    readonly approved?: boolean | undefined;
    readonly assigned_class_ids?: number[] | undefined;
    readonly custom_privileges?: AccessPrivilege[] | null | undefined;
  },
  opts?: {
    readonly config?: SupabaseAuthConfig | null;
    readonly fetchImpl?: typeof fetch;
  },
): Promise<{ readonly ok: boolean; readonly reason?: string }> {
  const trimmedSchool = schoolId.trim();
  if (!trimmedSchool || trimmedSchool === "__central__" || !userId.trim()) {
    return { ok: false, reason: "invalid_args" };
  }
  const cfg =
    opts?.config !== undefined ? opts.config : getSupabaseAuthConfig();
  if (!cfg) return { ok: false, reason: "unconfigured" };
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { ok: false, reason: "offline" };
  }
  const token = await getValidCloudAccessToken({
    config: cfg,
    ...(opts?.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
  });
  if (!token) return { ok: false, reason: "no_cloud_session" };

  const body: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (patch.full_name !== undefined) body.full_name = patch.full_name;
  if (patch.role !== undefined) body.role = patch.role;
  if (patch.approved !== undefined) body.approved = patch.approved;
  if (patch.assigned_class_ids !== undefined) {
    body.assigned_class_ids = patch.assigned_class_ids;
  }
  if (patch.custom_privileges !== undefined) {
    body.custom_privileges = patch.custom_privileges;
  }

  const fetchImpl = opts?.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
  try {
    const url = `${cfg.url}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&school_id=eq.${encodeURIComponent(trimmedSchool)}`;
    let res = await fetchImpl(url, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        apikey: cfg.anonKey,
        Authorization: `Bearer ${token}`,
        Prefer: "return=minimal",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (res.status === 400 && "custom_privileges" in body) {
      const legacyBody = { ...body };
      delete legacyBody.custom_privileges;
      res = await fetchImpl(url, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          apikey: cfg.anonKey,
          Authorization: `Bearer ${token}`,
          Prefer: "return=minimal",
        },
        body: JSON.stringify(legacyBody),
        signal: controller.signal,
      });
    }
    if (!res.ok) return { ok: false, reason: `HTTP_${res.status}` };
    return { ok: true };
  } catch (err) {
    reportError(err, "supabaseAuth.updateSchoolCloudProfile");
    return { ok: false, reason: "network_error" };
  } finally {
    clearTimeout(timer);
  }
}

export async function deleteSchoolCloudProfile(
  schoolId: string,
  userId: string,
  opts?: {
    readonly config?: SupabaseAuthConfig | null;
    readonly fetchImpl?: typeof fetch;
  },
): Promise<{ readonly ok: boolean; readonly reason?: string }> {
  const trimmedSchool = schoolId.trim();
  if (!trimmedSchool || trimmedSchool === "__central__" || !userId.trim()) {
    return { ok: false, reason: "invalid_args" };
  }
  const cfg =
    opts?.config !== undefined ? opts.config : getSupabaseAuthConfig();
  if (!cfg) return { ok: false, reason: "unconfigured" };
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { ok: false, reason: "offline" };
  }
  const token = await getValidCloudAccessToken({
    config: cfg,
    ...(opts?.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
  });
  if (!token) return { ok: false, reason: "no_cloud_session" };

  const fetchImpl = opts?.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
  try {
    const url = `${cfg.url}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&school_id=eq.${encodeURIComponent(trimmedSchool)}`;
    const res = await fetchImpl(url, {
      method: "DELETE",
      headers: {
        apikey: cfg.anonKey,
        Authorization: `Bearer ${token}`,
        Prefer: "return=minimal",
      },
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, reason: `HTTP_${res.status}` };
    return { ok: true };
  } catch (err) {
    reportError(err, "supabaseAuth.deleteSchoolCloudProfile");
    return { ok: false, reason: "network_error" };
  } finally {
    clearTimeout(timer);
  }
}

export type AdminUserSyncRequest =
  | {
      readonly action: "create";
      readonly schoolId: string;
      readonly email: string;
      readonly fullName: string;
      readonly password: string;
      readonly role: CloudProfileRole;
      readonly approved?: boolean | undefined;
      readonly assignedClassIds?: number[] | undefined;
      readonly customPrivileges?: AccessPrivilege[] | null | undefined;
    }
  | {
      readonly action: "update";
      readonly userId: string;
      readonly schoolId?: string | undefined;
      readonly email?: string | undefined;
      readonly fullName?: string | undefined;
      readonly password?: string | undefined;
      readonly role?: CloudProfileRole | undefined;
      readonly approved?: boolean | undefined;
      readonly assignedClassIds?: number[] | undefined;
      readonly customPrivileges?: AccessPrivilege[] | null | undefined;
    }
  | {
      readonly action: "delete";
      readonly userId: string;
    };

export interface AdminUserSyncResult {
  readonly ok: boolean;
  readonly profile?: CloudProfileRecord | undefined;
  readonly deletedId?: string | undefined;
  readonly status?: number | undefined;
  readonly reason?: string | undefined;
  readonly error?: string | undefined;
}

/**
 * Invokes the `admin-user-sync` Supabase Edge Function to securely create,
 * update (including password/email/custom_privileges), or delete users in both
 * Supabase `auth.users` and `public.profiles`.
 * Strictly authorized server-side by caller JWT (School Admin scoped to own
 * `school_id`, or Central System Admin across all schools).
 */
export async function invokeAdminUserSync(
  payload: AdminUserSyncRequest,
  opts?: {
    readonly config?: SupabaseAuthConfig | null;
    readonly fetchImpl?: typeof fetch;
  },
): Promise<AdminUserSyncResult> {
  const cfg =
    opts?.config !== undefined ? opts.config : getSupabaseAuthConfig();
  if (!cfg) return { ok: false, reason: "unconfigured" };
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { ok: false, reason: "offline" };
  }
  const token = await getValidCloudAccessToken({
    config: cfg,
    ...(opts?.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
  });
  if (!token) return { ok: false, reason: "no_cloud_session" };

  const fetchImpl = opts?.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
  try {
    const url = `${cfg.url}/functions/v1/admin-user-sync`;
    const res = await fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        apikey: cfg.anonKey,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const text = await res.text().catch(() => "");
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : null;
    } catch {
      parsed = null;
    }
    if (!res.ok || parsed?.ok === false) {
      const errMsg =
        (typeof parsed?.error === "string" && parsed.error) ||
        (typeof parsed?.message === "string" && parsed.message) ||
        `HTTP_${res.status}`;
      return {
        ok: false,
        status: res.status,
        reason:
          res.status === 404 ? "function_not_deployed" : `HTTP_${res.status}`,
        error: errMsg,
      };
    }
    const rawProfile =
      parsed?.profile && typeof parsed.profile === "object"
        ? parseCloudProfileRow(parsed.profile as Record<string, unknown>)
        : null;
    return {
      ok: true,
      ...(rawProfile ? { profile: rawProfile } : {}),
      ...(typeof parsed?.deletedId === "string"
        ? { deletedId: parsed.deletedId }
        : {}),
    };
  } catch (err) {
    reportError(err, "supabaseAuth.invokeAdminUserSync");
    return { ok: false, reason: "network_error" };
  } finally {
    clearTimeout(timer);
  }
}

export async function requestSupabasePasswordReset(
  email: string,
  redirectTo?: string,
  opts?: {
    readonly config?: SupabaseAuthConfig | null;
    readonly fetchImpl?: typeof fetch;
  },
): Promise<{ readonly ok: boolean; readonly reason?: string }> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes("@")) {
    return { ok: false, reason: "invalid_email" };
  }
  const cfg =
    opts?.config !== undefined ? opts.config : getSupabaseAuthConfig();
  if (!cfg) return { ok: false, reason: "unconfigured" };
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return { ok: false, reason: "offline" };
  }
  try {
    const query = redirectTo
      ? `?redirect_to=${encodeURIComponent(redirectTo)}`
      : "";
    const { status } = await fetchAuthJson(
      `${cfg.url}/auth/v1/recover${query}`,
      cfg.anonKey,
      { email: normalizedEmail },
      undefined,
      opts?.fetchImpl,
    );
    if (status >= 200 && status < 300) {
      return { ok: true };
    }
    return { ok: false, reason: `HTTP_${status}` };
  } catch (err) {
    reportError(err, "supabaseAuth.requestPasswordReset");
    return { ok: false, reason: "network_error" };
  }
}

export async function updateSupabasePassword(
  accessToken: string,
  newPassword: string,
  opts?: {
    readonly config?: SupabaseAuthConfig | null;
    readonly fetchImpl?: typeof fetch;
  },
): Promise<{ readonly ok: boolean; readonly reason?: string }> {
  if (!accessToken.trim() || newPassword.length < 8) {
    return { ok: false, reason: "invalid_args" };
  }
  const cfg =
    opts?.config !== undefined ? opts.config : getSupabaseAuthConfig();
  if (!cfg) return { ok: false, reason: "unconfigured" };
  const fetchImpl = opts?.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(`${cfg.url}/auth/v1/user`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        apikey: cfg.anonKey,
        Authorization: `Bearer ${accessToken.trim()}`,
      },
      body: JSON.stringify({ password: newPassword }),
      signal: controller.signal,
    });
    if (res.ok) return { ok: true };
    return { ok: false, reason: `HTTP_${res.status}` };
  } catch (err) {
    reportError(err, "supabaseAuth.updatePassword");
    return { ok: false, reason: "network_error" };
  } finally {
    clearTimeout(timer);
  }
}

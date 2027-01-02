// Supabase Edge Function: admin-user-sync
// Securely provisions, updates (including password/email/privileges), and deletes
// Supabase Auth users + `public.profiles` rows for:
//   - Central System Admin (`yusufdupsc1@gmail.com`): full control across all schools
//   - School Admin (`role = 'admin'` & `approved = true`): strictly scoped to own `school_id`
//
// Zero external dependencies (pure Web Fetch API against Supabase GoTrue Admin & PostgREST)
// for instant cold starts and clean deployment via `supabase functions deploy admin-user-sync`.

const PRIMARY_MASTER_ADMIN_EMAIL = "yusufdupsc1@gmail.com";

const VALID_ROLES = new Set(["admin", "head_teacher", "teacher", "viewer"]);

const VALID_PRIVILEGES = new Set([
  "students_manage",
  "marks_edit",
  "attendance_edit",
  "fln_edit",
  "mtr_edit",
  "reports_print",
  "import_export",
  "settings_edit",
  "users_manage",
  "audit_view",
]);

const DEFAULT_ALLOWED_ORIGINS = [
  "https://bdgps.vercel.app",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
];

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
};

const MAX_BODY_BYTES = 64 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 25;
const rateLimitBuckets = new Map<string, number[]>();
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function resolveAllowedOrigin(origin: string | null): string {
  if (!origin) return DEFAULT_ALLOWED_ORIGINS[0];
  const extra = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const allowlist = new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]);
  if (allowlist.has(origin)) return origin;
  if (/^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin)) return origin;
  if (/^http:\/\/(localhost|127\.0\.0\.1):\d{2,5}$/i.test(origin)) return origin;
  return DEFAULT_ALLOWED_ORIGINS[0];
}

function buildCorsHeaders(origin: string | null): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": resolveAllowedOrigin(origin),
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
    ...SECURITY_HEADERS,
  };
}

function checkRateLimit(key: string, nowMs = Date.now()): { allowed: boolean; retryAfterSec: number } {
  const cutoff = nowMs - RATE_LIMIT_WINDOW_MS;
  const existing = (rateLimitBuckets.get(key) ?? []).filter((t) => t > cutoff);
  if (existing.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = existing[0] ?? nowMs;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - nowMs) / 1000));
    rateLimitBuckets.set(key, existing);
    return { allowed: false, retryAfterSec };
  }
  existing.push(nowMs);
  rateLimitBuckets.set(key, existing);
  if (rateLimitBuckets.size > 500) {
    for (const [k, list] of rateLimitBuckets.entries()) {
      if (list.every((t) => t <= cutoff)) rateLimitBuckets.delete(k);
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

function hasPrototypePollution(value: unknown, depth = 10): boolean {
  if (depth < 0 || value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some((v) => hasPrototypePollution(v, depth - 1));
  for (const k of Object.keys(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(k)) return true;
    if (hasPrototypePollution((value as Record<string, unknown>)[k], depth - 1)) return true;
  }
  return false;
}

let activeRequestOrigin: string | null = null;

function jsonResponse(
  payload: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...buildCorsHeaders(activeRequestOrigin),
      "Content-Type": "application/json; charset=utf-8",
      ...(extraHeaders ?? {}),
    },
  });
}

function normalizeEmail(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

function sanitizeClasses(raw: unknown, role: string): number[] {
  if (role === "admin" || role === "head_teacher" || role === "viewer") {
    return [1, 2, 3, 4, 5];
  }
  if (raw === "all") return [1, 2, 3, 4, 5];
  if (!Array.isArray(raw)) return [];
  const unique = new Set<number>();
  for (const item of raw) {
    if (typeof item === "number" && Number.isInteger(item) && item >= 1 && item <= 5) {
      unique.add(item);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

function sanitizePrivileges(raw: unknown): string[] | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null) return null;
  if (!Array.isArray(raw)) return undefined;
  const deduped: string[] = [];
  for (const item of raw) {
    if (typeof item === "string" && VALID_PRIVILEGES.has(item) && !deduped.includes(item)) {
      deduped.push(item);
    }
  }
  return deduped;
}

interface ProfileRow {
  id: string;
  school_id: string;
  email: string;
  full_name: string;
  role: string;
  approved: boolean;
  assigned_class_ids: number[];
  custom_privileges?: string[] | null;
  created_at?: string;
  updated_at?: string;
  version?: number;
}

async function serviceRest(
  supabaseUrl: string,
  serviceKey: string,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  return fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init.headers ?? {}),
    },
  });
}

async function serviceAuthAdmin(
  supabaseUrl: string,
  serviceKey: string,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  return fetch(`${supabaseUrl}/auth/v1/admin/${path}`, {
    ...init,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init.headers ?? {}),
    },
  });
}

async function getProfileById(
  supabaseUrl: string,
  serviceKey: string,
  userId: string,
): Promise<ProfileRow | null> {
  const res = await serviceRest(
    supabaseUrl,
    serviceKey,
    `profiles?id=eq.${encodeURIComponent(userId)}&select=*&limit=1`,
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as ProfileRow[];
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function getProfileByEmail(
  supabaseUrl: string,
  serviceKey: string,
  email: string,
): Promise<ProfileRow | null> {
  const res = await serviceRest(
    supabaseUrl,
    serviceKey,
    `profiles?email=eq.${encodeURIComponent(email)}&select=*&limit=1`,
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as ProfileRow[];
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function findAuthUserIdByEmail(
  supabaseUrl: string,
  serviceKey: string,
  email: string,
): Promise<string | null> {
  const profile = await getProfileByEmail(supabaseUrl, serviceKey, email);
  if (profile?.id) return profile.id;

  const res = await serviceAuthAdmin(
    supabaseUrl,
    serviceKey,
    `users?page=1&per_page=1000`,
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    users?: Array<{ id?: string; email?: string }>;
  };
  const match = (data.users ?? []).find(
    (u) => normalizeEmail(u.email) === email,
  );
  return match?.id ?? null;
}

Deno.serve(async (req: Request): Promise<Response> => {
  activeRequestOrigin = req.headers.get("Origin");
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildCorsHeaders(activeRequestOrigin) });
  }
  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  // Sliding-window rate limit per client IP before auth/DB fan-out
  const clientIp =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("cf-connecting-ip") ||
    "unknown";
  const rl = checkRateLimit(`ip:${clientIp}`);
  if (!rl.allowed) {
    return jsonResponse(
      { ok: false, code: "RATE_LIMITED", error: "অতিরিক্ত অনুরোধ পাঠানো হয়েছে। অনুগ্রহ করে কিছুক্ষণ পর চেষ্টা করুন।" },
      429,
      { "Retry-After": String(rl.retryAfterSec) },
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.replace(/\/+$/, "") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? serviceKey;
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse(
      { ok: false, error: "Server configuration missing" },
      500,
    );
  }

  // 1. Verify caller JWT
  const authHeader = req.headers.get("Authorization") ?? "";
  const jwt = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!jwt) {
    return jsonResponse({ ok: false, error: "Missing authorization token" }, 401);
  }

  const callerRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    method: "GET",
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${jwt}`,
    },
  });
  if (!callerRes.ok) {
    return jsonResponse({ ok: false, error: "Invalid or expired session" }, 401);
  }
  const callerAuth = (await callerRes.json()) as {
    id?: string;
    email?: string;
  };
  const callerId = callerAuth.id ?? "";
  const callerEmail = normalizeEmail(callerAuth.email);
  if (!callerId || !callerEmail) {
    return jsonResponse({ ok: false, error: "Invalid caller identity" }, 401);
  }

  // 2. Verify caller authorization (Master Admin OR approved School Admin)
  const isMasterAdmin = callerEmail === PRIMARY_MASTER_ADMIN_EMAIL;
  const callerProfile = await getProfileById(supabaseUrl, serviceKey, callerId);
  const isSchoolAdmin =
    !isMasterAdmin &&
    callerProfile !== null &&
    callerProfile.role === "admin" &&
    callerProfile.approved === true &&
    Boolean(callerProfile.school_id) &&
    callerProfile.school_id !== "__central__";

  if (!isMasterAdmin && !isSchoolAdmin) {
    return jsonResponse(
      {
        ok: false,
        error: "Forbidden: Admin privileges required",
      },
      403,
    );
  }

  // Enforce school-level cloud sync approval for School Admins (Central Admin bypasses)
  if (isSchoolAdmin && callerProfile?.school_id) {
    const schoolCheckRes = await fetch(
      `${supabaseUrl}/rest/v1/schools?id=eq.${encodeURIComponent(callerProfile.school_id)}&select=id,is_suspended,cloud_sync_approved&limit=1`,
      {
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          Accept: "application/json",
        },
      },
    );
    if (schoolCheckRes.ok) {
      const schoolRows = (await schoolCheckRes.json()) as Array<{
        id: string;
        is_suspended?: boolean;
        cloud_sync_approved?: boolean;
      }>;
      const schoolRow = schoolRows[0];
      if (
        !schoolRow ||
        schoolRow.is_suspended === true ||
        schoolRow.cloud_sync_approved !== true
      ) {
        return jsonResponse(
          {
            ok: false,
            code: "SCHOOL_SYNC_NOT_APPROVED",
            error:
              "বিদ্যালয়ের ক্লাউড সিঙ্ক এখনো সেন্ট্রাল অ্যাডমিন কর্তৃক অনুমোদিত হয়নি।",
          },
          403,
        );
      }
    }
  }

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return jsonResponse({ ok: false, error: "Payload too large" }, 413);
  }

  let body: Record<string, unknown>;
  try {
    const rawText = await req.text();
    if (new TextEncoder().encode(rawText).length > MAX_BODY_BYTES) {
      return jsonResponse({ ok: false, error: "Payload too large" }, 413);
    }
    const parsed = JSON.parse(rawText) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonResponse({ ok: false, error: "Invalid JSON object body" }, 400);
    }
    if (hasPrototypePollution(parsed)) {
      return jsonResponse({ ok: false, error: "Unsafe payload keys rejected" }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON body" }, 400);
  }

  const action = typeof body.action === "string" ? body.action.trim() : "";

  // ── ACTION: CREATE / PROVISION ──────────────────────────────────────────────
  if (action === "create") {
    const email = normalizeEmail(body.email);
    const fullName =
      typeof body.fullName === "string" ? body.fullName.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const role =
      typeof body.role === "string" && VALID_ROLES.has(body.role)
        ? body.role
        : "teacher";
    const requestedSchoolId =
      typeof body.schoolId === "string" ? body.schoolId.trim() : "";
    const targetSchoolId = isMasterAdmin
      ? requestedSchoolId
      : (callerProfile?.school_id ?? "");

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ ok: false, error: "সঠিক ইমেইল ঠিকানা দিন" }, 400);
    }
    if (email === PRIMARY_MASTER_ADMIN_EMAIL) {
      return jsonResponse(
        { ok: false, error: "মাস্টার অ্যাডমিন ইমেইল ব্যবহার করা যাবে না" },
        403,
      );
    }
    if (!fullName) {
      return jsonResponse({ ok: false, error: "ব্যবহারকারীর নাম আবশ্যক" }, 400);
    }
    if (!targetSchoolId || targetSchoolId === "__central__") {
      return jsonResponse({ ok: false, error: "সঠিক বিদ্যালয় নির্বাচন করুন" }, 400);
    }
    if (!isMasterAdmin && requestedSchoolId && requestedSchoolId !== targetSchoolId) {
      return jsonResponse(
        { ok: false, error: "অন্য বিদ্যালয়ে ব্যবহারকারী তৈরি করা অনুমোদিত নয়" },
        403,
      );
    }

    const approved = typeof body.approved === "boolean" ? body.approved : true;
    const assignedClassIds = sanitizeClasses(body.assignedClassIds, role);
    const customPrivileges = sanitizePrivileges(body.customPrivileges);

    let authUserId: string | null = null;
    const existingProfile = await getProfileByEmail(supabaseUrl, serviceKey, email);

    if (existingProfile) {
      // Prevent cross-school hijacking by a School Admin
      if (!isMasterAdmin && existingProfile.school_id !== targetSchoolId) {
        return jsonResponse(
          {
            ok: false,
            error: "এই ইমেইলটি ইতিমধ্যে অন্য একটি বিদ্যালয়ে নিবন্ধিত",
          },
          409,
        );
      }
      authUserId = existingProfile.id;
      if (password && password.length >= 8) {
        await serviceAuthAdmin(
          supabaseUrl,
          serviceKey,
          `users/${encodeURIComponent(authUserId)}`,
          {
            method: "PUT",
            body: JSON.stringify({
              password,
              email_confirm: true,
              user_metadata: {
                full_name: fullName,
                school_id: targetSchoolId,
              },
            }),
          },
        );
      }
    } else {
      if (!password || password.length < 8) {
        return jsonResponse(
          { ok: false, error: "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে" },
          400,
        );
      }

      const createRes = await serviceAuthAdmin(supabaseUrl, serviceKey, "users", {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
          email_confirm: true,
          user_metadata: {
            full_name: fullName,
            school_id: targetSchoolId,
          },
        }),
      });

      if (createRes.ok) {
        const created = (await createRes.json()) as { id?: string };
        authUserId = created.id ?? null;
      } else {
        // Handle case where auth.users row exists without public.profiles row
        const existingId = await findAuthUserIdByEmail(
          supabaseUrl,
          serviceKey,
          email,
        );
        if (!existingId) {
          const errText = await createRes.text().catch(() => "");
          return jsonResponse(
            {
              ok: false,
              error: errText || "ক্লাউড অ্যাকাউন্ট তৈরি করা যায়নি",
            },
            createRes.status || 400,
          );
        }
        authUserId = existingId;
        await serviceAuthAdmin(
          supabaseUrl,
          serviceKey,
          `users/${encodeURIComponent(authUserId)}`,
          {
            method: "PUT",
            body: JSON.stringify({
              password,
              email_confirm: true,
              user_metadata: {
                full_name: fullName,
                school_id: targetSchoolId,
              },
            }),
          },
        );
      }
    }

    if (!authUserId) {
      return jsonResponse(
        { ok: false, error: "ব্যবহারকারীর ক্লাউড আইডি পাওয়া যায়নি" },
        500,
      );
    }

    const nowIso = new Date().toISOString();
    const profilePayload: Record<string, unknown> = {
      id: authUserId,
      school_id: targetSchoolId,
      email,
      full_name: fullName,
      role,
      approved,
      assigned_class_ids: assignedClassIds,
      updated_at: nowIso,
    };
    if (customPrivileges !== undefined) {
      profilePayload.custom_privileges = customPrivileges;
    }

    const upsertRes = await serviceRest(
      supabaseUrl,
      serviceKey,
      "profiles?on_conflict=id",
      {
        method: "POST",
        headers: {
          Prefer: "resolution=merge-duplicates,return=representation",
        },
        body: JSON.stringify(profilePayload),
      },
    );

    if (!upsertRes.ok) {
      const errText = await upsertRes.text().catch(() => "");
      return jsonResponse(
        {
          ok: false,
          error: errText || "ক্লাউড প্রোফাইল সংরক্ষণ ব্যর্থ হয়েছে",
        },
        upsertRes.status || 500,
      );
    }

    const savedRows = (await upsertRes.json()) as ProfileRow[];
    const savedProfile = Array.isArray(savedRows) ? savedRows[0] : null;
    return jsonResponse({ ok: true, profile: savedProfile });
  }

  // ── ACTION: UPDATE ──────────────────────────────────────────────────────────
  if (action === "update") {
    const userId = typeof body.userId === "string" ? body.userId.trim() : "";
    if (!userId) {
      return jsonResponse({ ok: false, error: "userId আবশ্যক" }, 400);
    }

    const target = await getProfileById(supabaseUrl, serviceKey, userId);
    if (!target) {
      return jsonResponse({ ok: false, error: "ব্যবহারকারী পাওয়া যায়নি" }, 404);
    }

    const isTargetMaster =
      normalizeEmail(target.email) === PRIMARY_MASTER_ADMIN_EMAIL;
    if (isTargetMaster && !isMasterAdmin) {
      return jsonResponse(
        { ok: false, error: "সেন্ট্রাল অ্যাডমিন পরিবর্তন অনুমোদিত নয়" },
        403,
      );
    }
    if (!isMasterAdmin && target.school_id !== callerProfile?.school_id) {
      return jsonResponse(
        { ok: false, error: "অন্য বিদ্যালয়ের ব্যবহারকারী সম্পাদনা অনুমোদিত নয়" },
        403,
      );
    }

    const nextFullName =
      typeof body.fullName === "string" && body.fullName.trim()
        ? body.fullName.trim()
        : target.full_name;
    const nextEmail =
      typeof body.email === "string" && body.email.trim()
        ? normalizeEmail(body.email)
        : normalizeEmail(target.email);
    const nextRole =
      typeof body.role === "string" && VALID_ROLES.has(body.role)
        ? body.role
        : target.role;
    const nextApproved =
      typeof body.approved === "boolean" ? body.approved : target.approved;
    const nextSchoolId =
      isMasterAdmin &&
      typeof body.schoolId === "string" &&
      body.schoolId.trim() &&
      body.schoolId.trim() !== "__central__"
        ? body.schoolId.trim()
        : target.school_id;
    const nextAssignedClasses =
      body.assignedClassIds !== undefined
        ? sanitizeClasses(body.assignedClassIds, nextRole)
        : target.assigned_class_ids;
    const nextCustomPrivileges = sanitizePrivileges(body.customPrivileges);
    const nextPassword = typeof body.password === "string" ? body.password : "";

    if (nextPassword && nextPassword.length < 8) {
      return jsonResponse(
        { ok: false, error: "নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে" },
        400,
      );
    }

    if (
      isTargetMaster &&
      (nextRole !== "admin" || !nextApproved || nextSchoolId !== target.school_id)
    ) {
      return jsonResponse(
        { ok: false, error: "সেন্ট্রাল অ্যাডমিনের ভূমিকা বা স্ট্যাটাস পরিবর্তন করা যাবে না" },
        403,
      );
    }

    // Update Supabase Auth if password, email, approval, or name changed.
    // Always confirm email whenever an admin approves the account or resets password
    // so the user can immediately sign in on any new device.
    const authPatch: Record<string, unknown> = {};
    if (nextPassword) {
      authPatch.password = nextPassword;
      authPatch.email_confirm = true;
    }
    if (nextApproved) {
      authPatch.email_confirm = true;
    }
    if (nextEmail !== normalizeEmail(target.email)) {
      authPatch.email = nextEmail;
      authPatch.email_confirm = true;
    }
    if (nextFullName !== target.full_name || nextSchoolId !== target.school_id) {
      authPatch.user_metadata = {
        full_name: nextFullName,
        school_id: nextSchoolId,
      };
    }
    if (Object.keys(authPatch).length > 0) {
      const authUpdateRes = await serviceAuthAdmin(
        supabaseUrl,
        serviceKey,
        `users/${encodeURIComponent(userId)}`,
        {
          method: "PUT",
          body: JSON.stringify(authPatch),
        },
      );
      if (!authUpdateRes.ok) {
        const errText = await authUpdateRes.text().catch(() => "");
        return jsonResponse(
          { ok: false, error: errText || "অথেনটিকেশন আপডেট ব্যর্থ হয়েছে" },
          authUpdateRes.status || 400,
        );
      }
    }

    const profilePatch: Record<string, unknown> = {
      school_id: nextSchoolId,
      email: nextEmail,
      full_name: nextFullName,
      role: nextRole,
      approved: nextApproved,
      assigned_class_ids: nextAssignedClasses,
      updated_at: new Date().toISOString(),
    };
    if (nextCustomPrivileges !== undefined) {
      profilePatch.custom_privileges = nextCustomPrivileges;
    }

    const patchRes = await serviceRest(
      supabaseUrl,
      serviceKey,
      `profiles?id=eq.${encodeURIComponent(userId)}`,
      {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(profilePatch),
      },
    );

    if (!patchRes.ok) {
      const errText = await patchRes.text().catch(() => "");
      return jsonResponse(
        { ok: false, error: errText || "প্রোফাইল আপডেট ব্যর্থ হয়েছে" },
        patchRes.status || 500,
      );
    }

    const updatedRows = (await patchRes.json()) as ProfileRow[];
    return jsonResponse({
      ok: true,
      profile: Array.isArray(updatedRows) ? updatedRows[0] : null,
    });
  }

  // ── ACTION: DELETE ──────────────────────────────────────────────────────────
  if (action === "delete") {
    const userId = typeof body.userId === "string" ? body.userId.trim() : "";
    if (!userId) {
      return jsonResponse({ ok: false, error: "userId আবশ্যক" }, 400);
    }
    if (userId === callerId) {
      return jsonResponse(
        { ok: false, error: "নিজের অ্যাকাউন্ট মুছে ফেলা যাবে না" },
        400,
      );
    }

    const target = await getProfileById(supabaseUrl, serviceKey, userId);
    if (!target) {
      return jsonResponse({ ok: false, error: "ব্যবহারকারী পাওয়া যায়নি" }, 404);
    }
    if (normalizeEmail(target.email) === PRIMARY_MASTER_ADMIN_EMAIL) {
      return jsonResponse(
        { ok: false, error: "সেন্ট্রাল অ্যাডমিন অ্যাকাউন্ট মুছে ফেলা যাবে না" },
        403,
      );
    }
    if (!isMasterAdmin && target.school_id !== callerProfile?.school_id) {
      return jsonResponse(
        { ok: false, error: "অন্য বিদ্যালয়ের ব্যবহারকারী মুছে ফেলা অনুমোদিত নয়" },
        403,
      );
    }

    // Delete from Supabase Auth (cascades to public.profiles)
    const delAuthRes = await serviceAuthAdmin(
      supabaseUrl,
      serviceKey,
      `users/${encodeURIComponent(userId)}`,
      { method: "DELETE" },
    );
    if (!delAuthRes.ok && delAuthRes.status !== 404) {
      const errText = await delAuthRes.text().catch(() => "");
      return jsonResponse(
        { ok: false, error: errText || "ক্লাউড অ্যাকাউন্ট ডিলিট ব্যর্থ হয়েছে" },
        delAuthRes.status || 500,
      );
    }

    // Ensure profile row is also removed even if auth row was already gone
    await serviceRest(
      supabaseUrl,
      serviceKey,
      `profiles?id=eq.${encodeURIComponent(userId)}`,
      { method: "DELETE" },
    );

    return jsonResponse({ ok: true, deletedId: userId });
  }

  return jsonResponse({ ok: false, error: `Unknown action: ${action}` }, 400);
});

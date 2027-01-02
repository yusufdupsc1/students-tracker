import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearCloudSession,
  getStoredCloudSession,
  getValidCloudAccessToken,
  hasStoredCloudSession,
  signInSupabase,
  signOutSupabase,
  signUpSupabase,
  subscribeCloudAuth,
  isSupabaseEnvConfigured,
} from "./supabaseAuth";

const TEST_CONFIG = {
  url: "https://testproj.supabase.co",
  anonKey: "anon-public-key",
} as const;

describe("supabaseAuth", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("signs in, stores validated cloud session, and returns cached access token while fresh", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: "jwt-access-1",
          refresh_token: "jwt-refresh-1",
          expires_in: 3600,
          user: { id: "u-cloud-1", email: "admin@school.edu.bd" },
        }),
        { status: 200 },
      ),
    );

    const res = await signInSupabase("admin@school.edu.bd", "secret123", {
      config: TEST_CONFIG,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(res.ok).toBe(true);
    expect(hasStoredCloudSession()).toBe(true);
    expect(getStoredCloudSession()?.userId).toBe("u-cloud-1");

    const token = await getValidCloudAccessToken({
      config: TEST_CONFIG,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(token).toBe("jwt-access-1");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("falls back to sign-in when sign-up returns 422 user_already_exists", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error_code: "user_already_exists" }), {
          status: 422,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: "jwt-existing",
            refresh_token: "ref-existing",
            expires_in: 3600,
            user: { id: "u-2", email: "head@school.edu.bd" },
          }),
          { status: 200 },
        ),
      );

    const res = await signUpSupabase(
      "head@school.edu.bd",
      "secret123",
      "প্রধান শিক্ষক",
      "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
      {
        config: TEST_CONFIG,
        fetchImpl: fetchMock as unknown as typeof fetch,
      },
    );

    expect(res.ok).toBe(true);
    expect(getStoredCloudSession()?.accessToken).toBe("jwt-existing");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("refreshes expiring JWT with single-flight dedup and clears session on 401 refresh failure", async () => {
    const now = 1_700_000_000_000;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: "jwt-expiring",
            refresh_token: "ref-1",
            expires_at: Math.floor((now + 10_000) / 1000),
            user: { id: "u-3", email: "t@school.edu.bd" },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: "jwt-refreshed",
            refresh_token: "ref-2",
            expires_in: 3600,
            user: { id: "u-3", email: "t@school.edu.bd" },
          }),
          { status: 200 },
        ),
      );

    await signInSupabase("t@school.edu.bd", "secret123", {
      config: TEST_CONFIG,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const [t1, t2] = await Promise.all([
      getValidCloudAccessToken({
        config: TEST_CONFIG,
        fetchImpl: fetchMock as unknown as typeof fetch,
        nowMs: () => now,
      }),
      getValidCloudAccessToken({
        config: TEST_CONFIG,
        fetchImpl: fetchMock as unknown as typeof fetch,
        nowMs: () => now,
      }),
    ]);

    expect(t1).toBe("jwt-refreshed");
    expect(t2).toBe("jwt-refreshed");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Force expiry + 401 refresh failure -> clears stored cloud session
    const failFetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({}), { status: 401 }));
    const failedToken = await getValidCloudAccessToken({
      config: TEST_CONFIG,
      fetchImpl: failFetch as unknown as typeof fetch,
      nowMs: () => now + 10_000_000,
    });
    expect(failedToken).toBeUndefined();
    expect(hasStoredCloudSession()).toBe(false);
  });

  it("clears cloud session on signOutSupabase", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: "jwt-out",
          refresh_token: "ref-out",
          expires_in: 3600,
          user: { id: "u-4", email: "out@school.edu.bd" },
        }),
        { status: 200 },
      ),
    );
    await signInSupabase("out@school.edu.bd", "secret123", {
      config: TEST_CONFIG,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(hasStoredCloudSession()).toBe(true);

    await signOutSupabase({
      config: TEST_CONFIG,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(hasStoredCloudSession()).toBe(false);
    clearCloudSession();
  });

  it("handles unconfigured env, invalid responses, network errors, and email-confirmation signups safely", async () => {
    expect(isSupabaseEnvConfigured()).toBe(false);
    expect(await getValidCloudAccessToken({ config: null })).toBeUndefined();

    const uncfgSignIn = await signInSupabase("a@b.com", "pw", { config: null });
    expect(uncfgSignIn.ok).toBe(false);

    const uncfgSignUp = await signUpSupabase(
      "a@b.com",
      "pw",
      "Name",
      "School",
      {
        config: null,
      },
    );
    expect(uncfgSignUp.ok).toBe(false);

    // Network failure on sign-in
    const netFail = vi.fn().mockRejectedValue(new Error("offline"));
    const netRes = await signInSupabase("a@b.com", "pw", {
      config: TEST_CONFIG,
      fetchImpl: netFail as unknown as typeof fetch,
    });
    expect(netRes.ok).toBe(false);
    expect(netRes.reason).toBe("network_error");

    // 400 error with msg on sign-in
    const badCreds = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ msg: "Invalid login credentials" }), {
        status: 400,
      }),
    );
    const badRes = await signInSupabase("a@b.com", "wrong", {
      config: TEST_CONFIG,
      fetchImpl: badCreds as unknown as typeof fetch,
    });
    expect(badRes.ok).toBe(false);
    expect(badRes.status).toBe(400);
    expect(badRes.reason).toBe("Invalid login credentials");

    // 200 with malformed payload on sign-in
    const badPayload = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ foo: "bar" }), { status: 200 }),
      );
    const malformedRes = await signInSupabase("a@b.com", "pw", {
      config: TEST_CONFIG,
      fetchImpl: badPayload as unknown as typeof fetch,
    });
    expect(malformedRes.ok).toBe(false);

    // Sign-up returning 200 with user only (email confirmation pending)
    const confirmPending = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ id: "u-pending", email: "p@school.edu.bd" }),
          { status: 200 },
        ),
      );
    const pendingRes = await signUpSupabase(
      "p@school.edu.bd",
      "pw1234",
      "Teacher",
      "School",
      {
        config: TEST_CONFIG,
        fetchImpl: confirmPending as unknown as typeof fetch,
      },
    );
    expect(pendingRes.ok).toBe(false);
    expect(pendingRes.status).toBe(200);

    // Sign-up returning 500 error
    const errSignUp = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "Server down" }), {
        status: 500,
      }),
    );
    const errSignUpRes = await signUpSupabase(
      "e@school.edu.bd",
      "pw1234",
      "Teacher",
      "School",
      {
        config: TEST_CONFIG,
        fetchImpl: errSignUp as unknown as typeof fetch,
      },
    );
    expect(errSignUpRes.ok).toBe(false);
    expect(errSignUpRes.status).toBe(500);

    // Network failure on sign-up
    const netSignUpRes = await signUpSupabase(
      "e@school.edu.bd",
      "pw1234",
      "Teacher",
      "School",
      {
        config: TEST_CONFIG,
        fetchImpl: netFail as unknown as typeof fetch,
      },
    );
    expect(netSignUpRes.ok).toBe(false);
  });

  it("notifies subscribeCloudAuth listeners and handles 500/network refresh errors without clearing session", async () => {
    const listener = vi.fn();
    const unsub = subscribeCloudAuth(listener);
    const now = 1_700_000_000_000;

    const okLogin = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          access_token: "jwt-1",
          refresh_token: "ref-1",
          expires_at: Math.floor((now + 5_000) / 1000),
          user: { id: "u-5", email: "s@school.edu.bd" },
        }),
        { status: 200 },
      ),
    );
    await signInSupabase("s@school.edu.bd", "secret123", {
      config: TEST_CONFIG,
      fetchImpl: okLogin as unknown as typeof fetch,
    });
    expect(listener).toHaveBeenCalledTimes(1);

    // Cross-tab storage event triggers listener
    window.dispatchEvent(
      new StorageEvent("storage", { key: "bejkhonda-cloud-auth" }),
    );
    expect(listener).toHaveBeenCalledTimes(2);

    // 503 on refresh preserves stored session so user isn't logged out on transient outage
    const transientFail = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({}), { status: 503 }));
    const tok503 = await getValidCloudAccessToken({
      config: TEST_CONFIG,
      fetchImpl: transientFail as unknown as typeof fetch,
      nowMs: () => now,
    });
    expect(tok503).toBeUndefined();
    expect(hasStoredCloudSession()).toBe(true);

    // Network error on refresh also preserves stored session
    const netFail = vi.fn().mockRejectedValue(new Error("timeout"));
    const tokNet = await getValidCloudAccessToken({
      config: TEST_CONFIG,
      fetchImpl: netFail as unknown as typeof fetch,
      nowMs: () => now,
    });
    expect(tokNet).toBeUndefined();
    expect(hasStoredCloudSession()).toBe(true);

    // Sign out with network failure still clears local cloud session
    await signOutSupabase({
      config: TEST_CONFIG,
      fetchImpl: netFail as unknown as typeof fetch,
    });
    expect(hasStoredCloudSession()).toBe(false);
    unsub();
  });

  it("includes /login?verified=1 redirect_to query param on signUpSupabase", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ id: "u-new" }), { status: 200 }),
      );
    await signUpSupabase(
      "Teacher@School.edu.bd",
      "secret123",
      "সহকারী শিক্ষক",
      "নতুন বিদ্যালয়",
      {
        config: TEST_CONFIG,
        fetchImpl: fetchMock as unknown as typeof fetch,
      },
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = String(fetchMock.mock.calls[0]?.[0] ?? "");
    expect(calledUrl).toContain("/auth/v1/signup?redirect_to=");
    const parsed = new URL(calledUrl);
    const redirectTo = parsed.searchParams.get("redirect_to") ?? "";
    expect(redirectTo).toContain(
      "/login?verified=1&email=teacher%40school.edu.bd",
    );
  });

  it("preserves existing cloud session when skipSaveSession is true on signUpSupabase", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: "master-jwt",
            refresh_token: "master-ref",
            expires_in: 3600,
            user: { id: "u-master", email: "master@portal.gov.bd" },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: "new-school-admin-jwt",
            refresh_token: "new-school-ref",
            expires_in: 3600,
            user: { id: "u-admin2", email: "admin2@school.edu.bd" },
          }),
          { status: 200 },
        ),
      );

    await signInSupabase("master@portal.gov.bd", "masterpass", {
      config: TEST_CONFIG,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(getStoredCloudSession()?.accessToken).toBe("master-jwt");

    const res = await signUpSupabase(
      "admin2@school.edu.bd",
      "secret123",
      "নতুন অ্যাডমিন",
      "দ্বিতীয় বিদ্যালয়",
      {
        config: TEST_CONFIG,
        fetchImpl: fetchMock as unknown as typeof fetch,
        schoolId: "sch-new02",
        schoolMode: "create",
        skipSaveSession: true,
      },
    );
    expect(res.ok).toBe(true);
    expect(getStoredCloudSession()?.accessToken).toBe("master-jwt");
  });
});

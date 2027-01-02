import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, type LocalUser } from "../db/schema";
import { deriveActorFromVerifiedUser } from "../auth/policy";
import * as supabaseAuth from "../lib/supabaseAuth";
import {
  fetchSchoolCloudProfiles,
  getSupabaseAuthConfig,
  invokeAdminUserSync,
  updateSchoolCloudProfile,
} from "../lib/supabaseAuth";
import { masterUpdateCloudUser } from "./masterAdminService";
import { provisionLocalUserToCloud } from "./userService";

type AuthCfg = NonNullable<ReturnType<typeof getSupabaseAuthConfig>>;

const TEST_CFG: AuthCfg = {
  url: "https://example.supabase.co",
  anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test-anon-key-placeholder",
};

function seedCloudSession(email = "admin@school.edu.bd") {
  localStorage.setItem(
    "bejkhonda-cloud-auth",
    JSON.stringify({
      accessToken: "jwt-valid-token",
      refreshToken: "refresh-token",
      expiresAtMs: Date.now() + 3600_000,
      userId: "11111111-1111-4111-8111-111111111111",
      email,
    }),
  );
}

describe("Cloud User Sync & Provisioning (v3.8.0)", () => {
  const originalOnLineDescriptor = Object.getOwnPropertyDescriptor(
    navigator,
    "onLine",
  );

  beforeEach(async () => {
    Object.defineProperty(navigator, "onLine", {
      value: true,
      configurable: true,
    });
    localStorage.clear();
    await db.users.clear();
  });

  afterEach(() => {
    if (originalOnLineDescriptor) {
      Object.defineProperty(navigator, "onLine", originalOnLineDescriptor);
    } else {
      delete (navigator as { onLine?: boolean }).onLine;
    }
    vi.restoreAllMocks();
  });

  it("parses custom_privileges from fetchSchoolCloudProfiles and strips unknown keys", async () => {
    seedCloudSession();
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("custom_privileges")) {
        return new Response(
          JSON.stringify([
            {
              id: "22222222-2222-4222-8222-222222222222",
              school_id: "school",
              email: "sanjidairin55@gmail.com",
              full_name: "সানজিদা আইরিন",
              role: "teacher",
              approved: true,
              assigned_class_ids: [1, 2],
              custom_privileges: [
                "students_manage",
                "marks_edit",
                "invalid_key",
              ],
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("[]", { status: 200 });
    });

    const res = await fetchSchoolCloudProfiles("school", {
      config: TEST_CFG,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(res.ok).toBe(true);
    expect(res.profiles).toHaveLength(1);
    expect(res.profiles[0]?.custom_privileges).toEqual([
      "students_manage",
      "marks_edit",
    ]);
    expect(calls[0]).toContain("custom_privileges");
  });

  it("retries updateSchoolCloudProfile without custom_privileges on HTTP 400", async () => {
    seedCloudSession();
    const bodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as Record<
          string,
          unknown
        >;
        bodies.push(parsed);
        if ("custom_privileges" in parsed) {
          return new Response("column does not exist", { status: 400 });
        }
        return new Response(null, { status: 204 });
      },
    );

    const res = await updateSchoolCloudProfile(
      "school",
      "22222222-2222-4222-8222-222222222222",
      {
        full_name: "সানজিদা আইরিন",
        custom_privileges: ["students_manage", "attendance_edit"],
      },
      { config: TEST_CFG, fetchImpl: fetchMock as unknown as typeof fetch },
    );

    expect(res.ok).toBe(true);
    expect(bodies).toHaveLength(2);
    expect("custom_privileges" in bodies[0]!).toBe(true);
    expect("custom_privileges" in bodies[1]!).toBe(false);
  });

  it("invokes admin-user-sync Edge Function and reports function_not_deployed on 404", async () => {
    seedCloudSession();
    const fetch404 = vi.fn(
      async () => new Response("Not Found", { status: 404 }),
    );
    const res404 = await invokeAdminUserSync(
      { action: "delete", userId: "22222222-2222-4222-8222-222222222222" },
      { config: TEST_CFG, fetchImpl: fetch404 as unknown as typeof fetch },
    );
    expect(res404.ok).toBe(false);
    expect(res404.reason).toBe("function_not_deployed");
  });

  it("provisionLocalUserToCloud reconciles local-only teacher ID with Supabase Cloud UUID", async () => {
    seedCloudSession();
    const localId = "33333333-3333-4333-8333-333333333333";
    const cloudId = "44444444-4444-4444-8444-444444444444";
    const now = new Date().toISOString();

    const localTeacher: LocalUser = {
      id: localId,
      email: "sanjidairin55@gmail.com",
      fullName: "সানজিদা আইরিন",
      passwordHash: "pbkdf2$v2$100000$00$00",
      role: "teacher",
      approved: true,
      assignedClassIds: [3],
      customPrivileges: ["students_manage", "marks_edit"],
      schoolId: "school",
      createdAt: now,
      updatedAt: now,
      cloudSynced: false,
    };
    await db.users.put(localTeacher);

    const syncSpy = vi
      .spyOn(supabaseAuth, "invokeAdminUserSync")
      .mockResolvedValue({
        ok: true,
        profile: {
          id: cloudId,
          school_id: "school",
          email: "sanjidairin55@gmail.com",
          full_name: "সানজিদা আইরিন",
          role: "teacher",
          approved: true,
          assigned_class_ids: [3],
          custom_privileges: ["students_manage", "marks_edit"],
          updated_at: now,
          version: 1,
        },
      });

    const actor = deriveActorFromVerifiedUser({
      id: "11111111-1111-4111-8111-111111111111",
      role: "admin",
      approved: true,
      school_id: "school",
      assignedClassIds: "all",
    })!;

    const res = await provisionLocalUserToCloud(actor, localId, "Teacher@2027");
    expect(syncSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "create",
        schoolId: "school",
        email: "sanjidairin55@gmail.com",
        customPrivileges: ["students_manage", "marks_edit"],
      }),
    );
    expect(res.ok).toBe(true);
    expect(res.user?.id).toBe(cloudId);
    expect(res.user?.cloudSynced).toBe(true);

    const oldRow = await db.users.get(localId);
    const newRow = await db.users.get(cloudId);
    expect(oldRow).toBeUndefined();
    expect(newRow?.email).toBe("sanjidairin55@gmail.com");
    expect(newRow?.cloudSynced).toBe(true);
  });

  it("masterUpdateCloudUser throws instead of silently succeeding when password reset fails", async () => {
    seedCloudSession();
    vi.spyOn(supabaseAuth, "invokeAdminUserSync").mockResolvedValue({
      ok: false,
      reason: "http_error",
      error: "অথেনটিকেশন আপডেট ব্যর্থ হয়েছে",
    });

    await expect(
      masterUpdateCloudUser({
        userId: "55555555-5555-4555-8555-555555555555",
        schoolId: "sch-new",
        fullName: "মেহেদী হাসান",
        password: "NewPassword123",
        role: "admin",
        approved: true,
      }),
    ).rejects.toThrow("অথেনটিকেশন আপডেট ব্যর্থ হয়েছে");
  });
});

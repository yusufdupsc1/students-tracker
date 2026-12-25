import { describe, it, expect, afterEach, vi } from "vitest";
import {
  hashPassword,
  hashPasswordPbkdf2,
  verifyPassword,
  PBKDF2_HASH_VERSION,
  PBKDF2_ITERATIONS,
  listLocalUsers,
  changePassword,
  loadProfileLocal,
  setStoredSession,
  getStoredSession,
  clearStoredSession,
  signUpLocal,
  signInLocal,
  PRIMARY_ADMIN_EMAIL,
  hydrateLocalUserFromCloud,
  signOutLocal,
  isSessionExpired,
  isFirstRunSetup,
  approveUserLocal,
  rejectUserLocal,
  resetLoginAttemptsForTesting,
} from "./localAuth";
import { db } from "../db/schema";

describe("localAuth hashPassword", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("generates versioned PBKDF2 v2 hashes with unique per-user random salts", async () => {
    const h1 = await hashPassword("secret123");
    const h2 = await hashPassword("secret123");
    expect(
      h1.startsWith(`pbkdf2$${PBKDF2_HASH_VERSION}$${PBKDF2_ITERATIONS}$`),
    ).toBe(true);
    expect(h1.split("$")).toHaveLength(5);
    expect(h1).not.toBe(h2);

    expect((await verifyPassword("secret123", "a@example.com", h1)).valid).toBe(
      true,
    );
    expect((await verifyPassword("secret123", "a@example.com", h2)).valid).toBe(
      true,
    );
    expect((await verifyPassword("wrong", "a@example.com", h1)).valid).toBe(
      false,
    );
  });

  it("supports explicit deterministic salt hex cleanly and rejects invalid salt", async () => {
    const h1 = await hashPasswordPbkdf2(
      "secret123",
      "00112233445566778899aabbccddeeff",
    );
    const h2 = await hashPasswordPbkdf2(
      "secret123",
      "00112233445566778899aabbccddeeff",
    );
    expect(h1).toBe(h2);
    await expect(hashPasswordPbkdf2("secret123", "bad")).rejects.toThrow();
  });

  it("fails closed when crypto.subtle is missing (no FNV fallback)", async () => {
    vi.stubGlobal("crypto", {});
    await expect(hashPassword("secret123")).rejects.toThrow(/Web Crypto/i);
    await expect(
      verifyPassword(
        "secret123",
        "a@b.com",
        "pbkdf2$v2$210000$0011223344556677$00",
      ),
    ).rejects.toThrow(/Web Crypto/i);
  });
});

describe("localAuth first-run setup, approval, and session lifecycle", () => {
  it("enforces first-run admin setup, teacher pending approval, and preserves school.name", async () => {
    await db.users.clear();
    await db.school.clear();
    clearStoredSession();
    expect(await isFirstRunSetup()).toBe(true);

    // 1. First user gets admin role and sets initial school name
    const adminRes = await signUpLocal(
      "head@school.bd",
      "password123",
      "Head Teacher",
      "Original School Name",
    );
    expect(adminRes.profile.role).toBe("admin");
    expect(adminRes.pendingApproval).toBe(false);
    expect(await isFirstRunSetup()).toBe(false);
    expect((await db.school.get("school"))?.name).toBe("Original School Name");

    // 2. Subsequent signup defaults to teacher, requires admin approval, and does NOT overwrite school.name
    clearStoredSession();
    const teacherRes = await signUpLocal(
      "assistant@school.bd",
      "password123",
      "Assistant Teacher",
      "Attacker School Override",
    );
    expect(teacherRes.profile.role).toBe("teacher");
    expect(teacherRes.pendingApproval).toBe(true);
    expect(getStoredSession()).toBeNull();
    expect((await db.school.get("school"))?.name).toBe("Original School Name");

    // Cannot sign in before admin approval
    await expect(
      signInLocal("assistant@school.bd", "password123"),
    ).rejects.toThrow(/অনুমোদনের অপেক্ষায়/);

    // After admin approves, teacher can log in cleanly
    await approveUserLocal(teacherRes.user.id);
    const approvedLogin = await signInLocal(
      "assistant@school.bd",
      "password123",
    );
    expect(approvedLogin.profile.role).toBe("teacher");

    // Logged-in teacher cannot reject users (SEC-07)
    await expect(rejectUserLocal(teacherRes.user.id)).rejects.toThrow(
      /শুধুমাত্র প্রধান শিক্ষক/,
    );

    // Admin reject removes user
    await rejectUserLocal(teacherRes.user.id, { role: "admin" });
    expect(await db.users.get(teacherRes.user.id)).toBeUndefined();
  });

  it("lists local users and validates session helpers", async () => {
    await db.users.clear();
    const usersBefore = await listLocalUsers();
    expect(usersBefore).toHaveLength(0);

    const { user } = await signUpLocal(
      "user@school.bd",
      "password123",
      "User Name",
      "School Name",
    );
    const usersAfter = await listLocalUsers();
    expect(usersAfter).toHaveLength(1);

    setStoredSession(user);
    expect(getStoredSession()?.id).toBe(user.id);
    clearStoredSession();
    expect(getStoredSession()).toBeNull();

    const profile = await loadProfileLocal(user.id);
    expect(profile?.email).toBe("user@school.bd");

    // Invalid loadProfileLocal
    expect(await loadProfileLocal("non-existent-id")).toBeNull();

    // Test signOutLocal
    setStoredSession(user);
    await signOutLocal();
    expect(getStoredSession()).toBeNull();
  });

  it("signUpLocal input validation and duplicate prevention", async () => {
    await expect(signUpLocal("", "pass123", "Name", "School")).rejects.toThrow(
      "সব ফিল্ড পূরণ করুন",
    );
    await expect(
      signUpLocal("test@test.com", "12345", "Name", "School"),
    ).rejects.toThrow("পাসওয়ার্ড কমপক্ষে ৬ অক্ষর হতে হবে");
    await expect(
      signUpLocal("invalid-email", "pass123", "Name", "School"),
    ).rejects.toThrow("সঠিক ইমেইল দিন");

    await db.users.clear();
    await signUpLocal("dup@school.bd", "pass123", "Name", "School");
    await expect(
      signUpLocal("dup@school.bd", "pass123", "Name 2", "School 2"),
    ).rejects.toThrow("এই ইমেইল দিয়ে ইতিমধ্যে অ্যাকাউন্ট আছে");
  });

  it("signInLocal validation, wrong password, and successful login", async () => {
    resetLoginAttemptsForTesting();
    await db.users.clear();
    await signUpLocal("teacher@school.bd", "teachPass123", "Teacher", "School");

    await expect(signInLocal("", "pass")).rejects.toThrow(
      "ইমেইল ও পাসওয়ার্ড দিন",
    );
    await expect(signInLocal("teacher@school.bd", "")).rejects.toThrow(
      "ইমেইল ও পাসওয়ার্ড দিন",
    );
    await expect(
      signInLocal("notfound@school.bd", "wrongpass"),
    ).rejects.toThrow("ইমেইল বা পাসওয়ার্ড ভুল হয়েছে।");
    await expect(signInLocal("teacher@school.bd", "wrongpass")).rejects.toThrow(
      "ইমেইল বা পাসওয়ার্ড ভুল হয়েছে।",
    );

    const result = await signInLocal("teacher@school.bd", "teachPass123");
    expect(result.user.email).toBe("teacher@school.bd");
    expect(result.profile.email).toBe("teacher@school.bd");
  });

  it("changePassword successfully changes password and validates old password", async () => {
    await db.users.clear();
    await signUpLocal(
      "passchange@school.bd",
      "original123",
      "Teacher",
      "School",
    );

    await expect(
      changePassword("passchange@school.bd", "wrongOld", "newpass123"),
    ).rejects.toThrow("বর্তমান পাসওয়ার্ড ভুল হয়েছে।");

    await changePassword("passchange@school.bd", "original123", "newpass123");

    // Old password should now fail
    await expect(
      signInLocal("passchange@school.bd", "original123"),
    ).rejects.toThrow();

    // New password should succeed
    const login = await signInLocal("passchange@school.bd", "newpass123");
    expect(login.user.email).toBe("passchange@school.bd");
  });

  it("changePassword rejects invalid inputs", async () => {
    await expect(changePassword("", "oldpass", "newpass123")).rejects.toThrow(
      "সব ফিল্ড পূরণ করুন",
    );
    await expect(changePassword("a@b.com", "oldpass", "123")).rejects.toThrow(
      "কমপক্ষে ৬ অক্ষর",
    );
    await expect(
      changePassword("notfound@b.com", "oldpass", "newpass123"),
    ).rejects.toThrow("অ্যাকাউন্ট পাওয়া যায়নি");
  });

  it("isSessionExpired and getStoredSession edge cases", () => {
    expect(isSessionExpired(null)).toBe(true);
    expect(isSessionExpired(undefined)).toBe(true);
    expect(isSessionExpired({ id: "1", email: "a@b.com" })).toBe(true);

    const oldDate = new Date(
      Date.now() - 8 * 24 * 60 * 60 * 1000,
    ).toISOString();
    expect(
      isSessionExpired({ id: "1", email: "a@b.com", lastAuth: oldDate }),
    ).toBe(true);

    const validRecent = new Date().toISOString();
    expect(
      isSessionExpired({ id: "1", email: "a@b.com", lastAuth: validRecent }),
    ).toBe(false);

    // Clear previous sessions
    clearStoredSession();

    // Corrupt session in localStorage
    localStorage.setItem("bejkhonda-session", "not-json");
    expect(getStoredSession()).toBeNull();

    // Expired session in localStorage
    localStorage.setItem(
      "bejkhonda-session",
      JSON.stringify({ id: "1", email: "a@b.com", lastAuth: oldDate }),
    );
    expect(getStoredSession()).toBeNull();
  });

  it("always grants approved admin to PRIMARY_ADMIN_EMAIL even after another admin exists and auto-heals stale unapproved records", async () => {
    await signUpLocal(
      "other-admin@school.bd",
      "pass123456",
      "Other Admin",
      "Test School",
    );

    const primarySignup = await signUpLocal(
      PRIMARY_ADMIN_EMAIL,
      "secret1234",
      "মোঃ ইউসুফ আলী",
      "",
    );
    expect(primarySignup.pendingApproval).toBe(false);
    expect(primarySignup.profile.role).toBe("admin");
    expect(primarySignup.profile.approved).toBe(true);
    expect(primarySignup.profile.assignedClassIds).toBe("all");

    // Corrupt local record to simulate stale unapproved state
    const existing = await db.users.get(primarySignup.user.id);
    expect(existing).toBeDefined();
    await db.users.put({
      ...existing!,
      role: "teacher",
      approved: false,
      assignedClassIds: [],
    });

    // Wrong password must still fail
    await expect(
      signInLocal(PRIMARY_ADMIN_EMAIL, "wrongpass"),
    ).rejects.toThrow();

    // Valid password auto-heals back to approved admin
    const healed = await signInLocal(PRIMARY_ADMIN_EMAIL, "secret1234");
    expect(healed.profile.role).toBe("admin");
    expect(healed.profile.approved).toBe(true);
    expect(healed.profile.assignedClassIds).toBe("all");

    // Cannot be deleted via rejectUserLocal
    await expect(
      rejectUserLocal(primarySignup.user.id, { role: "admin" }),
    ).rejects.toThrow(/মুছে ফেলা যাবে না/);
  });

  it("hydrateLocalUserFromCloud provisions a cross-device user locally", async () => {
    const hydrated = await hydrateLocalUserFromCloud({
      id: "cloud-u-1",
      email: PRIMARY_ADMIN_EMAIL,
      password: "newpassword1",
      fullName: "মোঃ ইউসুফ আলী",
      role: "teacher",
      approved: false,
      assignedClassIds: [],
      schoolId: "school",
    });
    expect(hydrated.profile.role).toBe("admin");
    expect(hydrated.profile.approved).toBe(true);
    expect(hydrated.profile.assignedClassIds).toBe("all");

    const offlineLogin = await signInLocal(PRIMARY_ADMIN_EMAIL, "newpassword1");
    expect(offlineLogin.profile.role).toBe("admin");
  });
});

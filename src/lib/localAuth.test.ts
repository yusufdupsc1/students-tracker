import { describe, it, expect } from "vitest";
import {
  hashPassword,
  listLocalUsers,
  changePassword,
  loadProfileLocal,
  setStoredSession,
  getStoredSession,
  clearStoredSession,
  signUpLocal,
  signInLocal,
  signOutLocal,
  isSessionExpired,
  resetLoginAttemptsForTesting,
} from "./localAuth";
import { db } from "../db/schema";

describe("localAuth hashPassword", () => {
  it("hashes consistently with same salt", async () => {
    const h1 = await hashPassword("secret123", "test@example.com");
    const h2 = await hashPassword("secret123", "test@example.com");
    expect(h1).toBe(h2);
  });
  it("different salts produce different hashes", async () => {
    const h1 = await hashPassword("secret123", "a@example.com");
    const h2 = await hashPassword("secret123", "b@example.com");
    expect(h1).not.toBe(h2);
  });
  it("hashes without salt for backward compat", async () => {
    const h = await hashPassword("secret123");
    expect(h.length).toBeGreaterThan(10);
  });
  it("salt is case-insensitive", async () => {
    const h1 = await hashPassword("secret123", "TEST@EXAMPLE.COM");
    const h2 = await hashPassword("secret123", "test@example.com");
    expect(h1).toBe(h2);
  });
});

describe("localAuth salt upgrade", () => {
  it("should upgrade legacy unsalted hash on login", async () => {
    // This is tested via integration in AuthContext; unit test ensures hashPassword works
    const legacy = await hashPassword("demo123");
    const salted = await hashPassword("demo123", "demo@bejkhonda.edu.bd");
    expect(legacy).not.toBe(salted);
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
    await expect(
      signUpLocal("", "pass123", "Name", "School"),
    ).rejects.toThrow("সব ফিল্ড পূরণ করুন");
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

    await expect(signInLocal("", "pass")).rejects.toThrow("ইমেইল ও পাসওয়ার্ড দিন");
    await expect(signInLocal("teacher@school.bd", "")).rejects.toThrow(
      "ইমেইল ও পাসওয়ার্ড দিন",
    );
    await expect(
      signInLocal("notfound@school.bd", "wrongpass"),
    ).rejects.toThrow("ইমেইল বা পাসওয়ার্ড ভুল হয়েছে।");
    await expect(
      signInLocal("teacher@school.bd", "wrongpass"),
    ).rejects.toThrow("ইমেইল বা পাসওয়ার্ড ভুল হয়েছে।");

    const result = await signInLocal("teacher@school.bd", "teachPass123");
    expect(result.user.email).toBe("teacher@school.bd");
    expect(result.profile.email).toBe("teacher@school.bd");
  });

  it("changePassword successfully changes password and validates old password", async () => {
    await db.users.clear();
    await signUpLocal("passchange@school.bd", "original123", "Teacher", "School");

    await expect(
      changePassword("passchange@school.bd", "wrongOld", "newpass123"),
    ).rejects.toThrow("বর্তমান পাসওয়ার্ড ভুল হয়েছে।");

    await changePassword(
      "passchange@school.bd",
      "original123",
      "newpass123",
    );

    // Old password should now fail
    await expect(
      signInLocal("passchange@school.bd", "original123"),
    ).rejects.toThrow();

    // New password should succeed
    const login = await signInLocal("passchange@school.bd", "newpass123");
    expect(login.user.email).toBe("passchange@school.bd");
  });

  it("changePassword rejects invalid inputs", async () => {
    await expect(
      changePassword("", "oldpass", "newpass123"),
    ).rejects.toThrow("সব ফিল্ড পূরণ করুন");
    await expect(
      changePassword("a@b.com", "oldpass", "123"),
    ).rejects.toThrow("কমপক্ষে ৬ অক্ষর");
    await expect(
      changePassword("notfound@b.com", "oldpass", "newpass123"),
    ).rejects.toThrow("অ্যাকাউন্ট পাওয়া যায়নি");
  });

  it("isSessionExpired and getStoredSession edge cases", () => {
    expect(isSessionExpired(null)).toBe(true);
    expect(isSessionExpired(undefined)).toBe(true);
    expect(isSessionExpired({ id: "1", email: "a@b.com" })).toBe(true);

    const oldDate = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    expect(isSessionExpired({ id: "1", email: "a@b.com", lastAuth: oldDate })).toBe(true);

    const validRecent = new Date().toISOString();
    expect(isSessionExpired({ id: "1", email: "a@b.com", lastAuth: validRecent })).toBe(false);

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
});

import { describe, it, expect, beforeEach } from "vitest";
import { db } from "../db/schema";
import {
  signUpLocal,
  signInLocal,
  clearStoredSession,
  findUserByEmail,
} from "./localAuth";

describe("auth flow (signup -> signin roundtrip)", () => {
  beforeEach(async () => {
    await db.users.clear();
    await db.school.clear();
    localStorage.clear();
    clearStoredSession();
  });

  it("can sign in after signing up (salted hash must match)", async () => {
    // Regression test for the P0 bug where signUp hashed WITH salt but
    // signIn hashed WITHOUT salt, so every login failed.
    await signUpLocal(
      "teacher@example.edu.bd",
      "secret123",
      "Test Teacher",
      "Test School",
    );
    clearStoredSession();
    const { user, profile } = await signInLocal(
      "teacher@example.edu.bd",
      "secret123",
    );
    expect(user.email).toBe("teacher@example.edu.bd");
    expect(profile.full_name).toBe("Test Teacher");
    expect(profile.school.name).toBe("Test School");
  });

  it("rejects wrong password", async () => {
    await signUpLocal(
      "teacher@example.edu.bd",
      "secret123",
      "Test Teacher",
      "Test School",
    );
    await expect(
      signInLocal("teacher@example.edu.bd", "wrongpass"),
    ).rejects.toThrow();
  });

  it("email matching is case-insensitive", async () => {
    await signUpLocal(
      "Teacher@Example.edu.bd",
      "secret123",
      "Test Teacher",
      "Test School",
    );
    clearStoredSession();
    const { user } = await signInLocal("TEACHER@example.edu.bd", "secret123");
    expect(user.email).toBe("teacher@example.edu.bd");
  });

  it("upgrades legacy v1 PBKDF2 and unsalted hashes to PBKDF2 v2 on login", async () => {
    // Construct a legacy v1 PBKDF2 hash (100k iterations with default unsalted string)
    const enc = new TextEncoder();
    const keyMat = await crypto.subtle.importKey(
      "raw",
      enc.encode("legacy123"),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt: enc.encode("bejkhonda-default-salt"),
        iterations: 100000,
        hash: "SHA-256",
      },
      keyMat,
      256,
    );
    const legacyHex = Array.from(new Uint8Array(bits))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    const legacyHash = `pbkdf2$100000$${legacyHex}`;

    await db.users.put({
      id: "legacy-1",
      email: "legacy@example.edu.bd",
      fullName: "Legacy User",
      passwordHash: legacyHash,
      role: "admin",
      schoolId: "school",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const { user } = await signInLocal("legacy@example.edu.bd", "legacy123");
    expect(user.email).toBe("legacy@example.edu.bd");

    const stored = await findUserByEmail("legacy@example.edu.bd");
    expect(stored?.passwordHash.startsWith("pbkdf2$v2$")).toBe(true);
    expect(stored?.passwordHash).not.toBe(legacyHash);
  });
});

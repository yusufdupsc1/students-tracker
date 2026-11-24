/**
 * Local Auth — 100% in-browser lite database (IndexedDB via Dexie)
 * No external Supabase, no network. Data is created automatically when you open the site.
 * - Users stored in Dexie table `users`
 * - Session stored in localStorage `bejkhonda-session`
 * - Passwords hashed with SHA-256 (Web Crypto) before storage
 */

import { db, type LocalUser } from "../db/schema";
import type { LocalProfile, School } from "../types";

const SESSION_KEY = "bejkhonda-session";
const USERS_KEY_FALLBACK = "bejkhonda-users-fallback"; // used only if IndexedDB blocked

// Brute-force protection constants (in-memory & localStorage sync, per normalized email)
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 30 * 1000; // 30 seconds
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days absolute session max age
const PBKDF2_ITERATIONS = 100000;
const PBKDF2_KEY_LEN = 256; // 32 bytes
const LOCKOUT_STORAGE_PREFIX = "bejkhonda-lockout-";

export interface LocalAuthUser {
  id: string;
  email: string;
  lastAuth?: string; // set at login, used for session expiry
}

// Re-export LocalProfile from types for backwards-compatible imports
export type { LocalProfile };

// ---------- crypto helpers ----------
function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fnv1aFallback(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    h1 = Math.imul(h1 ^ s.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 + s.charCodeAt(i), 0x811c9dc5) >>> 0;
  }
  return `fnv1a-${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

async function sha256Digest(data: Uint8Array): Promise<string> {
  if (
    typeof crypto !== "undefined" &&
    (crypto as unknown as { subtle?: SubtleCrypto }).subtle
  ) {
    const buf = await (
      crypto as unknown as { subtle: SubtleCrypto }
    ).subtle.digest("SHA-256", data as unknown as BufferSource);
    return toHex(buf);
  }
  return fnv1aFallback(new TextDecoder().decode(data));
}

/**
 * PBKDF2 password derivation (100,000 iterations, SHA-256) matching encryptedBackup.ts.
 * Formatted with prefix `pbkdf2$100000$<hex>` for unambiguous identification.
 */
export async function hashPasswordPbkdf2(
  password: string,
  saltString: string = "",
): Promise<string> {
  const enc = new TextEncoder();
  const salt = enc.encode(
    saltString ? saltString.toLowerCase() : "bejkhonda-default-salt",
  );
  if (
    typeof crypto !== "undefined" &&
    (crypto as unknown as { subtle?: SubtleCrypto }).subtle
  ) {
    const keyMaterial = await (
      crypto as unknown as { subtle: SubtleCrypto }
    ).subtle.importKey(
      "raw",
      enc.encode(password),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const derivedBits = await (
      crypto as unknown as { subtle: SubtleCrypto }
    ).subtle.deriveBits(
      {
        name: "PBKDF2",
        salt,
        iterations: PBKDF2_ITERATIONS,
        hash: "SHA-256",
      },
      keyMaterial,
      PBKDF2_KEY_LEN,
    );
    return `pbkdf2$${PBKDF2_ITERATIONS}$${toHex(derivedBits)}`;
  }
  return fnv1aFallback(
    (saltString ? `${saltString.toLowerCase()}::` : "") + password,
  );
}

export async function hashPassword(
  password: string,
  salt: string = "",
): Promise<string> {
  return hashPasswordPbkdf2(password, salt);
}

/**
 * Verifies password against stored hash supporting both PBKDF2 and legacy SHA-256/FNV-1a.
 * Returns { valid: boolean, needsUpgrade: boolean }.
 */
export async function verifyPassword(
  password: string,
  email: string,
  storedHash: string,
): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  const normalizedEmail = email.trim().toLowerCase();

  // 1. PBKDF2 hash
  if (storedHash.startsWith("pbkdf2$")) {
    const candidateSalted = await hashPasswordPbkdf2(password, normalizedEmail);
    if (candidateSalted === storedHash) {
      return { valid: true, needsUpgrade: false };
    }
    const candidateUnsalted = await hashPasswordPbkdf2(password, "");
    if (candidateUnsalted === storedHash) {
      return { valid: true, needsUpgrade: true };
    }
    return { valid: false, needsUpgrade: false };
  }

  // 2. Legacy salted SHA-256
  const enc = new TextEncoder();
  const legacySalted = await sha256Digest(
    enc.encode(`${normalizedEmail}::${password}`),
  );
  if (legacySalted === storedHash) {
    return { valid: true, needsUpgrade: true };
  }

  // 3. Legacy unsalted SHA-256
  const legacyUnsalted = await sha256Digest(enc.encode(password));
  if (legacyUnsalted === storedHash) {
    return { valid: true, needsUpgrade: true };
  }

  // 4. Legacy FNV-1a fallbacks
  if (fnv1aFallback(`${normalizedEmail}::${password}`) === storedHash) {
    return { valid: true, needsUpgrade: true };
  }
  if (fnv1aFallback(password) === storedHash) {
    return { valid: true, needsUpgrade: true };
  }

  return { valid: false, needsUpgrade: false };
}

export function generateId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return (crypto as unknown as { randomUUID: () => string }).randomUUID();
  }
  return (
    "id-" +
    Date.now().toString(36) +
    "-" +
    Math.random().toString(36).slice(2, 10)
  );
}

function nowISO() {
  return new Date().toISOString();
}

// ---------- brute-force login throttling (in-memory + localStorage persistence) ----------
interface LoginAttemptRecord {
  count: number;
  lockUntil: number;
}

const loginAttempts = new Map<string, LoginAttemptRecord>();

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function getStoredLockout(key: string): LoginAttemptRecord | undefined {
  if (typeof localStorage === "undefined") return undefined;
  try {
    const raw = localStorage.getItem(LOCKOUT_STORAGE_PREFIX + key);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

function setStoredLockout(key: string, rec: LoginAttemptRecord): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(LOCKOUT_STORAGE_PREFIX + key, JSON.stringify(rec));
  } catch {
    // non-fatal
  }
}

function clearStoredLockout(key: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(LOCKOUT_STORAGE_PREFIX + key);
  } catch {
    // non-fatal
  }
}

export function recordFailedAttempt(email: string): {
  locked: boolean;
  lockUntil?: number;
} {
  const key = normalizeEmail(email);
  const now = Date.now();
  let rec = loginAttempts.get(key) || getStoredLockout(key);

  if (rec) {
    // Lockout expired → start a fresh attempt window
    if (rec.lockUntil && now > rec.lockUntil) {
      rec.count = 0;
      rec.lockUntil = 0;
    }
    rec.count += 1;
  } else {
    rec = { count: 1, lockUntil: 0 };
  }

  if (rec.count >= MAX_FAILED_ATTEMPTS) {
    rec.lockUntil = now + LOCKOUT_MS;
  }
  loginAttempts.set(key, rec);
  setStoredLockout(key, rec);
  return { locked: rec.count >= MAX_FAILED_ATTEMPTS, lockUntil: rec.lockUntil };
}

export function recordSuccessfulLogin(email: string): void {
  const key = normalizeEmail(email);
  loginAttempts.delete(key);
  clearStoredLockout(key);
}

export function isLockedOut(email: string): {
  locked: boolean;
  lockUntil?: number;
} {
  const key = normalizeEmail(email);
  const rec = loginAttempts.get(key) || getStoredLockout(key);
  if (!rec || !rec.lockUntil) return { locked: false };
  if (Date.now() > rec.lockUntil) {
    // Lockout expired — clear it
    loginAttempts.delete(key);
    clearStoredLockout(key);
    return { locked: false };
  }
  return { locked: true, lockUntil: rec.lockUntil };
}

export function resetLoginAttemptsForTesting(): void {
  loginAttempts.clear();
  if (typeof localStorage !== "undefined") {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(LOCKOUT_STORAGE_PREFIX)) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      // non-fatal
    }
  }
}

// ---------- session validation ----------
export function isSessionExpired(
  session: (LocalAuthUser & { lastAuth?: string }) | null | undefined,
  passwordChangedAt?: string,
): boolean {
  if (!session) return true;
  const lastAuth = session.lastAuth ? new Date(session.lastAuth).getTime() : 0;
  if (!lastAuth) return true;
  if (Date.now() - lastAuth > SESSION_MAX_AGE_MS) return true;
  if (passwordChangedAt) {
    const changedTime = new Date(passwordChangedAt).getTime();
    if (!isNaN(changedTime) && lastAuth < changedTime) {
      return true;
    }
  }
  return false;
}

// ---------- session ----------
export function getStoredSession(): LocalAuthUser | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.id || !parsed?.email) return null;
    if (isSessionExpired(parsed)) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return parsed as LocalAuthUser;
  } catch {
    return null;
  }
}

export function setStoredSession(user: LocalAuthUser) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(user));
}

export function clearStoredSession() {
  localStorage.removeItem(SESSION_KEY);
}

/**
 * Change a user's password and invalidate all existing sessions.
 * Returns the new password hash. Callers must call clearStoredSession()
 * on all tabs/clients after this.
 */
export async function changePassword(
  email: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const trimmedEmail = email.trim().toLowerCase();
  if (!trimmedEmail || !currentPassword || !newPassword) {
    throw new Error("সব ফিল্ড পূরণ করুন");
  }
  if (newPassword.length < 6) {
    throw new Error("নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষর হতে হবে");
  }

  const stored = await findUserByEmail(trimmedEmail);
  if (!stored) throw new Error("অ্যাকাউন্ট পাওয়া যায়নি।");

  // Verify current password supporting both PBKDF2 and legacy formats
  const { valid } = await verifyPassword(
    currentPassword,
    trimmedEmail,
    stored.passwordHash,
  );
  if (!valid) {
    throw new Error("বর্তমান পাসওয়ার্ড ভুল হয়েছে।");
  }

  // Hash new password using PBKDF2 and invalidate sessions by stamping passwordChangedAt
  const newHash = await hashPassword(newPassword, trimmedEmail);
  await saveUserToStore({
    ...stored,
    passwordHash: newHash,
    passwordChangedAt: nowISO(),
    updatedAt: nowISO(),
  });

  // Clear session so all tabs must re-login
  clearStoredSession();
}

// ---------- Dexie helpers ----------
export async function findUserByEmail(
  email: string,
): Promise<LocalUser | undefined> {
  const lowered = email.trim().toLowerCase();
  try {
    return await db.users.where("email").equals(lowered).first();
  } catch {
    // IndexedDB may be blocked (private mode) — fallback to localStorage
    try {
      const raw = localStorage.getItem(USERS_KEY_FALLBACK);
      const arr: LocalUser[] = raw ? JSON.parse(raw) : [];
      return arr.find((u) => u.email === lowered);
    } catch {
      return undefined;
    }
  }
}

async function saveUserToStore(user: LocalUser) {
  try {
    await db.users.put(user);
  } catch {
    // fallback
    const raw = localStorage.getItem(USERS_KEY_FALLBACK);
    const arr: LocalUser[] = raw ? JSON.parse(raw) : [];
    const idx = arr.findIndex((u) => u.email === user.email);
    if (idx >= 0) arr[idx] = user;
    else arr.push(user);
    localStorage.setItem(USERS_KEY_FALLBACK, JSON.stringify(arr));
  }
}

// ---------- public API ----------
export async function signUpLocal(
  email: string,
  password: string,
  fullName: string,
  schoolName: string,
): Promise<{ user: LocalAuthUser; profile: LocalProfile }> {
  const trimmedEmail = email.trim().toLowerCase();
  const trimmedName = fullName.trim();
  const trimmedSchool = schoolName.trim();

  if (!trimmedEmail || !password || !trimmedName || !trimmedSchool) {
    throw new Error("সব ফিল্ড পূরণ করুন");
  }
  if (password.length < 6) throw new Error("পাসওয়ার্ড কমপক্ষে ৬ অক্ষর হতে হবে");
  if (!trimmedEmail.includes("@")) throw new Error("সঠিক ইমেইল দিন");

  const existing = await findUserByEmail(trimmedEmail);
  if (existing)
    throw new Error("এই ইমেইল দিয়ে ইতিমধ্যে অ্যাকাউন্ট আছে। লগইন করুন।");

  const passwordHash = await hashPassword(password, trimmedEmail);
  // Use fixed 'school' id so it aligns with seedDatabase and Settings (single local school per device — simple, no multi-tenant complexity)
  const schoolId = "school";
  const userId = generateId();

  // Check if school already exists (e.g., seeded default school)
  let school: School | undefined;
  try {
    school = await db.school.get(schoolId);
  } catch {
    // non-fatal: school lookup is best-effort
  }
  if (school) {
    // Update school name to the newly signed-up school's name
    school = { ...school, name: trimmedSchool };
  } else {
    school = {
      id: schoolId,
      name: trimmedSchool,
      village: "",
      postOffice: "",
      upazila: "",
      district: "",
      academicYear: "2026",
      session: "2026",
    };
  }

  const user: LocalUser = {
    id: userId,
    email: trimmedEmail,
    fullName: trimmedName,
    passwordHash,
    role: "admin",
    schoolId,
    createdAt: nowISO(),
    updatedAt: nowISO(),
    passwordChangedAt: nowISO(),
  };

  // Persist: school + user atomically via Dexie transaction
  try {
    await db.transaction("rw", db.school, db.users, async () => {
      await db.school.put(school);
      await saveUserToStore(user);
    });
  } catch {
    // If Dexie transaction fails due to fallback, do manual
    await db.school.put(school).catch(() => {
      const key = "bejkhonda-school-fallback";
      localStorage.setItem(key, JSON.stringify(school));
    });
    await saveUserToStore(user);
  }

  const authUser: LocalAuthUser = {
    id: userId,
    email: trimmedEmail,
    lastAuth: nowISO(),
  };
  const profile: LocalProfile = {
    id: userId,
    email: trimmedEmail,
    full_name: trimmedName,
    role: "admin",
    school_id: schoolId,
    school,
    created_at: user.createdAt,
    updated_at: user.updatedAt,
  };

  setStoredSession(authUser);
  return { user: authUser, profile };
}

export async function signInLocal(
  email: string,
  password: string,
): Promise<{ user: LocalAuthUser; profile: LocalProfile }> {
  const trimmedEmail = email.trim().toLowerCase();
  if (!trimmedEmail || !password) throw new Error("ইমেইল ও পাসওয়ার্ড দিন");

  // Brute-force: reject immediately if locked out
  const lockout = isLockedOut(trimmedEmail);
  if (lockout.locked) {
    throw new Error(
      "অনেকবার ভুল পাসওয়ার্ড দিয়েছেন। ৩০ সেকেন্ড পরে আবার চেষ্টা করুন।",
    );
  }

  const stored = await findUserByEmail(trimmedEmail);
  // Use a generic error regardless of whether the email exists or the password is wrong,
  // preventing email enumeration attacks.
  const genericError = new Error("ইমেইল বা পাসওয়ার্ড ভুল হয়েছে।");

  if (!stored) {
    // Still hash to make timing indistinguishable
    await hashPassword(password, "nonexistent-user-salt");
    recordFailedAttempt(trimmedEmail);
    throw genericError;
  }

  const { valid, needsUpgrade } = await verifyPassword(
    password,
    trimmedEmail,
    stored.passwordHash,
  );

  if (!valid) {
    recordFailedAttempt(trimmedEmail);
    throw genericError;
  }

  // Seamless PBKDF2 migration: upgrade legacy hash on first successful login
  if (needsUpgrade) {
    try {
      const upgradedHash = await hashPassword(password, trimmedEmail);
      await saveUserToStore({
        ...stored,
        passwordHash: upgradedHash,
        updatedAt: nowISO(),
      });
    } catch {
      /* non-fatal */
    }
  }

  // Successful login — clear attempt record
  recordSuccessfulLogin(trimmedEmail);

  // Load school
  let school: School | undefined;
  try {
    school = await db.school.get(stored.schoolId);
  } catch {
    school = undefined;
  }
  if (!school) {
    try {
      const raw = localStorage.getItem("bejkhonda-school-fallback");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.id === stored.schoolId) school = parsed;
      }
    } catch {
      // non-fatal
    }
  }
  if (!school) {
    school = {
      id: stored.schoolId,
      name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
      village: "",
      postOffice: "",
      upazila: "",
      district: "",
    };
  }

  const authUser: LocalAuthUser & { lastAuth?: string } = {
    id: stored.id,
    email: stored.email,
    lastAuth: nowISO(),
  };
  const profile: LocalProfile = {
    id: stored.id,
    email: stored.email,
    full_name: stored.fullName,
    role: stored.role,
    school_id: stored.schoolId,
    school,
    created_at: stored.createdAt,
    updated_at: stored.updatedAt,
  };

  setStoredSession(authUser);
  return { user: authUser, profile };
}

export async function loadProfileLocal(
  userId: string,
  sessionLastAuth?: string,
): Promise<LocalProfile | null> {
  // Find user by id
  let user: LocalUser | undefined;
  try {
    user = await db.users.get(userId);
  } catch {
    // fallback scan
    const raw = localStorage.getItem(USERS_KEY_FALLBACK);
    if (raw) {
      const arr: LocalUser[] = JSON.parse(raw);
      user = arr.find((u) => u.id === userId);
    }
  }
  if (!user) return null;

  // Invalidate session if password changed after this session was granted
  if (
    sessionLastAuth &&
    isSessionExpired(
      { id: user.id, email: user.email, lastAuth: sessionLastAuth },
      user.passwordChangedAt,
    )
  ) {
    clearStoredSession();
    return null;
  }

  let school: School | undefined;
  try {
    school = await db.school.get(user.schoolId);
  } catch {
    // non-fatal: school lookup is best-effort
  }
  if (!school) {
    const raw = localStorage.getItem("bejkhonda-school-fallback");
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed.id === user.schoolId) school = parsed;
      } catch {
        // non-fatal: school lookup is best-effort
      }
    }
  }
  if (!school)
    school = {
      id: user.schoolId,
      name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
      village: "",
      postOffice: "",
      upazila: "",
      district: "",
    };

  return {
    id: user.id,
    email: user.email,
    full_name: user.fullName,
    role: user.role,
    school_id: user.schoolId,
    school,
    created_at: user.createdAt,
    updated_at: user.updatedAt,
  };
}

export async function signOutLocal() {
  clearStoredSession();
}

// Optional helper to list all local users (for debug)
export async function listLocalUsers(): Promise<LocalUser[]> {
  try {
    return await db.users.toArray();
  } catch {
    const raw = localStorage.getItem(USERS_KEY_FALLBACK);
    return raw ? JSON.parse(raw) : [];
  }
}

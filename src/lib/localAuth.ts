/**
 * Local Auth — 100% in-browser lite database (IndexedDB via Dexie)
 * No external Supabase, no network. Data is created automatically when you open the site.
 * - Users stored in Dexie table `users`
 * - Session stored in localStorage `bejkhonda-session`
 * - Passwords hashed with versioned PBKDF2-HMAC-SHA256 + per-user random salt (Web Crypto)
 */

import { db, type LocalUser } from "../db/schema";
import { AuthzError } from "../auth/policy";
import { ValidationError } from "./errors";
import { reportError } from "./errorReporter";
import type { LocalProfile, School } from "../types";

const SESSION_KEY = "bejkhonda-session";
const USERS_KEY_FALLBACK = "bejkhonda-users-fallback"; // used only if IndexedDB blocked

// Brute-force protection constants (in-memory & localStorage sync, per normalized email)
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 30 * 1000; // 30 seconds
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days absolute session max age
/**
 * PBKDF2-HMAC-SHA256 work factor for offline browser auth.
 * 210,000 iterations provides strong brute-force resistance while staying fast (~80-150ms)
 * on low-end Android tablets without blocking the UI thread.
 */
export const PBKDF2_ITERATIONS = 210000;
export const PBKDF2_HASH_VERSION = "v2";
const PBKDF2_SALT_BYTES = 16;
const PBKDF2_KEY_LEN = 256; // 32 bytes
const LOCKOUT_STORAGE_PREFIX = "bejkhonda-lockout-";

export interface LocalAuthUser {
  id: string;
  email: string;
  lastAuth?: string | undefined; // set at login, used for session expiry
}

// Re-export LocalProfile from types for backwards-compatible imports
export type { LocalProfile };

// ---------- crypto helpers ----------
function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function requireCrypto(): {
  subtle: SubtleCrypto;
  getRandomValues: Crypto["getRandomValues"];
} {
  const subtle =
    typeof crypto !== "undefined"
      ? (crypto as unknown as { subtle?: SubtleCrypto }).subtle
      : undefined;
  if (!subtle || typeof crypto.getRandomValues !== "function") {
    throw new Error(
      "নিরাপদ ক্রিপ্টোগ্রাফি (Web Crypto API) অনুপলব্ধ — নিরাপদ HTTPS বা আধুনিক ব্রাউজার ব্যবহার করুন।",
    );
  }
  return {
    subtle,
    getRandomValues: crypto.getRandomValues.bind(crypto),
  };
}

/** Strictly read-only matcher for verifying legacy `fnv1a-*` hashes prior to migration. Never used to generate hashes. */
function legacyFnv1aMatch(input: string, storedHash: string): boolean {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    h1 = Math.imul(h1 ^ input.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 + input.charCodeAt(i), 0x811c9dc5) >>> 0;
  }
  const candidate = `fnv1a-${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
  return constantTimeEqual(candidate, storedHash);
}

async function sha256Digest(data: Uint8Array): Promise<string> {
  const { subtle } = requireCrypto();
  const buf = await subtle.digest("SHA-256", data as unknown as BufferSource);
  return toHex(buf);
}

async function derivePbkdf2Hex(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<string> {
  const { subtle } = requireCrypto();
  const enc = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const derivedBits = await subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: salt as unknown as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    PBKDF2_KEY_LEN,
  );
  return toHex(derivedBits);
}

/**
 * Hashes a password with PBKDF2-HMAC-SHA256 using a per-user cryptographic random salt.
 * Format: `pbkdf2$v2$<iterations>$<saltHex>$<derivedHex>`.
 * Fails closed when Web Crypto (`crypto.subtle`) is unavailable.
 */
export async function hashPasswordPbkdf2(
  password: string,
  explicitSaltHex?: string,
): Promise<string> {
  const { getRandomValues } = requireCrypto();
  let saltHex: string;
  let saltBytes: Uint8Array;

  if (explicitSaltHex !== undefined) {
    const decoded = fromHex(explicitSaltHex);
    if (!decoded || decoded.length < 8) {
      throw new Error("অকার্যকর ক্রিপ্টোগ্রাফিক সল্ট");
    }
    saltHex = explicitSaltHex.toLowerCase();
    saltBytes = decoded;
  } else {
    saltBytes = getRandomValues(new Uint8Array(PBKDF2_SALT_BYTES));
    saltHex = toHex(saltBytes);
  }

  const derivedHex = await derivePbkdf2Hex(
    password,
    saltBytes,
    PBKDF2_ITERATIONS,
  );
  return `pbkdf2$${PBKDF2_HASH_VERSION}$${PBKDF2_ITERATIONS}$${saltHex}$${derivedHex}`;
}

export async function hashPassword(password: string): Promise<string> {
  return hashPasswordPbkdf2(password);
}

/**
 * Verifies password against stored hash supporting versioned random-salt PBKDF2 (v2)
 * as well as legacy v1 PBKDF2, SHA-256, and FNV-1a hashes for seamless login migration.
 * Fails closed if Web Crypto (`crypto.subtle`) is unavailable.
 */
export async function verifyPassword(
  password: string,
  email: string,
  storedHash: string,
): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  requireCrypto();
  const normalizedEmail = email.trim().toLowerCase();
  const parts = storedHash.split("$");

  // 1. Versioned PBKDF2 v2: pbkdf2$v2$<iterations>$<saltHex>$<derivedHex>
  if (
    parts.length === 5 &&
    parts[0] === "pbkdf2" &&
    parts[1] === PBKDF2_HASH_VERSION
  ) {
    const iterations = Number(parts[2]);
    const saltHex = parts[3] ?? "";
    const saltBytes = fromHex(saltHex);
    const expectedHex = parts[4];
    if (
      !Number.isInteger(iterations) ||
      iterations < 10000 ||
      iterations > 10_000_000 ||
      !saltBytes ||
      !expectedHex
    ) {
      return { valid: false, needsUpgrade: false };
    }
    const candidateHex = await derivePbkdf2Hex(password, saltBytes, iterations);
    const valid = constantTimeEqual(candidateHex, expectedHex);
    return {
      valid,
      needsUpgrade: valid && iterations < PBKDF2_ITERATIONS,
    };
  }

  // 2. Legacy v1 PBKDF2 (deterministic email salt or default salt): pbkdf2$<iterations>$<derivedHex>
  if (parts.length === 3 && parts[0] === "pbkdf2") {
    const iterations = Number(parts[1]);
    const expectedHex = parts[2];
    if (
      !Number.isInteger(iterations) ||
      iterations < 10000 ||
      iterations > 10_000_000 ||
      !expectedHex
    ) {
      return { valid: false, needsUpgrade: false };
    }
    const enc = new TextEncoder();
    if (normalizedEmail) {
      const candidateSalted = await derivePbkdf2Hex(
        password,
        enc.encode(normalizedEmail),
        iterations,
      );
      if (constantTimeEqual(candidateSalted, expectedHex)) {
        return { valid: true, needsUpgrade: true };
      }
    }
    const candidateUnsalted = await derivePbkdf2Hex(
      password,
      enc.encode("bejkhonda-default-salt"),
      iterations,
    );
    if (constantTimeEqual(candidateUnsalted, expectedHex)) {
      return { valid: true, needsUpgrade: true };
    }
    return { valid: false, needsUpgrade: false };
  }

  // 3. Legacy SHA-256 hashes (salted with email or unsalted)
  const enc = new TextEncoder();
  const legacySalted = await sha256Digest(
    enc.encode(`${normalizedEmail}::${password}`),
  );
  if (constantTimeEqual(legacySalted, storedHash)) {
    return { valid: true, needsUpgrade: true };
  }

  const legacyUnsalted = await sha256Digest(enc.encode(password));
  if (constantTimeEqual(legacyUnsalted, storedHash)) {
    return { valid: true, needsUpgrade: true };
  }

  // 4. Legacy FNV-1a read-only migration match
  if (storedHash.startsWith("fnv1a-")) {
    if (
      legacyFnv1aMatch(`${normalizedEmail}::${password}`, storedHash) ||
      legacyFnv1aMatch(password, storedHash)
    ) {
      return { valid: true, needsUpgrade: true };
    }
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

// Hand-rolled storage validators (mirroring the former zod schemas in
// boundarySchemas) so localAuth stays out of the zod initial-bundle graph.
function removeStorageKey(key: string, source: string, op: string): void {
  try {
    localStorage.removeItem(key);
  } catch (rmErr) {
    reportError(rmErr, `${source}.${op}`, { key });
  }
}

function readJsonStorageRecord(
  key: string,
  source: string,
): Record<string, unknown> | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
  } catch (err) {
    reportError(err, `${source}.getItem`, { key });
    return null;
  }
  if (raw === null) return null;
  let candidate: unknown;
  try {
    candidate = JSON.parse(raw) as unknown;
  } catch (err) {
    reportError(
      new ValidationError({
        code: "INVALID_STORAGE_JSON",
        userMessage: {
          bn: `লোকাল স্টোরেজে সংরক্ষিত ${key} তথ্য বিকৃত`,
          en: `Corrupted JSON in storage key "${key}"`,
        },
        cause: err,
      }),
      `${source}.jsonParse`,
      { key },
    );
    removeStorageKey(key, source, "removeCorrupt");
    return null;
  }
  if (
    typeof candidate !== "object" ||
    candidate === null ||
    Array.isArray(candidate)
  ) {
    return invalidStorageValue(key, source);
  }
  return candidate as Record<string, unknown>;
}

function invalidStorageValue(key: string, source: string): null {
  reportError(
    new ValidationError({
      code: "SCHEMA_VALIDATION_ERROR",
      userMessage: {
        bn: `লোকাল স্টোরেজ ডেটা সঠিক নয় (${key})`,
        en: `Invalid stored data for "${key}"`,
      },
    }),
    `${source}.schemaValidate`,
    { key },
  );
  removeStorageKey(key, source, "removeInvalid");
  return null;
}

function parseLoginAttemptRecord(
  rec: Record<string, unknown>,
): LoginAttemptRecord | null {
  const { count, lockUntil } = rec;
  if (
    typeof count !== "number" ||
    !Number.isInteger(count) ||
    count < 0 ||
    typeof lockUntil !== "number" ||
    !Number.isFinite(lockUntil) ||
    lockUntil < 0
  ) {
    return null;
  }
  return { count, lockUntil };
}

function parseStoredSession(
  rec: Record<string, unknown>,
): LocalAuthUser | null {
  const id = typeof rec.id === "string" ? rec.id.trim() : "";
  const email = typeof rec.email === "string" ? rec.email.trim() : "";
  if (!id || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (rec.lastAuth !== undefined) {
    if (typeof rec.lastAuth !== "string" || !rec.lastAuth.trim()) return null;
    return { id, email, lastAuth: rec.lastAuth.trim() };
  }
  return { id, email };
}

function getStoredLockout(key: string): LoginAttemptRecord | undefined {
  if (typeof localStorage === "undefined") return undefined;
  const storageKey = LOCKOUT_STORAGE_PREFIX + key;
  const rec = readJsonStorageRecord(storageKey, "localAuth.getStoredLockout");
  if (rec === null) return undefined;
  return (
    parseLoginAttemptRecord(rec) ??
    (invalidStorageValue(storageKey, "localAuth.getStoredLockout"), undefined)
  );
}

function setStoredLockout(key: string, rec: LoginAttemptRecord): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(LOCKOUT_STORAGE_PREFIX + key, JSON.stringify(rec));
  } catch (err) {
    reportError(err, "localAuth.setStoredLockout", { key });
  }
}

function clearStoredLockout(key: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(LOCKOUT_STORAGE_PREFIX + key);
  } catch (err) {
    reportError(err, "localAuth.clearStoredLockout", { key });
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
    } catch (err) {
      reportError(err, "localAuth.resetLoginAttemptsForTesting");
    }
  }
}

// ---------- session validation ----------
export function isSessionExpired(
  session:
    (LocalAuthUser & { lastAuth?: string | undefined }) | null | undefined,
  passwordChangedAt?: string | undefined,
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
  if (typeof localStorage === "undefined") return null;
  const rec = readJsonStorageRecord(SESSION_KEY, "localAuth.getStoredSession");
  if (rec === null) return null;
  const parsed =
    parseStoredSession(rec) ??
    invalidStorageValue(SESSION_KEY, "localAuth.getStoredSession");
  if (!parsed) return null;
  if (isSessionExpired(parsed)) {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch (err) {
      reportError(err, "localAuth.clearExpiredSession");
    }
    return null;
  }
  return parsed;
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

  const lockout = isLockedOut(trimmedEmail);
  if (lockout.locked) {
    const mins = Math.max(
      1,
      Math.ceil(
        ((lockout.lockUntil ?? Date.now() + 60_000) - Date.now()) / 60_000,
      ),
    );
    throw new Error(
      `অনেকবার ভুল চেষ্টার কারণে অ্যাকাউন্ট সাময়িকভাবে লক করা হয়েছে। ${mins} মিনিট পর আবার চেষ্টা করুন।`,
    );
  }

  const stored = await findUserByEmail(trimmedEmail);
  if (!stored) {
    recordFailedAttempt(trimmedEmail);
    throw new Error("অ্যাকাউন্ট পাওয়া যায়নি।");
  }

  // Verify current password supporting both PBKDF2 and legacy formats
  const { valid } = await verifyPassword(
    currentPassword,
    trimmedEmail,
    stored.passwordHash,
  );
  if (!valid) {
    recordFailedAttempt(trimmedEmail);
    throw new Error("বর্তমান পাসওয়ার্ড ভুল হয়েছে।");
  }
  recordSuccessfulLogin(trimmedEmail);

  // Hash new password using random-salt PBKDF2 v2 and invalidate sessions via passwordChangedAt
  const newHash = await hashPassword(newPassword);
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
  } catch (err) {
    reportError(err, "localAuth.findUserByEmail.idbFallback");
    // IndexedDB may be blocked (private mode) — fallback to localStorage
    try {
      const raw = localStorage.getItem(USERS_KEY_FALLBACK);
      const arr: LocalUser[] = raw ? JSON.parse(raw) : [];
      return arr.find((u) => u.email === lowered);
    } catch (fallbackErr) {
      reportError(fallbackErr, "localAuth.findUserByEmail.storageFallback");
      return undefined;
    }
  }
}

async function saveUserToStore(user: LocalUser) {
  try {
    await db.users.put(user);
  } catch (err) {
    reportError(err, "localAuth.saveUserToStore.idbFallback");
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
export async function hasAnyAdmin(): Promise<boolean> {
  const users = await listLocalUsers();
  return users.some((u) => u.role === "admin" && u.approved !== false);
}

export async function isFirstRunSetup(): Promise<boolean> {
  return !(await hasAnyAdmin());
}

async function assertAdminForUserApproval(actor?: {
  role: string;
}): Promise<void> {
  if (actor) {
    if (actor.role !== "admin") {
      throw new Error("শুধুমাত্র প্রধান শিক্ষক এই কাজটি করতে পারবেন।");
    }
    return;
  }
  const session = getStoredSession();
  if (session) {
    const profile = await loadProfileLocal(session.id);
    if (profile && profile.role !== "admin") {
      throw new Error("শুধুমাত্র প্রধান শিক্ষক এই কাজটি করতে পারবেন।");
    }
  }
}

export async function approveUserLocal(
  userId: string,
  actor?: { role: string },
): Promise<void> {
  await assertAdminForUserApproval(actor);
  const users = await listLocalUsers();
  const target = users.find((u) => u.id === userId);
  if (!target) throw new Error("ব্যবহারকারী পাওয়া যায়নি");
  await saveUserToStore({
    ...target,
    approved: true,
    updatedAt: nowISO(),
  });
}

export async function rejectUserLocal(
  userId: string,
  actor?: { role: string },
): Promise<void> {
  await assertAdminForUserApproval(actor);
  const existingUsers = await listLocalUsers();
  const target = existingUsers.find((u) => u.id === userId);
  if (target && isPrimaryAdminEmail(target.email)) {
    throw new Error("মূল অ্যাডমিন অ্যাকাউন্ট মুছে ফেলা যাবে না।");
  }
  try {
    await db.users.delete(userId);
  } catch (err) {
    reportError(err, "localAuth.rejectUserLocal.idbFallback");
    const raw = localStorage.getItem(USERS_KEY_FALLBACK);
    const arr: LocalUser[] = raw ? JSON.parse(raw) : [];
    localStorage.setItem(
      USERS_KEY_FALLBACK,
      JSON.stringify(arr.filter((u) => u.id !== userId)),
    );
  }
}

/**
 * Permanent primary school admin email. Always granted approved admin status
 * across fresh installs, browser resets, and updates (password is still strictly verified).
 */
export const PRIMARY_ADMIN_EMAIL = "yusufdupsc1@gmail.com";

export function isPrimaryAdminEmail(email: string): boolean {
  return email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;
}

export interface MultiSchoolSignUpOptions {
  readonly mode: "create_school" | "join_school";
  readonly schoolCode?: string | undefined;
  readonly upazila?: string | undefined;
  readonly district?: string | undefined;
  readonly allowCloudSchoolCode?: boolean | undefined;
}

const SCHOOL_CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

function generateSchoolCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = "";
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += SCHOOL_CODE_ALPHABET[bytes[i]! % SCHOOL_CODE_ALPHABET.length];
  }
  return `sch-${suffix}`;
}

export async function signUpLocal(
  email: string,
  password: string,
  fullName: string,
  schoolName: string,
  untrustedOverrides?: Readonly<Record<string, unknown>>,
  multiSchool?: MultiSchoolSignUpOptions,
): Promise<{
  user: LocalAuthUser;
  profile: LocalProfile;
  pendingApproval?: boolean;
}> {
  if (
    untrustedOverrides &&
    ("role" in untrustedOverrides ||
      "approved" in untrustedOverrides ||
      "assignedClassIds" in untrustedOverrides ||
      "schoolId" in untrustedOverrides ||
      "school_id" in untrustedOverrides)
  ) {
    throw new AuthzError(
      {
        allow: false,
        reason: "সাইন-আপে নিজে থেকে ভূমিকা, স্কুল বা অনুমোদন নির্ধারণ করা যাবে না",
        code: "PRIVILEGE_ESCALATION",
      },
      "PRIVILEGE_ESCALATION",
    );
  }

  const trimmedEmail = email.trim().toLowerCase();
  const trimmedName = fullName.trim();
  const trimmedSchool = schoolName.trim();

  if (!trimmedEmail || !password || !trimmedName) {
    throw new Error("সব ফিল্ড পূরণ করুন");
  }
  if (password.length < 6) throw new Error("পাসওয়ার্ড কমপক্ষে ৬ অক্ষর হতে হবে");
  if (!trimmedEmail.includes("@")) throw new Error("সঠিক ইমেইল দিন");

  const existing = await findUserByEmail(trimmedEmail);
  if (existing)
    throw new Error("এই ইমেইল দিয়ে ইতিমধ্যে অ্যাকাউন্ট আছে। লগইন করুন।");

  const isCreateSchool = multiSchool?.mode === "create_school";
  const isJoinSchool = multiSchool?.mode === "join_school";
  const firstSetup = await isFirstRunSetup();

  let schoolId = "school";
  let existingSchool: School | undefined;

  if (isCreateSchool) {
    if (!trimmedSchool) {
      throw new Error("নতুন বিদ্যালয়ের নাম দিন");
    }
    let candidate = generateSchoolCode();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const collision = await db.school.get(candidate).catch(() => undefined);
      if (!collision) break;
      candidate = generateSchoolCode();
    }
    schoolId = candidate;
  } else {
    const requestedCode = isJoinSchool
      ? (multiSchool?.schoolCode?.trim().toLowerCase() ?? "")
      : "";
    schoolId = requestedCode || "school";
    try {
      existingSchool = await db.school.get(schoolId);
    } catch (err) {
      reportError(err, "localAuth.signUpLocal.schoolLookup");
    }
    if (
      requestedCode &&
      requestedCode !== "school" &&
      !existingSchool &&
      !multiSchool?.allowCloudSchoolCode
    ) {
      throw new Error(
        "এই স্কুল কোডটি পাওয়া যায়নি। বিদ্যালয়ের অ্যাডমিনের কাছ থেকে সঠিক কোডটি নিন।",
      );
    }
  }

  const hasNamedSchool = Boolean(existingSchool?.name?.trim());
  if (!isCreateSchool && firstSetup && !hasNamedSchool && !trimmedSchool) {
    throw new Error("সব ফিল্ড পূরণ করুন");
  }

  const passwordHash = await hashPassword(password);
  const userId = generateId();
  const grantAdmin =
    isCreateSchool ||
    (schoolId === "school" &&
      (firstSetup || isPrimaryAdminEmail(trimmedEmail)));
  const assignedRole: LocalUser["role"] = grantAdmin ? "admin" : "teacher";
  const approved = grantAdmin;
  const assignedClassIds: LocalUser["assignedClassIds"] = grantAdmin
    ? "all"
    : [];

  const school: School = existingSchool
    ? hasNamedSchool || !trimmedSchool
      ? existingSchool
      : { ...existingSchool, name: trimmedSchool }
    : {
        id: schoolId,
        name: trimmedSchool || "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
        village: "",
        postOffice: "",
        upazila: multiSchool?.upazila?.trim() ?? "",
        district: multiSchool?.district?.trim() ?? "",
        academicYear: "2026",
        session: "2026",
      };

  const user: LocalUser = {
    id: userId,
    email: trimmedEmail,
    fullName: trimmedName,
    passwordHash,
    role: assignedRole,
    approved,
    assignedClassIds,
    schoolId,
    createdAt: nowISO(),
    updatedAt: nowISO(),
    passwordChangedAt: nowISO(),
  };

  // Persist: school (only when missing or unnamed) + user atomically via Dexie transaction
  try {
    await db.transaction("rw", db.school, db.users, async () => {
      if (!existingSchool || (!hasNamedSchool && trimmedSchool)) {
        await db.school.put(school);
      }
      // Put directly inside the transaction so errors roll back cleanly instead of split-brain fallback.
      await db.users.put(user);
    });
  } catch (txErr) {
    reportError(txErr, "localAuth.signUpLocal.txFallback");
    if (!existingSchool || (!hasNamedSchool && trimmedSchool)) {
      try {
        await db.school.put(school);
      } catch (schoolPutErr) {
        reportError(schoolPutErr, "localAuth.signUpLocal.schoolFallback");
        const key = "bejkhonda-school-fallback";
        localStorage.setItem(key, JSON.stringify(school));
      }
    }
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
    role: assignedRole,
    approved,
    assignedClassIds,
    school_id: schoolId,
    school,
    created_at: user.createdAt,
    updated_at: user.updatedAt,
  };

  if (approved) {
    setStoredSession(authUser);
  }
  return { user: authUser, profile, pendingApproval: !approved };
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
    // Still hash to make timing indistinguishable (and fail closed if crypto.subtle missing)
    await hashPassword(password);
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

  // Seamless PBKDF2 v2 migration: upgrade legacy / v1 hash on first successful login
  if (needsUpgrade) {
    try {
      const upgradedHash = await hashPassword(password);
      await saveUserToStore({
        ...stored,
        passwordHash: upgradedHash,
        updatedAt: nowISO(),
      });
    } catch (upgradeErr) {
      reportError(upgradeErr, "localAuth.signInLocal.hashUpgrade");
    }
  }

  let effectiveStored = stored;
  if (
    isPrimaryAdminEmail(trimmedEmail) &&
    (stored.approved === false ||
      stored.role !== "admin" ||
      stored.assignedClassIds !== "all")
  ) {
    effectiveStored = {
      ...stored,
      role: "admin",
      approved: true,
      assignedClassIds: "all",
      updatedAt: nowISO(),
    };
    try {
      await saveUserToStore(effectiveStored);
    } catch (healErr) {
      reportError(healErr, "localAuth.signInLocal.primaryAdminHeal");
    }
  }

  if (effectiveStored.approved === false) {
    throw new Error(
      "আপনার অ্যাকাউন্ট এখনো অ্যাডমিনের অনুমোদনের অপেক্ষায় আছে। অনুমোদনের পর লগইন করুন।",
    );
  }

  // Successful login — clear attempt record
  recordSuccessfulLogin(trimmedEmail);

  // Load school
  let school: School | undefined;
  try {
    school = await db.school.get(stored.schoolId);
  } catch (err) {
    reportError(err, "localAuth.signInLocal.schoolLookup");
    school = undefined;
  }
  if (!school) {
    try {
      const raw = localStorage.getItem("bejkhonda-school-fallback");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.id === stored.schoolId) school = parsed;
      }
    } catch (fallbackErr) {
      reportError(fallbackErr, "localAuth.signInLocal.schoolFallbackParse");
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
    role: effectiveStored.role,
    approved: true,
    assignedClassIds:
      effectiveStored.assignedClassIds ??
      (effectiveStored.role === "teacher" ? [] : "all"),
    customPrivileges: effectiveStored.customPrivileges,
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
  } catch (err) {
    reportError(err, "localAuth.loadProfileLocal.idbFallback");
    // fallback scan
    try {
      const raw = localStorage.getItem(USERS_KEY_FALLBACK);
      if (raw) {
        const arr: LocalUser[] = JSON.parse(raw);
        user = arr.find((u) => u.id === userId);
      }
    } catch (fallbackErr) {
      reportError(fallbackErr, "localAuth.loadProfileLocal.storageFallback");
    }
  }
  if (!user || user.approved === false) {
    if (user?.approved === false) clearStoredSession();
    return null;
  }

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
  } catch (err) {
    reportError(err, "localAuth.loadProfileLocal.schoolLookup");
  }
  if (!school) {
    const raw = localStorage.getItem("bejkhonda-school-fallback");
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed.id === user.schoolId) school = parsed;
      } catch (parseErr) {
        reportError(parseErr, "localAuth.loadProfileLocal.schoolFallbackParse");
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
    approved: true,
    assignedClassIds:
      user.assignedClassIds ?? (user.role === "teacher" ? [] : "all"),
    customPrivileges: user.customPrivileges,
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
  } catch (err) {
    reportError(err, "localAuth.listLocalUsers.idbFallback");
    try {
      const raw = localStorage.getItem(USERS_KEY_FALLBACK);
      return raw ? (JSON.parse(raw) as LocalUser[]) : [];
    } catch (fallbackErr) {
      reportError(fallbackErr, "localAuth.listLocalUsers.storageFallback");
      return [];
    }
  }
}

/**
 * Hydrates or updates a verified cloud-authenticated user into the local Dexie
 * store so cross-device login and post-update recovery work seamlessly offline.
 */
export async function hydrateLocalUserFromCloud(params: {
  readonly id: string;
  readonly email: string;
  readonly password: string;
  readonly fullName: string;
  readonly role: LocalUser["role"];
  readonly approved: boolean;
  readonly assignedClassIds: number[] | "all";
  readonly customPrivileges?: LocalUser["customPrivileges"] | undefined;
  readonly schoolId: string;
}): Promise<{ user: LocalAuthUser; profile: LocalProfile }> {
  const trimmedEmail = params.email.trim().toLowerCase();
  const isPrimary = isPrimaryAdminEmail(trimmedEmail);
  const effectiveRole: LocalUser["role"] = isPrimary ? "admin" : params.role;
  const effectiveApproved = isPrimary ? true : params.approved;
  const effectiveClasses: LocalUser["assignedClassIds"] =
    effectiveRole === "admin" ||
    effectiveRole === "head_teacher" ||
    effectiveRole === "viewer"
      ? "all"
      : params.assignedClassIds;

  if (!effectiveApproved) {
    throw new Error(
      "আপনার অ্যাকাউন্ট এখনো অ্যাডমিনের অনুমোদনের অপেক্ষায় আছে। অনুমোদনের পর লগইন করুন।",
    );
  }

  const existing = await findUserByEmail(trimmedEmail);
  const passwordHash = await hashPassword(params.password);
  const now = nowISO();
  const userRecord: LocalUser = {
    id: existing?.id ?? params.id,
    email: trimmedEmail,
    fullName:
      params.fullName ||
      existing?.fullName ||
      trimmedEmail.split("@")[0] ||
      "শিক্ষক",
    passwordHash,
    role: effectiveRole,
    approved: true,
    assignedClassIds: effectiveClasses,
    ...(params.customPrivileges !== undefined
      ? { customPrivileges: params.customPrivileges }
      : existing?.customPrivileges !== undefined
        ? { customPrivileges: existing.customPrivileges }
        : {}),
    schoolId: params.schoolId || existing?.schoolId || "school",
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    passwordChangedAt: now,
    cloudSynced: true,
  };

  await saveUserToStore(userRecord);
  recordSuccessfulLogin(trimmedEmail);

  let school: School | undefined;
  try {
    school = await db.school.get(userRecord.schoolId);
  } catch {
    school = undefined;
  }
  if (!school) {
    school = {
      id: userRecord.schoolId,
      name: "বেজখণ্ড সঃ প্রাঃ বিদ্যালয়",
      village: "",
      postOffice: "",
      upazila: "",
      district: "",
      academicYear: "2026",
      session: "2026",
    };
    try {
      await db.school.put(school);
    } catch {
      // ignore if IDB unavailable
    }
  }

  const authUser: LocalAuthUser = {
    id: userRecord.id,
    email: userRecord.email,
    lastAuth: now,
  };
  const profile: LocalProfile = {
    id: userRecord.id,
    email: userRecord.email,
    full_name: userRecord.fullName,
    role: userRecord.role,
    approved: true,
    assignedClassIds: userRecord.assignedClassIds,
    customPrivileges: userRecord.customPrivileges,
    school_id: userRecord.schoolId,
    school,
    created_at: userRecord.createdAt,
    updated_at: userRecord.updatedAt,
  };
  setStoredSession(authUser);
  return { user: authUser, profile };
}

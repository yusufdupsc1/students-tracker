/**
 * Local Auth — 100% in-browser (IndexedDB via Dexie + localStorage session).
 * No external service, no network.
 *
 * - Users are stored in the Dexie table `users` (unique email).
 * - Session is stored in localStorage under `bejkhonda-session`.
 * - Passwords are hashed with SHA-256 over `${email}::${password}` — the email
 *   is ALWAYS part of the hash input, for both signup and sign-in.
 */

import { db, type LocalUser } from '../db/schema'
import type { School } from '../types'

const SESSION_KEY = 'bejkhonda-session'
const USERS_KEY_FALLBACK = 'bejkhonda-users-fallback' // used only if IndexedDB is blocked
const SCHOOL_KEY_FALLBACK = 'bejkhonda-school-fallback'

export interface LocalAuthUser {
  id: string
  email: string
}

export interface LocalProfile {
  id: string
  email: string
  full_name: string
  role: 'admin' | 'teacher' | 'viewer'
  school_id: string
  school: School
  created_at: string
  updated_at: string
}

// ---------- crypto helpers ----------

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * SHA-256 of `${salt}::${password}` (salt = email, lowercased).
 * Falls back to a weak non-cryptographic hash only in environments without
 * WebCrypto (test runner); it keeps deterministic behavior for tests.
 */
export async function hashPassword(password: string, salt: string = ''): Promise<string> {
  const payload = salt ? `${salt.toLowerCase()}::${password}` : password
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload))
    return toHex(buf)
  }
  let h = 0
  for (let i = 0; i < payload.length; i++) h = (Math.imul(31, h) + payload.charCodeAt(i)) | 0
  return `fallback-${Math.abs(h).toString(16)}-${btoa(password).slice(0, 12)}`
}

export function generateId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function nowISO(): string {
  return new Date().toISOString()
}

// ---------- session ----------

export function getStoredSession(): LocalAuthUser | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed?.id && parsed?.email) return parsed as LocalAuthUser
    return null
  } catch {
    return null
  }
}

export function setStoredSession(user: LocalAuthUser): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(user))
}

export function clearStoredSession(): void {
  localStorage.removeItem(SESSION_KEY)
}

// ---------- storage helpers (Dexie first, localStorage fallback) ----------

async function findUserByEmail(email: string): Promise<LocalUser | undefined> {
  const lowered = email.trim().toLowerCase()
  try {
    return await db.users.where('email').equals(lowered).first()
  } catch {
    // IndexedDB may be blocked (private mode) — fall back to localStorage.
    try {
      const raw = localStorage.getItem(USERS_KEY_FALLBACK)
      const arr: LocalUser[] = raw ? JSON.parse(raw) : []
      return arr.find((u) => u.email === lowered)
    } catch {
      return undefined
    }
  }
}

async function saveUserToStore(user: LocalUser): Promise<void> {
  try {
    await db.users.put(user)
  } catch {
    const raw = localStorage.getItem(USERS_KEY_FALLBACK)
    const arr: LocalUser[] = raw ? JSON.parse(raw) : []
    const idx = arr.findIndex((u) => u.email === user.email)
    if (idx >= 0) arr[idx] = user
    else arr.push(user)
    localStorage.setItem(USERS_KEY_FALLBACK, JSON.stringify(arr))
  }
}

function fallbackSchool(schoolId: string): School {
  return {
    id: schoolId,
    name: 'বেজখণ্ড সঃ প্রাঃ বিদ্যালয়',
    village: '',
    postOffice: '',
    upazila: '',
    district: ''
  }
}

async function loadSchool(schoolId: string): Promise<School> {
  try {
    const school = await db.school.get(schoolId)
    if (school) return school
  } catch {
    // fall through to localStorage fallback
  }
  try {
    const raw = localStorage.getItem(SCHOOL_KEY_FALLBACK)
    if (raw) {
      const parsed = JSON.parse(raw) as School
      if (parsed.id === schoolId) return parsed
    }
  } catch {
    // fall through
  }
  return fallbackSchool(schoolId)
}

function toProfile(user: LocalUser, school: School): LocalProfile {
  return {
    id: user.id,
    email: user.email,
    full_name: user.fullName,
    role: user.role,
    school_id: user.schoolId,
    school,
    created_at: user.createdAt,
    updated_at: user.updatedAt
  }
}

// ---------- public API ----------

export async function signUpLocal(
  email: string,
  password: string,
  fullName: string,
  schoolName: string
): Promise<{ user: LocalAuthUser; profile: LocalProfile }> {
  const trimmedEmail = email.trim().toLowerCase()
  const trimmedName = fullName.trim()
  const trimmedSchool = schoolName.trim()

  if (!trimmedEmail || !password || !trimmedName || !trimmedSchool) {
    throw new Error('সব ফিল্ড পূরণ করুন')
  }
  if (password.length < 6) throw new Error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষর হতে হবে')
  if (!trimmedEmail.includes('@')) throw new Error('সঠিক ইমেইল দিন')

  const existing = await findUserByEmail(trimmedEmail)
  if (existing) throw new Error('এই ইমেইল দিয়ে ইতিমধ্যে অ্যাকাউন্ট আছে। লগইন করুন।')

  const passwordHash = await hashPassword(password, trimmedEmail)
  // Single local school per device: fixed 'school' id (aligns with seeding).
  const schoolId = 'school'

  let school = await loadSchool(schoolId).catch(() => fallbackSchool(schoolId))
  school = { ...school, name: trimmedSchool }

  const user: LocalUser = {
    id: generateId(),
    email: trimmedEmail,
    fullName: trimmedName,
    passwordHash,
    role: 'admin',
    schoolId,
    createdAt: nowISO(),
    updatedAt: nowISO()
  }

  await db.transaction('rw', db.school, db.users, async () => {
    await db.school.put(school)
    await saveUserToStore(user)
  }).catch(async () => {
    // IndexedDB unavailable — mirror to localStorage so the account still works.
    await db.school.put(school).catch(() => {
      localStorage.setItem(SCHOOL_KEY_FALLBACK, JSON.stringify(school))
    })
    await saveUserToStore(user)
  })

  const authUser: LocalAuthUser = { id: user.id, email: trimmedEmail }
  setStoredSession(authUser)
  return { user: authUser, profile: toProfile(user, school) }
}

export async function signInLocal(
  email: string,
  password: string
): Promise<{ user: LocalAuthUser; profile: LocalProfile }> {
  const trimmedEmail = email.trim().toLowerCase()
  if (!trimmedEmail || !password) throw new Error('ইমেইল ও পাসওয়ার্ড দিন')

  const stored = await findUserByEmail(trimmedEmail)
  if (!stored) throw new Error('অ্যাকাউন্ট পাওয়া যায়নি। সাইন আপ করুন।')

  // Same salt as signup (email) — without this, sign-in could never match.
  const hash = await hashPassword(password, trimmedEmail)
  if (hash !== stored.passwordHash) throw new Error('পাসওয়ার্ড ভুল হয়েছে।')

  const school = await loadSchool(stored.schoolId)
  const authUser: LocalAuthUser = { id: stored.id, email: stored.email }
  setStoredSession(authUser)
  return { user: authUser, profile: toProfile(stored, school) }
}

export async function loadProfileLocal(userId: string): Promise<LocalProfile | null> {
  let user: LocalUser | undefined
  try {
    user = await db.users.get(userId)
  } catch {
    try {
      const raw = localStorage.getItem(USERS_KEY_FALLBACK)
      if (raw) user = (JSON.parse(raw) as LocalUser[]).find((u) => u.id === userId)
    } catch {
      user = undefined
    }
  }
  if (!user) return null

  const school = await loadSchool(user.schoolId)
  return toProfile(user, school)
}

export async function signOutLocal(): Promise<void> {
  clearStoredSession()
}

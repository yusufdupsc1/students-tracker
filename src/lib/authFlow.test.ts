import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '../db/schema'
import {
  signUpLocal,
  signInLocal,
  signInDemoLocal,
  hashPassword,
  clearStoredSession,
  findUserByEmail,
} from './localAuth'

describe('auth flow (signup -> signin roundtrip)', () => {
  beforeEach(async () => {
    await db.users.clear()
    await db.school.clear()
    localStorage.clear()
    clearStoredSession()
  })

  it('can sign in after signing up (salted hash must match)', async () => {
    // Regression test for the P0 bug where signUp hashed WITH salt but
    // signIn hashed WITHOUT salt, so every login failed.
    await signUpLocal('teacher@example.edu.bd', 'secret123', 'Test Teacher', 'Test School')
    clearStoredSession()
    const { user, profile } = await signInLocal('teacher@example.edu.bd', 'secret123')
    expect(user.email).toBe('teacher@example.edu.bd')
    expect(profile.full_name).toBe('Test Teacher')
    expect(profile.school.name).toBe('Test School')
  })

  it('rejects wrong password', async () => {
    await signUpLocal('teacher@example.edu.bd', 'secret123', 'Test Teacher', 'Test School')
    await expect(signInLocal('teacher@example.edu.bd', 'wrongpass')).rejects.toThrow()
  })

  it('email matching is case-insensitive', async () => {
    await signUpLocal('Teacher@Example.edu.bd', 'secret123', 'Test Teacher', 'Test School')
    clearStoredSession()
    const { user } = await signInLocal('TEACHER@example.edu.bd', 'secret123')
    expect(user.email).toBe('teacher@example.edu.bd')
  })

  it('demo login creates the account on first use and is idempotent', async () => {
    const first = await signInDemoLocal()
    expect(first.user.email).toBe('demo@bejkhonda.edu.bd')
    expect(first.profile.school).toBeDefined()
    clearStoredSession()
    const second = await signInDemoLocal()
    expect(second.user.id).toBe(first.user.id)
  })

  it('upgrades legacy unsalted hashes on login', async () => {
    // Simulate an account created before salting existed.
    await db.users.put({
      id: 'legacy-1',
      email: 'legacy@example.edu.bd',
      fullName: 'Legacy User',
      passwordHash: await hashPassword('legacy123'),
      role: 'admin',
      schoolId: 'school',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
    const { user } = await signInLocal('legacy@example.edu.bd', 'legacy123')
    expect(user.email).toBe('legacy@example.edu.bd')
    // Hash must now be the salted variant
    const stored = await findUserByEmail('legacy@example.edu.bd')
    expect(stored?.passwordHash).toBe(await hashPassword('legacy123', 'legacy@example.edu.bd'))
  })
})

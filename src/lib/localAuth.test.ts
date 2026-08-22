import { describe, it, expect, beforeEach } from 'vitest'
import { hashPassword, signUpLocal, signInLocal, getStoredSession, clearStoredSession } from './localAuth'
import { db } from '../db/schema'

describe('localAuth hashPassword', () => {
  it('hashes consistently with same salt', async () => {
    const h1 = await hashPassword('secret123', 'test@example.com')
    const h2 = await hashPassword('secret123', 'test@example.com')
    expect(h1).toBe(h2)
  })
  it('different salts produce different hashes', async () => {
    const h1 = await hashPassword('secret123', 'a@example.com')
    const h2 = await hashPassword('secret123', 'b@example.com')
    expect(h1).not.toBe(h2)
  })
  it('hashes without salt for backward compat', async () => {
    const h = await hashPassword('secret123')
    expect(h.length).toBeGreaterThan(10)
  })
  it('salt is case-insensitive', async () => {
    const h1 = await hashPassword('secret123', 'TEST@EXAMPLE.COM')
    const h2 = await hashPassword('secret123', 'test@example.com')
    expect(h1).toBe(h2)
  })
})

describe('localAuth signup → sign-in round trip', () => {
  const email = 'teacher@bejkhonda.edu.bd'
  const password = 'secret123'

  beforeEach(async () => {
    await db.users.clear()
    await db.school.clear()
    clearStoredSession()
  })

  it('a freshly signed-up user can sign in with the same credentials', async () => {
    // Regression: sign-in must hash with the SAME salt (email) as signup,
    // otherwise the stored hash never matches and login always fails.
    await signUpLocal(email, password, 'মোঃ কামরুল হাসান', 'বেজখণ্ড সঃ প্রাঃ বিদ্যালয়')
    clearStoredSession()

    const { user, profile } = await signInLocal(email, password)
    expect(user.email).toBe(email)
    expect(profile.full_name).toBe('মোঃ কামরুল হাসান')
    expect(getStoredSession()?.email).toBe(email)
  })

  it('rejects a wrong password after signup', async () => {
    await signUpLocal(email, password, 'মোঃ কামরুল হাসান', 'বেজখণ্ড সঃ প্রাঃ বিদ্যালয়')
    clearStoredSession()
    await expect(signInLocal(email, 'wrongpass')).rejects.toThrow('পাসওয়ার্ড ভুল হয়েছে।')
  })

  it('rejects an unknown account', async () => {
    await expect(signInLocal('nobody@bejkhonda.edu.bd', 'whatever')).rejects.toThrow(
      'অ্যাকাউন্ট পাওয়া যায়নি। সাইন আপ করুন।'
    )
  })

  it('signing up twice with the same email fails', async () => {
    await signUpLocal(email, password, 'প্রথম', 'বেজখণ্ড সঃ প্রাঃ বিদ্যালয়')
    await expect(
      signUpLocal(email, password, 'দ্বিতীয়', 'বেজখণ্ড সঃ প্রাঃ বিদ্যালয়')
    ).rejects.toThrow('ইতিমধ্যে অ্যাকাউন্ট আছে')
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../db/schema'
import {
  APP_VERSION,
  applyAutoResetOnVersionChange,
  performManualReset,
  resetSideEffects,
  wipeAllLocalData,
} from './factoryReset'
import type { Student } from '../types'

const VERSION_KEY = 'bejkhonda-app-version'

function makeStudent(id: string): Student {
  const roll = Number(id.split('_')[1] ?? 1)
  return { id, classId: 1, roll, name: 'পরীক্ষা', marks: {} }
}

/** Reopen first: a wipe deletes+closes the shared Dexie instance (in the real
 * app the page reloads instead). db.open() is a no-op when already open. */
async function studentCount(): Promise<number> {
  await db.open()
  return db.students.count()
}

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  // jsdom cannot navigate — stub the side effects instead.
  vi.spyOn(resetSideEffects, 'scheduleReload').mockImplementation(() => {})
  vi.spyOn(resetSideEffects, 'navigate').mockImplementation(() => {})
  // Previous test may have deleted the DB — make sure the instance is usable.
  await db.open()
})

afterEach(async () => {
  vi.restoreAllMocks()
  // Drop whatever DB state the test left behind so tests stay isolated.
  try {
    await db.delete()
  } catch {
    /* ignore */
  }
})

describe('applyAutoResetOnVersionChange', () => {
  it('treats a browser with no version and no legacy keys as first install', async () => {
    localStorage.setItem('theme', 'dark') // non-app key must NOT trigger a reset
    await db.students.put(makeStudent('1_1'))

    const wasReset = await applyAutoResetOnVersionChange()

    expect(wasReset).toBe(false)
    expect(resetSideEffects.scheduleReload).not.toHaveBeenCalled()
    expect(localStorage.getItem(VERSION_KEY)).toBe(APP_VERSION)
    expect(await studentCount()).toBe(1)
  })

  it('is a no-op when the saved version matches the deployed one', async () => {
    localStorage.setItem(VERSION_KEY, APP_VERSION)
    localStorage.setItem('bejkhonda-session', '{"id":"u1","email":"a@b.c"}')
    await db.students.put(makeStudent('1_2'))

    const wasReset = await applyAutoResetOnVersionChange()

    expect(wasReset).toBe(false)
    expect(localStorage.getItem('bejkhonda-session')).not.toBeNull()
    expect(await studentCount()).toBe(1)
  })

  it('wipes everything and reloads when the version has changed', async () => {
    localStorage.setItem(VERSION_KEY, '0.0.1-old')
    localStorage.setItem('bejkhonda-session', '{"id":"u1","email":"a@b.c"}')
    sessionStorage.setItem('temp-ui', 'x')
    await db.students.put(makeStudent('1_3'))

    const wasReset = await applyAutoResetOnVersionChange()

    expect(wasReset).toBe(true)
    expect(resetSideEffects.scheduleReload).toHaveBeenCalled()
    // Version re-stamped, everything else gone.
    expect(localStorage.getItem(VERSION_KEY)).toBe(APP_VERSION)
    expect(localStorage.getItem('bejkhonda-session')).toBeNull()
    expect(sessionStorage.getItem('temp-ui')).toBeNull()
    expect(await studentCount()).toBe(0)
  })

  it('resets legacy browsers that predate version tracking', async () => {
    // No VERSION_KEY, but Supabase-era + old app keys and data present.
    localStorage.setItem('sb-access-token', 'legacy')
    localStorage.setItem('bejkhonda-users-fallback', '[]')
    await db.students.put(makeStudent('1_4'))

    const wasReset = await applyAutoResetOnVersionChange()

    expect(wasReset).toBe(true)
    expect(localStorage.getItem(VERSION_KEY)).toBe(APP_VERSION)
    expect(localStorage.getItem('sb-access-token')).toBeNull()
    expect(await studentCount()).toBe(0)
  })

  it('does not reset twice for the same deploy', async () => {
    localStorage.setItem(VERSION_KEY, '0.0.1-old')
    expect(await applyAutoResetOnVersionChange()).toBe(true)
    // After the wipe the version is stamped, so a second pass is a no-op.
    expect(await applyAutoResetOnVersionChange()).toBe(false)
    expect(resetSideEffects.scheduleReload).toHaveBeenCalledTimes(1)
  })
})

describe('performManualReset', () => {
  it('wipes all storage and redirects to signup', async () => {
    localStorage.setItem(VERSION_KEY, APP_VERSION)
    localStorage.setItem('bejkhonda-session', '{"id":"u1","email":"a@b.c"}')
    sessionStorage.setItem('temp-ui', 'x')
    await db.students.put(makeStudent('1_5'))

    await performManualReset()

    expect(resetSideEffects.navigate).toHaveBeenCalledWith('/signup')
    expect(localStorage.getItem('bejkhonda-session')).toBeNull()
    expect(sessionStorage.getItem('temp-ui')).toBeNull()
    expect(await studentCount()).toBe(0)
    // Manual reset also stamps the current version so the next boot is calm.
    expect(localStorage.getItem(VERSION_KEY)).toBe(APP_VERSION)
  })
})

describe('wipeAllLocalData', () => {
  it('clears localStorage and sessionStorage', async () => {
    localStorage.setItem('bejkhonda-recent-searches', '[]')
    localStorage.setItem('theme', 'light')
    sessionStorage.setItem('scratch', '1')

    await wipeAllLocalData()

    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })
})

import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '../db/schema'
import { SCHOOL_ID, stampSchoolId, normalizeSchoolId } from './schoolScope'
import { applyImport } from './importXlsx'
import { applyBackup, buildBackup } from './backup'

describe('schoolScope', () => {
  beforeEach(async () => {
    await db.school.clear()
    await db.classes.clear()
    await db.students.clear()
    await db.gradingScale.clear()
    await db.mtrRecords.clear()
  })

  it('stampSchoolId fills missing ids and keeps existing ones', () => {
    const rows = stampSchoolId([{ id: 1 }, { id: 2, schoolId: 'other' }])
    expect(rows[0].schoolId).toBe(SCHOOL_ID)
    expect(rows[1].schoolId).toBe('other')
    expect(stampSchoolId(undefined)).toEqual([])
  })

  it('applyImport stamps schoolId so rows stay visible to filtered queries', async () => {
    await applyImport({
      school: { id: 'school', name: 'S', village: '', postOffice: '', upazila: '', district: '' },
      gradingScale: [{ minPercent: 0, gpa: 0, grade: 'F', remark: '' }],
      classes: [{ id: 1, name: 'One', subjects: [{ id: 'm', name: 'Math', fullMarks: 100 }] }],
      students: [{ id: '1_1', classId: 1, roll: 1, name: 'Asha', marks: {} }],
      issues: [],
    })
    // Every page queries with where('schoolId').equals(SCHOOL_ID) — unstamped
    // rows are invisible, which used to blank the whole app after an import.
    expect(await db.students.where('schoolId').equals(SCHOOL_ID).count()).toBe(1)
    expect(await db.classes.where('schoolId').equals(SCHOOL_ID).count()).toBe(1)
    expect(await db.gradingScale.where('schoolId').equals(SCHOOL_ID).count()).toBe(1)
  })

  it('applyBackup stamps schoolId and drops malformed rows', async () => {
    const backup = await buildBackup()
    const json = JSON.stringify({
      ...backup,
      classes: [
        { id: 1, name: 'One', subjects: [] },
        { nope: true },
      ],
      students: [
        { id: '1_1', classId: 1, roll: 1, name: 'Asha', marks: {} },
        { name: '' },
        null,
      ],
    })
    await applyBackup(json)
    expect(await db.students.where('schoolId').equals(SCHOOL_ID).count()).toBe(1)
    expect(await db.classes.where('schoolId').equals(SCHOOL_ID).count()).toBe(1)
  })

  it('normalizeSchoolId is a safe no-op on already-stamped data', async () => {
    // NOTE: fake-indexeddb refuses to store rows that miss an indexed key
    // (real IndexedDB allows it), so a legacy unstamped row cannot be
    // constructed in this environment. The heal path (filter !schoolId +
    // update) is exercised in production; here we assert the common path.
    await db.students.put({ id: '1_1', classId: 1, roll: 1, name: 'New', marks: {}, schoolId: SCHOOL_ID })
    const fixed = await normalizeSchoolId()
    expect(fixed).toBe(0)
    expect(await db.students.where('schoolId').equals(SCHOOL_ID).count()).toBe(1)
  })
})

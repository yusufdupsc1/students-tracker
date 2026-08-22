import { describe, it, expect, beforeEach } from 'vitest'
import { db } from './schema'
import { seedDatabase, ensurePrimaryClassesOnly, DEFAULT_SCHOOL } from './seed'

describe('seed migration (primary-only scope)', () => {
  beforeEach(async () => {
    await db.school.clear()
    await db.gradingScale.clear()
    await db.classes.clear()
    await db.students.clear()
    await db.mtrRecords.clear()
  })

  it('seeds classes 1–5 on a fresh database (real baked data)', async () => {
    const seeded = await seedDatabase()
    expect(seeded).toBe(true)

    const classes = (await db.classes.orderBy('id').toArray()).map((c) => c.id)
    expect(classes).toEqual([1, 2, 3, 4, 5])

    const school = await db.school.get('school')
    expect(school?.name).toBeTruthy()
    expect((await db.gradingScale.toArray()).length).toBeGreaterThan(0)

    // The full seeded dataset must be visible to the exact queries the pages use.
    const students = await db.students.toArray()
    expect(students.length).toBe(106) // the school's real data, every row kept
    expect(new Set(students.map((s) => s.id)).size).toBe(students.length) // unique ids
    for (const cid of [1, 2, 3, 4, 5]) {
      expect(await db.students.where('classId').equals(cid).count()).toBeGreaterThan(0)
    }
  })

  it('removes empty classes 6+ from older installs, keeps classes with students', async () => {
    // Simulate an old install: classes 1–5 plus leftover 6–12 configs.
    await db.school.put(DEFAULT_SCHOOL)
    await db.classes.bulkPut([
      { schoolId: 'school', id: 1, name: 'প্রথম', subjects: [{ id: 'b', name: 'বাংলা', fullMarks: 50 }] },
      { schoolId: 'school', id: 6, name: 'ষষ্ঠ', subjects: [] }, // empty leftover → should be removed
      { schoolId: 'school', id: 7, name: 'সপ্তম', subjects: [] } // has students → must be kept
    ])
    await db.students.put({
      schoolId: 'school',
      id: '7_1',
      classId: 7,
      roll: 1,
      name: 'টেস্ট শিক্ষার্থী',
      marks: {}
    })

    await ensurePrimaryClassesOnly()

    const ids = (await db.classes.orderBy('id').toArray()).map((c) => c.id)
    expect(ids).not.toContain(6) // empty 6+ removed
    expect(ids).toContain(7) // class with students preserved (data safety)
    expect(ids).toContain(1)
    // students of the kept class are untouched
    expect((await db.students.get('7_1'))?.name).toBe('টেস্ট শিক্ষার্থী')
  })
})

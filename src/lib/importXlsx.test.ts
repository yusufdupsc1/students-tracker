import { describe, it, expect, beforeEach, vi } from 'vitest'
import { db } from '../db/schema'
import type { WorkBook } from 'xlsx'

vi.mock('xlsx', () => ({
  utils: {
    encode_cell: ({ r, c }: { r: number; c: number }) => String.fromCharCode(65 + c) + (r + 1),
  },
}))

import { importXlsxFile, parseWorkbook } from './importXlsx'

async function clearDomain() {
  await db.school.clear()
  await db.gradingScale.clear()
  await db.classes.clear()
  await db.students.clear()
  await db.mtrRecords.clear()
}

const makeSheet = (rows: unknown[][]): any => {
  const ws: any = {}
  let maxCols = 0
  rows.forEach((row, r) => {
    maxCols = Math.max(maxCols, row.length)
    row.forEach((v, c) => {
      const key = String.fromCharCode(65 + c) + (r + 1)
      ws[key] = { v }
    })
  })
  ws['!ref'] = `A1:${String.fromCharCode(64 + maxCols)}${rows.length}`
  return ws
}

describe('importXlsx', () => {
  beforeEach(async () => {
    await clearDomain()
  })

  describe('parseWorkbook', () => {
    it('missing Settings sheet adds an issue but still returns structure', async () => {
      const wb: any = { Sheets: { প্রথম: makeSheet([]) }, SheetNames: ['প্রথম'] }
      const result = await parseWorkbook(wb as unknown as WorkBook)
      expect(result.issues.some((i) => i.includes('Settings'))).toBe(true)
      expect(Array.isArray(result.classes)).toBe(true)
      expect(Array.isArray(result.students)).toBe(true)
    })

    it('subject parsing stops at first empty label; fullMarks 0 => inactive', async () => {
      const rows: unknown[][] = [[], [], [], [], [], []]
      rows[4][6] = 'বাংলা'
      rows[4][7] = ''
      rows[3][6] = 50
      rows[3][7] = 50
      const wb: any = { Sheets: { প্রথম: makeSheet(rows) }, SheetNames: ['প্রথম'] }
      const result = await parseWorkbook(wb as unknown as WorkBook)
      expect(result.classes[0].subjects.length).toBe(1)
      expect(result.classes[0].subjects[0].fullMarks).toBe(50)
    })

    it('student without roll gets issue and per-class max+1 fallback roll', async () => {
      const rows: unknown[][] = [[], [], [], [], [], [], []]
      rows[4][6] = 'বাংলা'
      rows[4][7] = 'English'
      rows[3][6] = 50
      rows[3][7] = 50
      rows[5][3] = 'আলী'
      rows[5][1] = ''
      rows[5][6] = 40
      rows[5][7] = 30
      const wb: any = { Sheets: { প্রথম: makeSheet(rows) }, SheetNames: ['প্রথম'] }
      const result = await parseWorkbook(wb as unknown as WorkBook)
      expect(result.issues.some((i) => i.includes('রোল নেই'))).toBe(true)
      expect(result.students[0].roll).toBe(1)
      expect(result.students[0].marks['বাংলা']).toBe(40)
      expect(result.students[0].marks['English']).toBe(30)
    })

    it('blank cell => null not 0', async () => {
      const rows: unknown[][] = [[], [], [], [], [], []]
      rows[4][6] = 'বাংলা'
      rows[3][6] = 50
      rows[5][6] = ''
      rows[5][3] = 'বছু'
      rows[5][1] = 1
      const wb: any = { Sheets: { প্রথম: makeSheet(rows) }, SheetNames: ['প্রথম'] }
      const result = await parseWorkbook(wb as unknown as WorkBook)
      expect(result.students[0].marks['বাংলা']).toBeNull()
    })

    it('student without roll gets issue and per-class max+1 fallback roll', async () => {
      const rows: unknown[][] = [[], [], [], [], [], []]
      rows[3][6] = 'বাংলা'
      rows[3][7] = 'English'
      rows[2][6] = 50
      rows[2][7] = 50
      rows[5][3] = 'আলী'
      rows[5][1] = ''
      rows[5][6] = 40
      rows[5][7] = 30
      const wb: any = { Sheets: { প্রথম: makeSheet(rows) }, SheetNames: ['প্রথম'] }
      const result = await parseWorkbook(wb as unknown as WorkBook)
      expect(result.issues.some((i) => i.includes('রোল নেই'))).toBe(true)
      expect(result.students[0].roll).toBe(1)
      expect(result.students[0].marks['বাংলা']).toBe(40)
      expect(result.students[0].marks['English']).toBe(30)
    })

    it('blank cell => null not 0', async () => {
      const rows: unknown[][] = [[], [], [], [], [], []]
      rows[3][6] = 'বাংলা'
      rows[2][6] = 50
      rows[5][6] = ''
      rows[5][3] = 'বছু'
      rows[5][1] = 1
      const wb: any = { Sheets: { প্রথম: makeSheet(rows) }, SheetNames: ['প্রথম'] }
      const result = await parseWorkbook(wb as unknown as WorkBook)
      expect(result.students[0].marks['বাংলা']).toBeNull()
    })
  })

  describe('applyImport preserves MTR records', () => {
    it('does not clear existing mtrRecords', async () => {
      await db.mtrRecords.bulkPut([{ id: 'm1', studentId: '1_1', classId: 1, roll: 1, banglaReading: 'yes', mathFourRules: 'no', englishReading: 'unassessed', schoolId: 'school' }])
      const { applyImport } = await import('./importXlsx')
      await applyImport({ school: { id: 'school', name: 'X', village: '', postOffice: '', upazila: '', district: '' }, gradingScale: [], classes: [{ id: 1, name: 'প্রথম', subjects: [] }], students: [], issues: [] })
      const count = await db.mtrRecords.count()
      expect(count).toBe(1)
    })
  })
})

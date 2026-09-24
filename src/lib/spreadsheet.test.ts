import { describe, it, expect } from 'vitest'
import {
  validateMarkValue,
  parseMarkInput,
  parseSpreadsheetPaste,
  calculateSpreadsheetStats,
  applyBulkMarksOperation
} from './spreadsheet'
import type { Student, ClassConfig, GradingScaleRow } from '../types'

describe('Spreadsheet Domain Logic & Bulk Marks Operations', () => {
  it('validates marks against subject full marks', () => {
    expect(validateMarkValue(null, 100).valid).toBe(true)
    expect(validateMarkValue(85, 100).valid).toBe(true)
    expect(validateMarkValue(0, 50).valid).toBe(true)
    expect(validateMarkValue(50, 50).valid).toBe(true)
    expect(validateMarkValue(-5, 50).valid).toBe(false)
    expect(validateMarkValue(55, 50).valid).toBe(false)
  })

  it('parses mark string input accurately with error feedback', () => {
    expect(parseMarkInput('', 50)).toEqual({ value: null, valid: true })
    expect(parseMarkInput('  —  ', 50)).toEqual({ value: null, valid: true })
    expect(parseMarkInput('42', 50)).toEqual({ value: 42, valid: true })
    expect(parseMarkInput('99', 50).valid).toBe(false)
    expect(parseMarkInput('abc', 50).valid).toBe(false)
    expect(parseMarkInput('-10', 50).valid).toBe(false)
  })

  it('parses pasted TSV and CSV spreadsheet text across rows and subjects', () => {
    const text = '45\t48\t40\n35\t30\t25'
    const subjects = ['বাংলা', 'ইংরেজি', 'গণিত']
    const parsed = parseSpreadsheetPaste(text, subjects)

    expect(parsed.length).toBe(2)
    expect(parsed[0]['বাংলা']).toBe(45)
    expect(parsed[0]['ইংরেজি']).toBe(48)
    expect(parsed[0]['গণিত']).toBe(40)
    expect(parsed[1]['বাংলা']).toBe(35)
    expect(parsed[1]['গণিত']).toBe(25)

    // CSV format
    const csv = '20,30,40\n50,45,35'
    const parsedCsv = parseSpreadsheetPaste(csv, subjects)
    expect(parsedCsv.length).toBe(2)
    expect(parsedCsv[0]['বাংলা']).toBe(20)
    expect(parsedCsv[1]['গণিত']).toBe(35)

    // Empty or malformed input
    expect(parseSpreadsheetPaste('', subjects)).toEqual([])
    expect(parseSpreadsheetPaste('   ', subjects)).toEqual([])
  })

  it('handles negative or invalid values in pasted text gracefully', () => {
    const text = '45\t-10\tabc\n\t—\t50'
    const subjects = ['বাংলা', 'ইংরেজি', 'গণিত']
    const parsed = parseSpreadsheetPaste(text, subjects)

    expect(parsed.length).toBe(2)
    expect(parsed[0]['বাংলা']).toBe(45)
    expect(parsed[0]['ইংরেজি']).toBe(null) // negative -> null
    expect(parsed[0]['গণিত']).toBe(null) // abc -> null
    expect(parsed[1]['বাংলা']).toBe(null) // blank -> null
    expect(parsed[1]['ইংরেজি']).toBe(null) // em-dash -> null
    expect(parsed[1]['গণিত']).toBe(50)
  })

  it('computes class and subject level summary statistics accurately', () => {
    const cls: ClassConfig = {
      id: 1,
      name: 'প্রথম',
      subjects: [
        { id: 'bangla', name: 'বাংলা', fullMarks: 50 },
        { id: 'math', name: 'গণিত', fullMarks: 50 }
      ]
    }

    const scale: GradingScaleRow[] = [
      { minPercent: 0, gpa: 0, grade: 'F', remark: 'অনুত্তীর্ণ' },
      { minPercent: 33, gpa: 2, grade: 'D', remark: 'পাস' },
      { minPercent: 40, gpa: 2.5, grade: 'C', remark: 'চলনসই' },
      { minPercent: 50, gpa: 3, grade: 'B', remark: 'ভালো' },
      { minPercent: 60, gpa: 3.5, grade: 'A-', remark: 'উন্নত' },
      { minPercent: 70, gpa: 4, grade: 'A', remark: 'খুব ভালো' },
      { minPercent: 80, gpa: 5, grade: 'A+', remark: 'অসাধারণ' }
    ]

    const students: Student[] = [
      { id: '1_1', classId: 1, roll: 1, name: 'রহিম', marks: { বাংলা: 45, গণিত: 40 } },
      { id: '1_2', classId: 1, roll: 2, name: 'করিম', marks: { বাংলা: 10, গণিত: 12 } }, // Fail
      { id: '1_3', classId: 1, roll: 3, name: 'সালমা', marks: { বাংলা: 40, গণিত: null } } // Incomplete
    ]

    const stats = calculateSpreadsheetStats(students, cls, scale, 'term1')
    expect(stats.totalStudents).toBe(3)
    expect(stats.completedCount).toBe(2)
    expect(stats.incompleteCount).toBe(1)
    expect(stats.passedCount).toBe(1)
    expect(stats.failedCount).toBe(1)
    expect(stats.highestTotal).toBe(85)
    expect(stats.lowestTotal).toBe(22)
    expect(stats.passRatePct).toBe(50) // 1 out of 2 completed
    expect(stats.subjectStats.find((s) => s.name === 'বাংলা')?.entered).toBe(3)
    expect(stats.subjectStats.find((s) => s.name === 'গণিত')?.entered).toBe(2)
  })

  it('handles empty class configuration in calculateSpreadsheetStats', () => {
    const emptyCls: ClassConfig = { id: 1, name: 'প্রথম', subjects: [] }
    const emptyStats = calculateSpreadsheetStats([], emptyCls, [], 'term1')
    expect(emptyStats.totalStudents).toBe(0)
    expect(emptyStats.completedCount).toBe(0)
    expect(emptyStats.passRatePct).toBe(0)
  })

  it('applies bulk marks operations correctly across terms', () => {
    const subjects = [
      { id: 's1', name: 'বাংলা', fullMarks: 50 },
      { id: 's2', name: 'গণিত', fullMarks: 50 }
    ]
    const students: Student[] = [
      { id: '1_1', classId: 1, roll: 1, name: 'রহিম', marks: { বাংলা: 30, গণিত: null } },
      { id: '1_2', classId: 1, roll: 2, name: 'করিম', marks: { বাংলা: null, গণিত: null } }
    ]

    // 1. Fill blank with 0
    const zeroFilled = applyBulkMarksOperation(students, subjects, 'term1', 'zero_blank')
    expect(zeroFilled[0].marks['বাংলা']).toBe(30)
    expect(zeroFilled[0].marks['গণিত']).toBe(0)
    expect(zeroFilled[1].marks['বাংলা']).toBe(0)
    expect(zeroFilled[1].marks['গণিত']).toBe(0)

    // 2. Fill full marks for specific subject
    const fullBangla = applyBulkMarksOperation(students, subjects, 'term1', 'full', 'বাংলা')
    expect(fullBangla[0].marks['বাংলা']).toBe(50)
    expect(fullBangla[1].marks['বাংলা']).toBe(50)

    // 3. Clear single subject marks
    const clearSubject = applyBulkMarksOperation(fullBangla, subjects, 'term1', 'clear_subject', 'বাংলা')
    expect(clearSubject[0].marks['বাংলা']).toBe(null)

    // 4. Multi-term bulk operation (term2)
    const term2Full = applyBulkMarksOperation(students, subjects, 'term2', 'full')
    expect(term2Full[0].termMarks?.term2?.['বাংলা']).toBe(50)
    expect(term2Full[0].termMarks?.term2?.['গণিত']).toBe(50)
    // Preserves original term1 marks
    expect(term2Full[0].marks['বাংলা']).toBe(30)

    // 5. Clear all marks
    const cleared = applyBulkMarksOperation(students, subjects, 'term1', 'clear_all')
    expect(cleared[0].marks['বাংলা']).toBe(null)
    expect(cleared[0].marks['গণিত']).toBe(null)
  })
})

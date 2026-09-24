import type { Student, SubjectSlot, TermKey, GradingScaleRow, ClassConfig } from '../types'
import {
  calculateTotal,
  calculateAverage,
  calculateResult,
  getStudentTermMarks,
  getActiveSubjects
} from './calculations'

/**
 * Validates a numerical mark against subject full marks.
 */
export function validateMarkValue(
  val: number | null | undefined,
  fullMarks: number
): { valid: boolean; error?: string } {
  if (val == null) return { valid: true }
  if (!Number.isFinite(val)) return { valid: false, error: 'নম্বর সঠিক নয়' }
  if (val < 0) return { valid: false, error: '০-এর কম হতে পারবে না' }
  if (val > fullMarks) return { valid: false, error: `পূর্ণমান ${fullMarks}-এর বেশি হতে পারবে না` }
  return { valid: true }
}

/**
 * Parses user input string in a spreadsheet cell into number or null.
 */
export function parseMarkInput(
  raw: string,
  fullMarks: number
): { value: number | null; valid: boolean; error?: string } {
  const trimmed = raw.trim()
  if (trimmed === '' || trimmed === '-' || trimmed === '—') {
    return { value: null, valid: true }
  }
  const num = Number(trimmed)
  if (!Number.isFinite(num)) {
    return { value: null, valid: false, error: 'সংখ্যা সঠিক নয়' }
  }
  const validation = validateMarkValue(num, fullMarks)
  if (!validation.valid) {
    return { value: num, valid: false, error: validation.error }
  }
  return { value: num, valid: true }
}

/**
 * Parses pasted text (TSV from Excel/Google Sheets, or CSV) into row-wise subject mark dictionaries.
 */
export function parseSpreadsheetPaste(
  text: string,
  subjectNames: string[]
): Array<Record<string, number | null>> {
  if (!text || typeof text !== 'string') return []
  const clean = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
  if (!clean) return []

  const lines = clean.split('\n')
  const rows: Array<Record<string, number | null>> = []

  for (const line of lines) {
    const rawCells = line.includes('\t') ? line.split('\t') : line.split(',')
    const rowMarks: Record<string, number | null> = {}

    subjectNames.forEach((subj, idx) => {
      const cellVal = rawCells[idx]?.trim()
      if (cellVal === undefined || cellVal === '' || cellVal === '-' || cellVal === '—') {
        rowMarks[subj] = null
      } else {
        const num = Number(cellVal)
        rowMarks[subj] = Number.isFinite(num) && num >= 0 ? num : null
      }
    })

    rows.push(rowMarks)
  }

  return rows
}

export interface SpreadsheetSubjectStat {
  name: string
  fullMarks: number
  avg: number
  avgPct: number
  highest: number
  lowest: number
  entered: number
  totalStudents: number
}

export interface SpreadsheetClassStats {
  totalStudents: number
  completedCount: number
  incompleteCount: number
  passedCount: number
  failedCount: number
  passRatePct: number
  classAvgPct: number
  highestTotal: number
  lowestTotal: number
  subjectStats: SpreadsheetSubjectStat[]
}

export function calculateSpreadsheetStats(
  students: Student[],
  classConfig: ClassConfig,
  scale: GradingScaleRow[],
  term: TermKey = 'term1'
): SpreadsheetClassStats {
  const active = getActiveSubjects(classConfig)
  const totalStudents = students.length

  if (totalStudents === 0 || active.length === 0) {
    return {
      totalStudents: 0,
      completedCount: 0,
      incompleteCount: 0,
      passedCount: 0,
      failedCount: 0,
      passRatePct: 0,
      classAvgPct: 0,
      highestTotal: 0,
      lowestTotal: 0,
      subjectStats: active.map((s) => ({
        name: s.name,
        fullMarks: s.fullMarks,
        avg: 0,
        avgPct: 0,
        highest: 0,
        lowest: 0,
        entered: 0,
        totalStudents: 0
      }))
    }
  }

  let completedCount = 0
  let passedCount = 0
  let failedCount = 0
  let sumAvgPct = 0
  let highestTotal = 0
  let lowestTotal = Infinity

  const subjectDataMap = new Map<
    string,
    { sum: number; highest: number; lowest: number; entered: number }
  >()
  for (const sub of active) {
    subjectDataMap.set(sub.name, { sum: 0, highest: 0, lowest: Infinity, entered: 0 })
  }

  for (const s of students) {
    const marks = getStudentTermMarks(s, term)
    const result = calculateResult(s, classConfig, scale, term)
    const total = calculateTotal(s, classConfig, term)
    const avgPct = calculateAverage(s, classConfig, term)

    if (result === 'Pass') {
      completedCount++
      passedCount++
    } else if (result === 'Fail') {
      completedCount++
      failedCount++
    }

    sumAvgPct += avgPct
    if (total > highestTotal) highestTotal = total
    if (total < lowestTotal) lowestTotal = total

    for (const sub of active) {
      const m = marks[sub.name]
      if (m != null && Number.isFinite(m)) {
        const d = subjectDataMap.get(sub.name)!
        d.entered++
        d.sum += m
        if (m > d.highest) d.highest = m
        if (m < d.lowest) d.lowest = m
      }
    }
  }

  const incompleteCount = totalStudents - completedCount
  const passRatePct = completedCount > 0 ? (passedCount / completedCount) * 100 : 0
  const classAvgPct = totalStudents > 0 ? sumAvgPct / totalStudents : 0

  const subjectStats: SpreadsheetSubjectStat[] = active.map((sub) => {
    const d = subjectDataMap.get(sub.name)!
    const avg = d.entered > 0 ? d.sum / d.entered : 0
    const avgPct = sub.fullMarks > 0 ? (avg / sub.fullMarks) * 100 : 0
    const highest = d.entered > 0 ? d.highest : 0
    const lowest = d.entered > 0 && d.lowest !== Infinity ? d.lowest : 0

    return {
      name: sub.name,
      fullMarks: sub.fullMarks,
      avg,
      avgPct,
      highest,
      lowest,
      entered: d.entered,
      totalStudents
    }
  })

  return {
    totalStudents,
    completedCount,
    incompleteCount,
    passedCount,
    failedCount,
    passRatePct,
    classAvgPct,
    highestTotal: highestTotal,
    lowestTotal: lowestTotal === Infinity ? 0 : lowestTotal,
    subjectStats
  }
}

/**
 * Bulk updates student mark maps for given bulk operation.
 */
export function applyBulkMarksOperation(
  students: Student[],
  activeSubjects: SubjectSlot[],
  term: TermKey,
  mode: 'full' | 'zero_blank' | 'clear_subject' | 'clear_all',
  targetSubject?: string
): Student[] {
  const fullMarksMap: Record<string, number> = {}
  for (const s of activeSubjects) fullMarksMap[s.name] = s.fullMarks

  return students.map((st) => {
    const currentTermMarks = { ...getStudentTermMarks(st, term) }

    if (mode === 'full') {
      if (targetSubject) {
        currentTermMarks[targetSubject] = fullMarksMap[targetSubject] ?? null
      } else {
        for (const sub of activeSubjects) {
          currentTermMarks[sub.name] = sub.fullMarks
        }
      }
    } else if (mode === 'zero_blank') {
      if (targetSubject) {
        if (currentTermMarks[targetSubject] == null) currentTermMarks[targetSubject] = 0
      } else {
        for (const sub of activeSubjects) {
          if (currentTermMarks[sub.name] == null) {
            currentTermMarks[sub.name] = 0
          }
        }
      }
    } else if (mode === 'clear_subject' && targetSubject) {
      currentTermMarks[targetSubject] = null
    } else if (mode === 'clear_all') {
      for (const sub of activeSubjects) {
        currentTermMarks[sub.name] = null
      }
    }

    const updatedTermMarks = {
      ...(st.termMarks ?? { term1: st.marks ?? {}, term2: {}, term3: {} }),
      [term]: currentTermMarks
    }

    return {
      ...st,
      marks: term === 'term1' ? currentTermMarks : (st.marks ?? currentTermMarks),
      termMarks: updatedTermMarks
    }
  })
}

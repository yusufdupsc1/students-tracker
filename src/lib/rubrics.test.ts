import { describe, it, expect } from 'vitest'
import {
  SUBTASKS_BANGLA,
  SUBTASKS_MATH,
  SUBTASKS_ENGLISH,
  getSubtasksForSubject,
  calculateRubricTotal,
  getCompetencyLevel,
  validateRubricScore,
  parseRubricsClipboard,
  aggregateRubricStats
} from './rubrics'
import type { FLNPhaseRecord, Student } from '../types'

describe('Rubrics Domain Logic & Baseline Surveys', () => {
  it('correctly returns subtask definitions for each subject', () => {
    expect(getSubtasksForSubject('bangla')).toEqual(SUBTASKS_BANGLA)
    expect(getSubtasksForSubject('math')).toEqual(SUBTASKS_MATH)
    expect(getSubtasksForSubject('english')).toEqual(SUBTASKS_ENGLISH)
    expect(SUBTASKS_BANGLA.length).toBe(7)
    expect(SUBTASKS_MATH.length).toBe(7)
    expect(SUBTASKS_ENGLISH.length).toBe(7)
  })

  it('calculates total score, percentage and completion correctly', () => {
    const scores = {
      'বর্ণ-ধ্বনি শনাক্তকরণ': 80,
      'পরিচিত শব্দ পঠন': 8,
      'নন-ওয়ার্ড/ডিকোডিং': 7,
      'মৌখিক সাবলীলতা (cwpm)': 45,
      'পঠন-বোধগম্যতা': 4,
      'শ্রবণ-বোধগম্যতা (0/1)': 1,
      'শব্দভান্ডার': 4
    }
    const res = calculateRubricTotal(scores, SUBTASKS_BANGLA)
    expect(res.total).toBe(149)
    expect(res.maxTotal).toBe(191) // 100+10+10+60+5+1+5 = 191
    expect(res.isComplete).toBe(true)
    expect(res.isAssessed).toBe(true)
    expect(res.enteredCount).toBe(7)
    expect(res.pct).toBeCloseTo((149 / 191) * 100, 2)
  })

  it('handles partial scores, zeros, and unassessed records', () => {
    const unassessed = calculateRubricTotal({}, SUBTASKS_BANGLA)
    expect(unassessed.total).toBe(0)
    expect(unassessed.enteredCount).toBe(0)
    expect(unassessed.isAssessed).toBe(false)
    expect(unassessed.isComplete).toBe(false)

    // Explicit zero scores are counted as assessed
    const zeroScore = calculateRubricTotal({ 'বর্ণ-ধ্বনি শনাক্তকরণ': 0 }, SUBTASKS_BANGLA)
    expect(zeroScore.total).toBe(0)
    expect(zeroScore.enteredCount).toBe(1)
    expect(zeroScore.isAssessed).toBe(true)

    const partial = calculateRubricTotal({ 'সংখ্যা শনাক্তকরণ': 15 }, SUBTASKS_MATH)
    expect(partial.total).toBe(15)
    expect(partial.enteredCount).toBe(1)
    expect(partial.isAssessed).toBe(true)
    expect(partial.isComplete).toBe(false)
  })

  it('determines competency levels accurately based on cutoffs', () => {
    expect(getCompetencyLevel(0, false).level).toBe('unassessed')
    expect(getCompetencyLevel(85, true, 40, 70).level).toBe('advanced')
    expect(getCompetencyLevel(70, true, 40, 70).level).toBe('advanced')
    expect(getCompetencyLevel(69.9, true, 40, 70).level).toBe('moderate')
    expect(getCompetencyLevel(40, true, 40, 70).level).toBe('moderate')
    expect(getCompetencyLevel(39.9, true, 40, 70).level).toBe('at_risk')
    expect(getCompetencyLevel(10, true, 40, 70).level).toBe('at_risk')
  })

  it('validates rubric score against boundary limits', () => {
    expect(validateRubricScore(null, 10).valid).toBe(true)
    expect(validateRubricScore(undefined, 10).valid).toBe(true)
    expect(validateRubricScore(5, 10).valid).toBe(true)
    expect(validateRubricScore(0, 10).valid).toBe(true)
    expect(validateRubricScore(10, 10).valid).toBe(true)
    expect(validateRubricScore(-1, 10).valid).toBe(false)
    expect(validateRubricScore(11, 10).valid).toBe(false)
    expect(validateRubricScore(NaN, 10).valid).toBe(false)
  })

  it('parses pasted TSV/CSV text from Excel accurately', () => {
    const tsv = '80\t8\t7\t45\t4\t1\t4\n50\t5\t4\t20\t2\t0\t2'
    const parsed = parseRubricsClipboard(tsv, SUBTASKS_BANGLA)
    expect(parsed.length).toBe(2)
    expect(parsed[0]['বর্ণ-ধ্বনি শনাক্তকরণ']).toBe(80)
    expect(parsed[0]['পরিচিত শব্দ পঠন']).toBe(8)
    expect(parsed[0]['শব্দভান্ডার']).toBe(4)
    expect(parsed[1]['বর্ণ-ধ্বনি শনাক্তকরণ']).toBe(50)
    expect(parsed[1]['শ্রবণ-বোধগম্যতা (0/1)']).toBe(0)

    // Clamps values exceeding max score
    const overflow = '150\t20\t10\t70\t10\t5\t10'
    const parsedOverflow = parseRubricsClipboard(overflow, SUBTASKS_BANGLA)
    expect(parsedOverflow[0]['বর্ণ-ধ্বনি শনাক্তকরণ']).toBe(100) // capped at maxScore 100
    expect(parsedOverflow[0]['পরিচিত শব্দ পঠন']).toBe(10) // capped at maxScore 10

    // Empty or blank string
    expect(parseRubricsClipboard('', SUBTASKS_BANGLA)).toEqual([])
  })

  it('aggregates class-level statistics, averages and at-risk counts', () => {
    const students: Student[] = [
      { id: '1_1', classId: 1, roll: 1, name: 'হাসান', marks: {} },
      { id: '1_2', classId: 1, roll: 2, name: 'ফাতেমা', marks: {} },
      { id: '1_3', classId: 1, roll: 3, name: 'আলি', marks: {} }
    ]

    const records: FLNPhaseRecord[] = [
      {
        id: '1_1_baseline_math',
        studentId: '1_1',
        classId: 1,
        roll: 1,
        phase: 'baseline',
        subject: 'math',
        scores: {
          'সংখ্যা শনাক্তকরণ': 18,
          'সংখ্যার তুলনা': 9,
          'অনুপস্থিত সংখ্যা/প্যাটার্ন': 5,
          'যোগ': 14,
          'বিয়োগ': 14,
          'স্থানীয় মান': 7,
          'শব্দ সমস্যা': 5
        } // High score: 72/78 -> 92.3%
      },
      {
        id: '1_2_baseline_math',
        studentId: '1_2',
        classId: 1,
        roll: 2,
        phase: 'baseline',
        subject: 'math',
        scores: {
          'সংখ্যা শনাক্তকরণ': 5,
          'সংখ্যার তুলনা': 2,
          'অনুপস্থিত সংখ্যা/প্যাটার্ন': 1,
          'যোগ': 2,
          'বিয়োগ': 2,
          'স্থানীয় মান': 1,
          'শব্দ সমস্যা': 0
        } // Low score: 13/78 -> 16.6% (<40% At-risk)
      }
      // Roll 3 unassessed
    ]

    const stats = aggregateRubricStats(records, students, SUBTASKS_MATH, 40, 70)
    expect(stats.totalStudents).toBe(3)
    expect(stats.assessedCount).toBe(2)
    expect(stats.atRiskStudentsCount).toBe(1)
    expect(stats.onTrackCount).toBe(1)
    expect(stats.completionPct).toBeCloseTo((2 / 3) * 100, 2)
  })

  it('handles empty student list in aggregateRubricStats', () => {
    const emptyStats = aggregateRubricStats([], [], SUBTASKS_ENGLISH)
    expect(emptyStats.totalStudents).toBe(0)
    expect(emptyStats.assessedCount).toBe(0)
    expect(emptyStats.completionPct).toBe(0)
    expect(emptyStats.tasks.length).toBe(7)
  })
})

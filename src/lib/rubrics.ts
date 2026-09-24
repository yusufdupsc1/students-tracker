import type { FLNPhaseRecord, Student } from '../types'

export type RubricSubject = 'bangla' | 'math' | 'english'

export interface SubTaskDef {
  key: string
  label: string
  maxScore: number
  desc: string
  unit?: string
  scoringGuide?: string
}

export const SUBTASKS_BANGLA: SubTaskDef[] = [
  {
    key: 'বর্ণ-ধ্বনি শনাক্তকরণ',
    label: 'বর্ণ-ধ্বনি শনাক্তকরণ',
    maxScore: 100,
    desc: '১০০টি বাংলা বর্ণ ও কারচিহ্নের সঠিক উচ্চারণ ও ধ্বনি শনাক্তকরণ',
    unit: 'বর্ণ',
    scoringGuide: 'প্রতিটি সঠিক বর্ণ ও কারচিহ্নের উচ্চারণের জন্য ১ নম্বর'
  },
  {
    key: 'পরিচিত শব্দ পঠন',
    label: 'পরিচিত শব্দ পঠন',
    maxScore: 10,
    desc: '১০টি বহুল ব্যবহৃত পরিচিত শব্দ স্পষ্ট উচ্চারণে পাঠ',
    unit: 'শব্দ',
    scoringGuide: 'প্রতিটি নির্ভুল উচ্চারিত শব্দের জন্য ১ নম্বর'
  },
  {
    key: 'নন-ওয়ার্ড/ডিকোডিং',
    label: 'নন-ওয়ার্ড ডিকোডিং',
    maxScore: 10,
    desc: '১০টি অর্থহীন শব্দ (নন-ওয়ার্ড) পাঠের মাধ্যমে ধ্বনি সংমিশ্রণ ও ডিকোডিং ক্ষমতা যাচাই',
    unit: 'শব্দ',
    scoringGuide: 'সঠিকভাবে ধ্বনি যুক্ত করে পড়ার জন্য ১ নম্বর'
  },
  {
    key: 'মৌখিক সাবলীলতা (cwpm)',
    label: 'মৌখিক সাবলীলতা (cwpm)',
    maxScore: 60,
    desc: '১ মিনিটে সঠিক শব্দ পঠনের গতি (Correct Words Per Minute)',
    unit: 'cwpm',
    scoringGuide: '১ মিনিটে সঠিকভাবে পঠিত শব্দের সংখ্যা (সর্বোচ্চ ৬০)'
  },
  {
    key: 'পঠন-বোধগম্যতা',
    label: 'পঠন-বোধগম্যতা',
    maxScore: 5,
    desc: 'পঠিত অনুচ্ছেদ থেকে ৫টি প্রশ্নের সঠিক উত্তরদান',
    unit: 'প্রশ্ন',
    scoringGuide: 'প্রতিটি সঠিক অনুধাবনমূলক উত্তরের জন্য ১ নম্বর'
  },
  {
    key: 'শ্রবণ-বোধগম্যতা (0/1)',
    label: 'শ্রবণ-বোধগম্যতা',
    maxScore: 1,
    desc: 'শিক্ষকের পাঠ শুনে মূলভাব অনুধাবন (০ অথবা ১)',
    unit: 'স্কোর',
    scoringGuide: 'শ্রবণ করে সঠিক উত্তর দিলে ১, অন্যথায় ০'
  },
  {
    key: 'শব্দভান্ডার',
    label: 'শব্দভান্ডার',
    maxScore: 5,
    desc: 'শব্দের অর্থ ও ব্যবহারিক বোধগম্যতা যাচাই',
    unit: 'শব্দ',
    scoringGuide: 'প্রতিটি সঠিক অর্থ ও ব্যবহারের জন্য ১ নম্বর'
  }
]

export const SUBTASKS_MATH: SubTaskDef[] = [
  {
    key: 'সংখ্যা শনাক্তকরণ',
    label: 'সংখ্যা শনাক্তকরণ',
    maxScore: 20,
    desc: '১ থেকে ১০০ পর্যন্ত সংখ্যা সঠিক শনাক্তকরণ ও পঠন',
    unit: 'সংখ্যা',
    scoringGuide: 'প্রতিটি সঠিক সংখ্যা শনাক্তকরণের জন্য ১ নম্বর'
  },
  {
    key: 'সংখ্যার তুলনা',
    label: 'সংখ্যার তুলনা',
    maxScore: 10,
    desc: 'ছোট-বড়, ঊর্ধ্বক্রম ও নিম্নক্রম নির্ধারণ',
    unit: 'জোড়া',
    scoringGuide: 'প্রতিটি সঠিক তুলনার জন্য ১ নম্বর'
  },
  {
    key: 'অনুপস্থিত সংখ্যা/প্যাটার্ন',
    label: 'অনুপস্থিত প্যাটার্ন',
    maxScore: 5,
    desc: 'সংখ্যা প্যাটার্ন ও ধারার খালি ঘর পূরণ',
    unit: 'প্যাটার্ন',
    scoringGuide: 'প্রতিটি সঠিক প্যাটার্ন নির্ণয়ে ১ নম্বর'
  },
  {
    key: 'যোগ',
    label: 'যোগ দক্ষতা',
    maxScore: 15,
    desc: 'হাতে রেখে ও না রেখে যোগ সমস্যার সমাধান',
    unit: 'সমস্যা',
    scoringGuide: 'প্রতিটি সঠিক যোগের জন্য ১ নম্বর'
  },
  {
    key: 'বিয়োগ',
    label: 'বিয়োগ দক্ষতা',
    maxScore: 15,
    desc: 'হাতে রেখে ও না রেখে বিয়োগ সমস্যার সমাধান',
    unit: 'সমস্যা',
    scoringGuide: 'প্রতিটি সঠিক বিয়োগের জন্য ১ নম্বর'
  },
  {
    key: 'স্থানীয় মান',
    label: 'স্থানীয় মান',
    maxScore: 8,
    desc: 'একক, দশক, শতক ও হাজার স্থানীয় মান নির্ণয়',
    unit: 'অঙ্ক',
    scoringGuide: 'প্রতিটি সঠিক স্থানীয় মান নির্ণয়ে ১ নম্বর'
  },
  {
    key: 'শব্দ সমস্যা',
    label: 'শব্দ সমস্যা/সমাধান',
    maxScore: 5,
    desc: 'বাস্তবধর্মী গাণিতিক গল্পের সমস্যা সমাধান',
    unit: 'সমস্যা',
    scoringGuide: 'প্রতিটি সঠিক সমাধানের জন্য ১ নম্বর'
  }
]

export const SUBTASKS_ENGLISH: SubTaskDef[] = [
  {
    key: 'Letter Knowledge',
    label: 'Letter Knowledge',
    maxScore: 52,
    desc: 'Uppercase and lowercase alphabet letter recognition',
    unit: 'letters',
    scoringGuide: '1 point per correctly identified letter (A-Z, a-z)'
  },
  {
    key: 'Familiar Word Reading',
    label: 'Familiar Words',
    maxScore: 10,
    desc: 'High-frequency sight words reading with correct pronunciation',
    unit: 'words',
    scoringGuide: '1 point per correctly read word'
  },
  {
    key: 'Nonword Reading',
    label: 'Nonword Reading',
    maxScore: 10,
    desc: 'Phonics decoding of pseudo words',
    unit: 'words',
    scoringGuide: '1 point per correctly decoded pseudo word'
  },
  {
    key: 'Oral Reading Fluency (cwpm)',
    label: 'Oral Fluency (cwpm)',
    maxScore: 50,
    desc: 'Correct words read per minute (CWPM)',
    unit: 'cwpm',
    scoringGuide: 'Correct words read within 60 seconds (max 50)'
  },
  {
    key: 'Reading Comprehension',
    label: 'Reading Comprehension',
    maxScore: 5,
    desc: 'Answering comprehension questions based on read text',
    unit: 'questions',
    scoringGuide: '1 point per correct comprehension answer'
  },
  {
    key: 'Listening Comprehension (0/1)',
    label: 'Listening Comp (0/1)',
    maxScore: 1,
    desc: 'Understanding spoken English instructions or story (0 or 1)',
    unit: 'score',
    scoringGuide: '1 if listener understood, 0 otherwise'
  },
  {
    key: 'Vocabulary',
    label: 'Vocabulary',
    maxScore: 5,
    desc: 'Contextual word meaning and simple object identification',
    unit: 'words',
    scoringGuide: '1 point per correctly identified word meaning'
  }
]

export function getSubtasksForSubject(subject: RubricSubject): SubTaskDef[] {
  if (subject === 'bangla') return SUBTASKS_BANGLA
  if (subject === 'math') return SUBTASKS_MATH
  return SUBTASKS_ENGLISH
}

export interface RubricTotalResult {
  total: number
  maxTotal: number
  pct: number
  enteredCount: number
  totalSubtasks: number
  isComplete: boolean
  isAssessed: boolean
}

export function calculateRubricTotal(
  scores: Record<string, number | null> | undefined,
  subtasks: SubTaskDef[]
): RubricTotalResult {
  const safeScores = scores ?? {}
  let total = 0
  let enteredCount = 0
  const maxTotal = subtasks.reduce((sum, st) => sum + st.maxScore, 0)

  for (const st of subtasks) {
    const val = safeScores[st.key]
    if (val != null && Number.isFinite(val)) {
      total += val
      enteredCount++
    }
  }

  const isAssessed = enteredCount > 0
  const isComplete = enteredCount === subtasks.length
  const pct = maxTotal > 0 ? (total / maxTotal) * 100 : 0

  return {
    total,
    maxTotal,
    pct,
    enteredCount,
    totalSubtasks: subtasks.length,
    isComplete,
    isAssessed
  }
}

export type CompetencyLevelKey = 'advanced' | 'moderate' | 'at_risk' | 'unassessed'

export interface CompetencyLevel {
  level: CompetencyLevelKey
  label: string
  badgeClass: string
  color: string
  desc: string
}

export function getCompetencyLevel(
  pct: number,
  isAssessed: boolean,
  cutoff = 40,
  onTrackCutoff = 70
): CompetencyLevel {
  if (!isAssessed) {
    return {
      level: 'unassessed',
      label: 'মূল্যায়ন বাকি',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
      color: '#64748b',
      desc: 'সমীক্ষা সম্পন্ন হয়নি'
    }
  }
  if (pct >= onTrackCutoff) {
    return {
      level: 'advanced',
      label: 'উন্নত (On-Track)',
      badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300 font-bold',
      color: '#059669',
      desc: 'বয়সোচিত কাঙ্ক্ষিত দক্ষতা অর্জিত'
    }
  }
  if (pct >= cutoff) {
    return {
      level: 'moderate',
      label: 'মধ্যম (Developing)',
      badgeClass: 'bg-amber-100 text-amber-950 border-amber-300 font-semibold',
      color: '#d97706',
      desc: 'বিকাশমান — ধারাবাহিক অনুশীলন প্রয়োজন'
    }
  }
  return {
    level: 'at_risk',
    label: 'ঝুঁকিপূর্ণ (At-Risk)',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-300 font-bold animate-pulse-subtle',
    color: '#e11d48',
    desc: 'জরুরি রিমিডিয়াল ইন্টারভেনশন প্রয়োজন'
  }
}

export function validateRubricScore(
  val: number | null | undefined,
  maxScore: number
): { valid: boolean; error?: string } {
  if (val == null) return { valid: true }
  if (!Number.isFinite(val)) return { valid: false, error: 'সংখ্যা সঠিক নয়' }
  if (val < 0) return { valid: false, error: 'স্কোর ০-এর কম হতে পারবে না' }
  if (val > maxScore) return { valid: false, error: `স্কোর সর্বোচ্চ ${maxScore} হতে পারে` }
  return { valid: true }
}

/**
 * Parses tab-separated or comma-separated rows pasted from Excel or Google Sheets.
 */
export function parseRubricsClipboard(
  text: string,
  subtasks: SubTaskDef[]
): Array<Record<string, number | null>> {
  if (!text || typeof text !== 'string') return []
  const clean = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
  if (!clean) return []

  const lines = clean.split('\n')
  const results: Array<Record<string, number | null>> = []

  for (const line of lines) {
    const rawCols = line.includes('\t') ? line.split('\t') : line.split(',')
    const scores: Record<string, number | null> = {}

    subtasks.forEach((st, idx) => {
      const raw = rawCols[idx]?.trim()
      if (raw === undefined || raw === '' || raw === '-' || raw === '—') {
        scores[st.key] = null
      } else {
        const num = Number(raw)
        if (Number.isFinite(num) && num >= 0 && num <= st.maxScore) {
          scores[st.key] = num
        } else if (Number.isFinite(num) && num > st.maxScore) {
          scores[st.key] = st.maxScore
        } else if (Number.isFinite(num) && num < 0) {
          scores[st.key] = 0
        } else {
          scores[st.key] = null
        }
      }
    })

    results.push(scores)
  }

  return results
}

export interface RubricTaskAggregate {
  key: string
  label: string
  maxScore: number
  avgScore: number
  avgPct: number
  atRiskCount: number
  atRiskPct: number
  evaluatedCount: number
}

export interface ClassRubricSummary {
  totalStudents: number
  assessedCount: number
  completionPct: number
  overallAvgScore: number
  overallAvgPct: number
  atRiskStudentsCount: number
  atRiskStudentsPct: number
  onTrackCount: number
  moderateCount: number
  tasks: RubricTaskAggregate[]
}

export function aggregateRubricStats(
  records: FLNPhaseRecord[],
  students: Student[],
  subtasks: SubTaskDef[],
  cutoff = 40,
  onTrackCutoff = 70
): ClassRubricSummary {
  const totalStudents = students.length
  if (totalStudents === 0) {
    return {
      totalStudents: 0,
      assessedCount: 0,
      completionPct: 0,
      overallAvgScore: 0,
      overallAvgPct: 0,
      atRiskStudentsCount: 0,
      atRiskStudentsPct: 0,
      onTrackCount: 0,
      moderateCount: 0,
      tasks: subtasks.map((st) => ({
        key: st.key,
        label: st.label,
        maxScore: st.maxScore,
        avgScore: 0,
        avgPct: 0,
        atRiskCount: 0,
        atRiskPct: 0,
        evaluatedCount: 0
      }))
    }
  }

  const recMap = new Map<number, FLNPhaseRecord>()
  for (const r of records) {
    recMap.set(r.roll, r)
  }

  let assessedStudents = 0
  let atRiskStudents = 0
  let onTrackStudents = 0
  let moderateStudents = 0
  let totalScoreSum = 0
  let totalMaxSum = 0

  const maxTotal = subtasks.reduce((sum, st) => sum + st.maxScore, 0)

  for (const s of students) {
    const rec = recMap.get(s.roll)
    const result = calculateRubricTotal(rec?.scores, subtasks)
    if (result.isAssessed) {
      assessedStudents++
      totalScoreSum += result.total
      totalMaxSum += maxTotal

      if (result.pct < cutoff) {
        atRiskStudents++
      } else if (result.pct >= onTrackCutoff) {
        onTrackStudents++
      } else {
        moderateStudents++
      }
    }
  }

  const taskAggregates: RubricTaskAggregate[] = subtasks.map((st) => {
    let sumScore = 0
    let evaluated = 0
    let atRisk = 0

    for (const s of students) {
      const rec = recMap.get(s.roll)
      const val = rec?.scores?.[st.key]
      if (val != null && Number.isFinite(val)) {
        evaluated++
        sumScore += val
        const taskPct = (val / st.maxScore) * 100
        if (taskPct < cutoff) {
          atRisk++
        }
      }
    }

    const avgScore = evaluated > 0 ? sumScore / evaluated : 0
    const avgPct = st.maxScore > 0 ? (avgScore / st.maxScore) * 100 : 0
    const atRiskPct = evaluated > 0 ? (atRisk / evaluated) * 100 : 0

    return {
      key: st.key,
      label: st.label,
      maxScore: st.maxScore,
      avgScore,
      avgPct,
      atRiskCount: atRisk,
      atRiskPct,
      evaluatedCount: evaluated
    }
  })

  const completionPct = totalStudents > 0 ? (assessedStudents / totalStudents) * 100 : 0
  const overallAvgScore = assessedStudents > 0 ? totalScoreSum / assessedStudents : 0
  const overallAvgPct = totalMaxSum > 0 ? (totalScoreSum / totalMaxSum) * 100 : 0
  const atRiskStudentsPct = assessedStudents > 0 ? (atRiskStudents / assessedStudents) * 100 : 0

  return {
    totalStudents,
    assessedCount: assessedStudents,
    completionPct,
    overallAvgScore,
    overallAvgPct,
    atRiskStudentsCount: atRiskStudents,
    atRiskStudentsPct,
    onTrackCount: onTrackStudents,
    moderateCount: moderateStudents,
    tasks: taskAggregates
  }
}

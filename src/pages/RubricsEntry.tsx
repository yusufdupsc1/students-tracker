import { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/schema'
import { useAuth } from '../contexts/AuthContext'
import { useDebouncedCallback } from '../hooks/useDebouncedCallback'
import { useToast } from '../components/Toast'
import {
  getSubtasksForSubject,
  calculateRubricTotal,
  getCompetencyLevel,
  validateRubricScore,
  parseRubricsClipboard,
  aggregateRubricStats,
  type RubricSubject
} from '../lib/rubrics'
import type { FLNPhaseRecord, FLNPhase } from '../types'
import {
  SkillGapIcon,
  DataEntryIcon,
  CheckIcon,
  SearchIcon,
  DownloadIcon,
  PrinterIcon,
  SparklesIcon,
  TrashIcon,
  ClipboardIcon,
  TimerIcon,
  PlayIcon,
  PauseIcon,
  RotateCcwIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  TableIcon
} from '../components/Icons'

const BN_DIGITS = '০১২৩৪৫৬৭৮৯'
function toBn(n: number | string): string {
  return String(n).replace(/\d/g, (d) => BN_DIGITS[parseInt(d, 10)])
}

const CLASS_OPTIONS = [
  { id: 1, name: 'প্রথম' },
  { id: 2, name: 'দ্বিতীয়' },
  { id: 3, name: 'তৃতীয়' },
  { id: 4, name: 'চতুর্থ' },
  { id: 5, name: 'পঞ্চম' }
]

const PHASE_LABELS: Record<FLNPhase, string> = {
  baseline: '১ম পর্যায় • বেইজলাইন সমীক্ষা (Baseline)',
  midline: '২য় পর্যায় • মিডলাইন সমীক্ষা (Midline)',
  endline: '৩য় পর্যায় • এন্ডলাইন সমীক্ষা (Endline)'
}

export default function RubricsEntry() {
  const { profile } = useAuth()
  const schoolId = (profile as any)?.school?.id || (profile as any)?.school_id
  const [params, setParams] = useSearchParams()
  const { show } = useToast()

  const [classId, setClassId] = useState<number>(() => {
    const raw = Number(params.get('classId') || params.get('class'))
    return raw && raw >= 1 && raw <= 5 ? raw : 1
  })

  const [phase, setPhase] = useState<FLNPhase>(() => {
    const raw = params.get('phase') as FLNPhase | null
    return raw === 'baseline' || raw === 'midline' || raw === 'endline' ? raw : 'baseline'
  })

  const [subject, setSubject] = useState<RubricSubject>(() => {
    const raw = params.get('subject') as RubricSubject | null
    return raw === 'bangla' || raw === 'math' || raw === 'english' ? raw : 'bangla'
  })

  const [viewMode, setViewMode] = useState<'spreadsheet' | 'one_on_one'>('spreadsheet')
  const [searchQuery, setSearchQuery] = useState('')
  const [activeRoll, setActiveRoll] = useState<number>(1)
  const [activeCell, setActiveCell] = useState<{ roll: number; key: string } | null>(null)
  const [cellErrors, setCellErrors] = useState<Record<string, string>>({})
  const [isSaving, setIsSaving] = useState(false)
  const [savedAt, setSavedAt] = useState<number>(0)
  const [bulkMenuOpen, setBulkMenuOpen] = useState(false)

  // 1-Minute CWPM Stopwatch State
  const [timerSeconds, setTimerSeconds] = useState(60)
  const [timerRunning, setTimerRunning] = useState(false)

  useEffect(() => {
    let interval: NodeJS.Timeout | null = null
    if (timerRunning && timerSeconds > 0) {
      interval = setInterval(() => {
        setTimerSeconds((prev) => prev - 1)
      }, 1000)
    } else if (timerSeconds === 0 && timerRunning) {
      setTimerRunning(false)
      show('১ মিনিট পূর্ণ হয়েছে!', 'info')
    }
    return () => {
      if (interval) clearInterval(interval)
    }
  }, [timerRunning, timerSeconds, show])

  const resetTimer = () => {
    setTimerRunning(false)
    setTimerSeconds(60)
  }

  useEffect(() => {
    setParams({ classId: String(classId), phase, subject }, { replace: true })
  }, [classId, phase, subject, setParams])

  const school = useLiveQuery(() => db.school.get('school'))
  const students = useLiveQuery(
    () =>
      schoolId
        ? db.students.where('schoolId').equals(schoolId).and((s) => s.classId === classId).toArray()
        : db.students.where('classId').equals(classId).toArray(),
    [schoolId, classId]
  )

  const flnRecords = useLiveQuery(
    () =>
      schoolId
        ? db.flnPhases
            .where('schoolId')
            .equals(schoolId)
            .and((r) => r.classId === classId && r.phase === phase && r.subject === subject)
            .toArray()
        : db.flnPhases
            .where('classId')
            .equals(classId)
            .and((r) => r.phase === phase && r.subject === subject)
            .toArray(),
    [schoolId, classId, phase, subject]
  )

  const subtasks = useMemo(() => getSubtasksForSubject(subject), [subject])

  // In-memory record mirror for high-speed responsiveness
  const [recordsMap, setRecordsMap] = useState<Record<number, FLNPhaseRecord>>({})
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({})

  // Sync records when query changes
  useEffect(() => {
    if (!students) return
    const map: Record<number, FLNPhaseRecord> = {}
    const existingMap = new Map<number, FLNPhaseRecord>()
    ;(flnRecords ?? []).forEach((r) => existingMap.set(r.roll, r))

    for (const s of students) {
      const existing = existingMap.get(s.roll)
      if (existing) {
        map[s.roll] = existing
      } else {
        const initialScores: Record<string, number | null> = {}
        for (const st of subtasks) initialScores[st.key] = null
        map[s.roll] = {
          id: `${classId}_${s.roll}_${phase}_${subject}`,
          schoolId: schoolId || 'school',
          studentId: s.id,
          classId,
          roll: s.roll,
          phase,
          subject,
          scores: initialScores
        }
      }
    }
    setRecordsMap(map)
  }, [students, flnRecords, classId, phase, subject, subtasks, schoolId])

  // Debounced bulk put to Dexie
  const debouncedSaveRecords = useDebouncedCallback(async (records: FLNPhaseRecord[]) => {
    try {
      setIsSaving(true)
      await db.flnPhases.bulkPut(records)
      setSavedAt(Date.now())
    } catch {
      show('ডাটাবেসে সংরক্ষণে ত্রুটি হয়েছে', 'error')
    } finally {
      setIsSaving(false)
    }
  }, 400)

  // Sorted and filtered students
  const sortedStudents = useMemo(() => {
    return [...(students ?? [])].sort((a, b) => (a.roll || 0) - (b.roll || 0))
  }, [students])

  const filteredStudents = useMemo(() => {
    if (!searchQuery.trim()) return sortedStudents
    const q = searchQuery.normalize('NFC').toLowerCase()
    return sortedStudents.filter(
      (s) => s.name.normalize('NFC').toLowerCase().includes(q) || String(s.roll).includes(q)
    )
  }, [sortedStudents, searchQuery])

  // Class aggregates
  const classSummary = useMemo(() => {
    return aggregateRubricStats(
      Object.values(recordsMap),
      sortedStudents,
      subtasks,
      school?.atRiskCutoff ?? 40,
      school?.onTrackCutoff ?? 70
    )
  }, [recordsMap, sortedStudents, subtasks, school])

  // Handle cell edit in spreadsheet mode
  const handleScoreChange = useCallback(
    (roll: number, key: string, rawVal: string, maxScore: number) => {
      const cellKey = `${roll}_${key}`
      let scoreVal: number | null = null

      if (rawVal.trim() === '' || rawVal.trim() === '-' || rawVal.trim() === '—') {
        scoreVal = null
        setCellErrors((prev) => {
          const next = { ...prev }
          delete next[cellKey]
          return next
        })
      } else {
        const num = Number(rawVal.trim())
        const valRes = validateRubricScore(num, maxScore)
        if (!valRes.valid) {
          setCellErrors((prev) => ({ ...prev, [cellKey]: valRes.error || 'ভুল ইনপুট' }))
          scoreVal = num
        } else {
          setCellErrors((prev) => {
            const next = { ...prev }
            delete next[cellKey]
            return next
          })
          scoreVal = num
        }
      }

      setRecordsMap((prev) => {
        const student = sortedStudents.find((s) => s.roll === roll)
        if (!student) return prev

        const prevRec = prev[roll] || {
          id: `${classId}_${roll}_${phase}_${subject}`,
          schoolId: schoolId || 'school',
          studentId: student.id,
          classId,
          roll,
          phase,
          subject,
          scores: {}
        }

        const nextScores = { ...prevRec.scores, [key]: scoreVal }
        const nextRec: FLNPhaseRecord = {
          ...prevRec,
          scores: nextScores,
          updatedAt: new Date().toISOString()
        }

        const nextMap = { ...prev, [roll]: nextRec }
        debouncedSaveRecords(Object.values(nextMap))
        return nextMap
      })
    },
    [classId, phase, subject, schoolId, sortedStudents, debouncedSaveRecords]
  )

  // Navigate focus across rubric spreadsheet matrix
  const focusRubricCell = useCallback(
    (rowIndex: number, colIndex: number) => {
      const student = filteredStudents[rowIndex]
      const subtask = subtasks[colIndex]
      if (student && subtask) {
        const cellKey = `${student.roll}_${subtask.key}`
        const el = inputRefs.current[cellKey]
        if (el) {
          el.focus()
          el.select()
          setActiveCell({ roll: student.roll, key: subtask.key })
        }
      }
    },
    [filteredStudents, subtasks]
  )

  // Keyboard navigation
  const handleCellKeyDown = useCallback(
    (
      e: React.KeyboardEvent<HTMLInputElement>,
      rowIndex: number,
      colIndex: number
    ) => {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault()
        if (rowIndex < filteredStudents.length - 1) {
          focusRubricCell(rowIndex + 1, colIndex)
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        if (rowIndex > 0) {
          focusRubricCell(rowIndex - 1, colIndex)
        }
      } else if (e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey)) {
        if (e.key === 'ArrowRight' && e.currentTarget.selectionEnd !== e.currentTarget.value.length) {
          return
        }
        e.preventDefault()
        if (colIndex < subtasks.length - 1) {
          focusRubricCell(rowIndex, colIndex + 1)
        } else if (rowIndex < filteredStudents.length - 1) {
          focusRubricCell(rowIndex + 1, 0)
        }
      } else if (e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey)) {
        if (e.key === 'ArrowLeft' && e.currentTarget.selectionStart !== 0) {
          return
        }
        e.preventDefault()
        if (colIndex > 0) {
          focusRubricCell(rowIndex, colIndex - 1)
        } else if (rowIndex > 0) {
          focusRubricCell(rowIndex - 1, subtasks.length - 1)
        }
      } else if (e.key === 'Escape') {
        e.currentTarget.blur()
        setActiveCell(null)
      }
    },
    [filteredStudents.length, subtasks.length, focusRubricCell]
  )

  // Handle Paste from Excel
  const handlePasteRubrics = useCallback(
    (e: React.ClipboardEvent<HTMLInputElement>, startRowIndex: number, startColIndex: number) => {
      const clipboardText = e.clipboardData.getData('text')
      if (!clipboardText || (!clipboardText.includes('\t') && !clipboardText.includes('\n'))) {
        return
      }

      e.preventDefault()
      const targetSubtasks = subtasks.slice(startColIndex)
      const parsedRows = parseRubricsClipboard(clipboardText, targetSubtasks)

      if (parsedRows.length === 0) return

      setRecordsMap((prev) => {
        const nextMap = { ...prev }
        parsedRows.forEach((pRow, rOffset) => {
          const targetIndex = startRowIndex + rOffset
          if (targetIndex >= filteredStudents.length) return
          const targetStudent = filteredStudents[targetIndex]
          const existing = nextMap[targetStudent.roll] || {
            id: `${classId}_${targetStudent.roll}_${phase}_${subject}`,
            schoolId: schoolId || 'school',
            studentId: targetStudent.id,
            classId,
            roll: targetStudent.roll,
            phase,
            subject,
            scores: {}
          }

          nextMap[targetStudent.roll] = {
            ...existing,
            scores: { ...existing.scores, ...pRow },
            updatedAt: new Date().toISOString()
          }
        })

        debouncedSaveRecords(Object.values(nextMap))
        return nextMap
      })

      show(`Excel থেকে ${toBn(parsedRows.length)}টি সারির রুব্রিক স্কোর পেস্ট হয়েছে ✓`, 'success')
    },
    [subtasks, filteredStudents, classId, phase, subject, schoolId, debouncedSaveRecords, show]
  )

  // Bulk tools for rubrics
  const handleBulkRubrics = (mode: 'full' | 'zero_blank' | 'clear') => {
    let msg = ''
    if (mode === 'full') msg = 'সকল শিক্ষার্থীর সব রুব্রিক ঘরে পূর্ণমান দিতে চান?'
    if (mode === 'zero_blank') msg = 'সকল ফাঁকা রুব্রিক ঘরে ০ বসাতে চান?'
    if (mode === 'clear') msg = 'বর্তমান বিষয়ের সকল রুব্রিক স্কোর মুছে ফেলতে চান?'

    if (!window.confirm(msg)) return

    setRecordsMap((prev) => {
      const nextMap = { ...prev }
      for (const s of sortedStudents) {
        const existing = nextMap[s.roll] || {
          id: `${classId}_${s.roll}_${phase}_${subject}`,
          schoolId: schoolId || 'school',
          studentId: s.id,
          classId,
          roll: s.roll,
          phase,
          subject,
          scores: {}
        }
        const updatedScores: Record<string, number | null> = {}

        for (const st of subtasks) {
          if (mode === 'full') {
            updatedScores[st.key] = st.maxScore
          } else if (mode === 'zero_blank') {
            updatedScores[st.key] = existing.scores[st.key] ?? 0
          } else if (mode === 'clear') {
            updatedScores[st.key] = null
          }
        }

        nextMap[s.roll] = {
          ...existing,
          scores: updatedScores,
          updatedAt: new Date().toISOString()
        }
      }

      debouncedSaveRecords(Object.values(nextMap))
      return nextMap
    })

    setBulkMenuOpen(false)
    show('রুব্রিক্স তালিকা হালনাগাদ হয়েছে ✓', 'success')
  }

  // Active student in 1-on-1 mode
  const currentStudent = useMemo(() => {
    return sortedStudents.find((s) => s.roll === activeRoll) || sortedStudents[0]
  }, [sortedStudents, activeRoll])

  const currentRecord = useMemo(() => {
    if (!currentStudent) return null
    return (
      recordsMap[currentStudent.roll] || {
        id: `${classId}_${currentStudent.roll}_${phase}_${subject}`,
        schoolId: schoolId || 'school',
        studentId: currentStudent.id,
        classId,
        roll: currentStudent.roll,
        phase,
        subject,
        scores: {}
      }
    )
  }, [recordsMap, currentStudent, classId, phase, subject, schoolId])

  const currentRubricResult = useMemo(() => {
    return calculateRubricTotal(currentRecord?.scores, subtasks)
  }, [currentRecord, subtasks])

  const currentLevel = useMemo(() => {
    return getCompetencyLevel(
      currentRubricResult.pct,
      currentRubricResult.isAssessed,
      school?.atRiskCutoff ?? 40,
      school?.onTrackCutoff ?? 70
    )
  }, [currentRubricResult, school])

  // Export CSV
  const handleExportCsv = () => {
    const headers = [
      'রোল',
      'নাম',
      ...subtasks.map((st) => `${st.label} (Max ${st.maxScore})`),
      'মোট স্কোর',
      'অর্জন %',
      'দক্ষতার স্তর'
    ]

    const rows = sortedStudents.map((s) => {
      const rec = recordsMap[s.roll]
      const res = calculateRubricTotal(rec?.scores, subtasks)
      const lvl = getCompetencyLevel(res.pct, res.isAssessed)
      return [
        s.roll,
        `"${s.name.replace(/"/g, '""')}"`,
        ...subtasks.map((st) => rec?.scores?.[st.key] ?? ''),
        res.total,
        res.pct.toFixed(1),
        lvl.label
      ].join(',')
    })

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `rubrics-survey-${subject}-${phase}-class${classId}-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
    show('রুব্রিক্স CSV ডাউনলোড হয়েছে', 'success')
  }

  const showSavedBadge = Date.now() - savedAt < 2500 && savedAt > 0

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold mb-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            জাতীয় FLN ডায়াগনস্টিক ও EGRA/EGMA রুব্রিক্স
          </div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold text-gray-900 tracking-tight flex items-center gap-2.5">
            <SkillGapIcon size={26} className="text-bd-green-800" />
            <span>বেইজলাইন ও ডায়াগনস্টিক রুব্রিক্স এন্ট্রি</span>
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {school?.name || 'বিদ্যালয়'} • বাংলা, গণিত ও ইংরেজি ফাউন্ডেশনাল দক্ষতার সাব-টাস্কভিত্তিক সূক্ষ্ম মূল্যায়ন।
          </p>
        </div>

        {/* Quick Nav Tools */}
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/app/skill-gap"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-bd-green-800 text-white hover:bg-bd-green-900 shadow-md shadow-bd-green-900/15 transition-all"
          >
            <SkillGapIcon size={15} className="text-white" />
            <span>স্কিল-গ্যাপ হিটম্যাপ</span>
          </Link>
          <Link
            to="/app/marks-entry"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 shadow-xs transition-all"
          >
            <TableIcon size={15} className="text-gray-500" />
            <span>স্প্রেডশিট নম্বর</span>
          </Link>
          <Link
            to="/app/data-entry"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 shadow-xs transition-all"
          >
            <DataEntryIcon size={15} className="text-gray-500" />
            <span>এন্ট্রি ককপিট</span>
          </Link>
        </div>
      </div>

      {/* Class & Phase & Subject Selectors */}
      <div className="glass-card p-4 rounded-2xl border border-gray-200/80 bg-white shadow-xs space-y-4">
        {/* Class Pills */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gray-100">
          <div className="flex items-center gap-2 overflow-x-auto pb-1" tabIndex={0} role="region" aria-label="শ্রেণি নির্বাচন">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider mr-1">শ্রেণি:</span>
            {CLASS_OPTIONS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setClassId(c.id)
                  setActiveRoll(1)
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                  classId === c.id
                    ? 'bg-bd-green-800 text-white shadow-sm'
                    : 'bg-gray-100 text-slate-700 hover:bg-gray-200'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>

          {/* Phase Selector */}
          <div className="inline-flex rounded-xl bg-gray-100 p-1 border border-gray-200 text-xs font-semibold">
            {[
              { p: 'baseline', label: '১ম • বেইজলাইন (Baseline)' },
              { p: 'midline', label: '২য় • মিডলাইন (Midline)' },
              { p: 'endline', label: '৩য় • এন্ডলাইন (Endline)' }
            ].map((item) => (
              <button
                key={item.p}
                type="button"
                onClick={() => setPhase(item.p as FLNPhase)}
                className={`px-3 py-1.5 rounded-lg transition-all ${
                  phase === item.p
                    ? 'bg-bd-green-800 text-white shadow-sm font-bold'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Subject Tabs & View Mode */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          {/* Subjects */}
          <div className="flex items-center gap-1.5">
            {[
              { s: 'bangla', label: 'বাংলা রুব্রিক (EGRA)', icon: '🇧🇩' },
              { s: 'math', label: 'গণিত রুব্রিক (EGMA)', icon: '📐' },
              { s: 'english', label: 'ইংরেজি রুব্রিক (English)', icon: '🔤' }
            ].map((item) => (
              <button
                key={item.s}
                type="button"
                onClick={() => setSubject(item.s as RubricSubject)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                  subject === item.s
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <span>{item.icon}</span>
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          {/* View Mode Toggle: Spreadsheet vs 1-on-1 */}
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl bg-gray-100 p-1 border border-gray-200 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setViewMode('spreadsheet')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all ${
                  viewMode === 'spreadsheet'
                    ? 'bg-white text-bd-green-950 font-bold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <TableIcon size={14} />
                <span>স্প্রেডশিট গ্রিড ভিউ</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('one_on_one')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all ${
                  viewMode === 'one_on_one'
                    ? 'bg-white text-bd-green-950 font-bold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <TimerIcon size={14} />
                <span>১-অন-১ সমীক্ষা মোড</span>
              </button>
            </div>

            {/* Autosave badge */}
            <div className="text-xs text-slate-500 font-medium">
              {isSaving ? (
                <span className="text-amber-600 animate-pulse">সংরক্ষণ হচ্ছে…</span>
              ) : showSavedBadge ? (
                <span className="text-emerald-700 font-bold inline-flex items-center gap-1">
                  <CheckIcon size={13} className="text-emerald-600" />
                  <span>সংরক্ষিত ✓</span>
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* KPI Diagnostic Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="glass-card p-4 border border-gray-200/80 bg-white">
          <div className="text-xs font-semibold text-slate-600">মোট শিক্ষার্থী</div>
          <div className="text-2xl font-heading font-bold text-gray-900 mt-1">
            {toBn(classSummary.totalStudents)} জন
          </div>
          <div className="text-xs text-slate-500 mt-0.5">শ্রেণি: {CLASS_OPTIONS.find((c) => c.id === classId)?.name}</div>
        </div>

        <div className="glass-card p-4 border border-blue-100 bg-blue-50/40">
          <div className="text-xs font-semibold text-blue-800">সমীক্ষা সম্পন্ন</div>
          <div className="text-2xl font-heading font-bold text-blue-900 mt-1">
            {toBn(classSummary.assessedCount)} জন
          </div>
          <div className="text-xs text-blue-700 mt-0.5 font-medium">
            পূর্ণতা: {toBn(classSummary.completionPct.toFixed(0))}%
          </div>
        </div>

        <div className="glass-card p-4 border border-emerald-100 bg-emerald-50/40">
          <div className="text-xs font-semibold text-emerald-800">অন-ট্র্যাক (≥৭০%)</div>
          <div className="text-2xl font-heading font-bold text-emerald-900 mt-1">
            {toBn(classSummary.onTrackCount)} জন
          </div>
          <div className="text-xs text-emerald-700 mt-0.5 font-medium">কাঙ্ক্ষিত মান অর্জিত</div>
        </div>

        <div className="glass-card p-4 border border-rose-100 bg-rose-50/30">
          <div className="text-xs font-semibold text-rose-800">ঝুঁকিপূর্ণ (&lt;৪০%)</div>
          <div className="text-2xl font-heading font-bold text-rose-900 mt-1">
            {toBn(classSummary.atRiskStudentsCount)} জন
          </div>
          <div className="text-xs text-rose-700 mt-0.5 font-medium">রিমিডিয়াল সহায়তা প্রয়োজন</div>
        </div>

        <div className="glass-card p-4 border border-purple-100 bg-purple-50/40 col-span-2 lg:col-span-1">
          <div className="text-xs font-semibold text-purple-800">শ্রেণি গড় অর্জন</div>
          <div className="text-2xl font-heading font-bold text-purple-900 mt-1">
            {toBn(classSummary.overallAvgPct.toFixed(1))}%
          </div>
          <div className="w-full bg-purple-200 rounded-full h-1.5 mt-2 overflow-hidden">
            <div
              className="bg-purple-600 h-1.5 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, classSummary.overallAvgPct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* VIEW MODE 1: SPREADSHEET MATRIX GRID */}
      {viewMode === 'spreadsheet' && (
        <div className="space-y-4">
          {/* Action Toolbar */}
          <div className="glass-card p-3 rounded-2xl border border-gray-200 bg-white flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <div className="relative min-w-[200px]">
                <SearchIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="রোল বা নাম খুঁজুন…"
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:border-bd-green-700 outline-none transition-all"
                />
              </div>

              {/* Bulk Menu */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setBulkMenuOpen(!bulkMenuOpen)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-gray-100 hover:bg-gray-200 text-slate-800 border border-gray-300 transition-all"
                >
                  <SparklesIcon size={13} className="text-bd-green-700" />
                  <span>দ্রুত পূরণ</span>
                </button>

                {bulkMenuOpen && (
                  <div
                    className="absolute left-0 top-full mt-1.5 w-60 rounded-2xl bg-white shadow-xl border border-gray-200 py-1.5 z-40 text-xs animate-slide-up"
                    onClick={() => setBulkMenuOpen(false)}
                  >
                    <button
                      type="button"
                      onClick={() => handleBulkRubrics('zero_blank')}
                      className="w-full text-left px-3 py-2 hover:bg-emerald-50 text-slate-700 flex items-center justify-between"
                    >
                      <span>ফাঁকা ঘরে ০ দিন</span>
                      <span className="text-[10px] bg-gray-100 px-1.5 py-0.5 rounded text-gray-500">Auto 0</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBulkRubrics('full')}
                      className="w-full text-left px-3 py-2 hover:bg-emerald-50 text-slate-700 flex items-center justify-between"
                    >
                      <span>সকলকে পূর্ণমান দিন</span>
                      <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">Full</span>
                    </button>
                    <div className="border-t border-gray-100 my-1" />
                    <button
                      type="button"
                      onClick={() => handleBulkRubrics('clear')}
                      className="w-full text-left px-3 py-2 hover:bg-rose-50 text-rose-700 font-semibold flex items-center gap-1.5"
                    >
                      <TrashIcon size={12} />
                      <span>সকল স্কোর রিসেট করুন</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                title="CSV ডাউনলোড"
                className="p-1.5 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-slate-700 transition-all"
              >
                <DownloadIcon size={15} />
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                title="প্রিন্ট করুন"
                className="p-1.5 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-slate-700 transition-all"
              >
                <PrinterIcon size={15} />
              </button>
            </div>
          </div>

          {/* Helper Keyboard shortcuts */}
          <div className="px-4 py-2.5 bg-emerald-50/60 border border-emerald-100 rounded-xl text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardIcon size={14} className="text-emerald-700 shrink-0" />
              <span>
                <b>স্প্রেডশিট শর্টকাট:</b> <kbd className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 font-mono text-[11px]">Enter</kbd> / <kbd className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 font-mono text-[11px]">↓</kbd> নিচে যান • <kbd className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 font-mono text-[11px]">Tab</kbd> / <kbd className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 font-mono text-[11px]">→</kbd> ডানে যান • <kbd className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 font-mono text-[11px]">Ctrl+V</kbd> Excel থেকে সরাসরি পেস্ট
              </span>
            </div>
          </div>

          {/* Spreadsheet Table */}
          <div
            tabIndex={0}
            role="region"
            aria-label="বেইজলাইন রুব্রিক্স স্কোর টেবিল"
            className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm"
          >
            <table className="w-full border-collapse text-sm text-left">
              <caption className="sr-only">বেইজলাইন রুব্রিক্স মূল্যায়ন স্কোরশিট</caption>
              <thead>
                <tr className="bg-slate-900 text-white text-xs font-semibold select-none">
                  <th className="py-3 px-3.5 w-14 text-center sticky left-0 z-20 bg-slate-900 border-r border-slate-700">
                    রোল
                  </th>
                  <th className="py-3 px-4 min-w-[140px] sticky left-14 z-20 bg-slate-900 border-r border-slate-700">
                    শিক্ষার্থীর নাম
                  </th>
                  {subtasks.map((st) => (
                    <th
                      key={st.key}
                      className="py-3 px-3 text-center min-w-[110px] border-r border-slate-800 bg-slate-800/90"
                    >
                      <div className="truncate font-heading font-bold" title={st.desc}>
                        {st.label}
                      </div>
                      <div className="text-[11px] font-mono text-emerald-400 font-normal">
                        মান: {toBn(st.maxScore)}
                      </div>
                    </th>
                  ))}
                  <th className="py-3 px-3 text-center w-20 bg-slate-800/60 border-r border-slate-800">
                    মোট স্কোর
                  </th>
                  <th className="py-3 px-3 text-center w-16 bg-slate-800/60 border-r border-slate-800">
                    অর্জন %
                  </th>
                  <th className="py-3 px-3.5 text-center w-28 bg-slate-800/60">
                    দক্ষতার স্তর
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 font-mono text-xs">
                {filteredStudents.map((s, rowIndex) => {
                  const rec = recordsMap[s.roll]
                  const res = calculateRubricTotal(rec?.scores, subtasks)
                  const lvl = getCompetencyLevel(
                    res.pct,
                    res.isAssessed,
                    school?.atRiskCutoff ?? 40,
                    school?.onTrackCutoff ?? 70
                  )

                  return (
                    <tr
                      key={s.id}
                      className={`hover:bg-emerald-50/30 transition-colors ${
                        lvl.level === 'at_risk' ? 'bg-rose-50/20' : ''
                      }`}
                    >
                      {/* Roll */}
                      <td className="py-2.5 px-3.5 text-center font-bold text-gray-900 sticky left-0 z-10 bg-white border-r border-gray-200">
                        {toBn(s.roll)}
                      </td>

                      {/* Name */}
                      <td className="py-2.5 px-4 font-body font-medium text-gray-900 sticky left-14 z-10 bg-white border-r border-gray-200 truncate max-w-[160px]">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveRoll(s.roll)
                            setViewMode('one_on_one')
                          }}
                          className="text-left hover:text-emerald-800 hover:underline"
                          title="১-অন-১ সমীক্ষা খুলুন"
                        >
                          {s.name}
                        </button>
                      </td>

                      {/* Editable Subtask Cells */}
                      {subtasks.map((st, colIndex) => {
                        const rawScore = rec?.scores?.[st.key]
                        const cellKey = `${s.roll}_${st.key}`
                        const hasError = !!cellErrors[cellKey]
                        const isAtRiskScore =
                          rawScore != null && (rawScore / st.maxScore) * 100 < 40
                        const isCellActive =
                          activeCell?.roll === s.roll && activeCell?.key === st.key

                        return (
                          <td
                            key={st.key}
                            className={`p-1 text-center border-r border-gray-100 relative ${
                              isAtRiskScore ? 'bg-rose-50/40' : ''
                            }`}
                          >
                            <input
                              ref={(el) => {
                                inputRefs.current[cellKey] = el
                              }}
                              type="text"
                              inputMode="numeric"
                              value={rawScore == null ? '' : String(rawScore)}
                              placeholder="—"
                              onFocus={() => setActiveCell({ roll: s.roll, key: st.key })}
                              onBlur={() => {
                                if (isCellActive) setActiveCell(null)
                              }}
                              onChange={(e) =>
                                handleScoreChange(s.roll, st.key, e.target.value, st.maxScore)
                              }
                              onKeyDown={(e) =>
                                handleCellKeyDown(e, rowIndex, colIndex)
                              }
                              onPaste={(e) => handlePasteRubrics(e, rowIndex, colIndex)}
                              aria-label={`রোল ${s.roll} ${s.name} এর ${st.label} স্কোর`}
                              className={`w-full h-8 text-center rounded-lg font-mono font-bold text-sm outline-none transition-all ${
                                hasError
                                  ? 'border-2 border-rose-500 bg-rose-50 text-rose-800'
                                  : isCellActive
                                  ? 'ring-2 ring-bd-green-700 bg-emerald-50 text-bd-green-950 font-extrabold shadow-sm'
                                  : isAtRiskScore
                                  ? 'text-rose-700 bg-rose-50/40 hover:bg-rose-50 border border-rose-200'
                                  : rawScore == null
                                  ? 'text-slate-400 bg-transparent hover:bg-gray-50 border border-dashed border-gray-200'
                                  : 'text-slate-900 bg-transparent hover:bg-gray-50 border border-transparent'
                              }`}
                            />
                            {hasError && (
                              <div className="absolute left-1/2 -bottom-2 -translate-x-1/2 bg-rose-800 text-white text-[9px] px-1.5 py-0.5 rounded shadow-lg z-30 whitespace-nowrap pointer-events-none">
                                {cellErrors[cellKey]}
                              </div>
                            )}
                          </td>
                        )
                      })}

                      {/* Total Score */}
                      <td className="py-2.5 px-3 text-center font-bold text-gray-900 bg-slate-50/60 border-r border-gray-100">
                        {toBn(res.total)} <span className="text-[10px] text-slate-400">/{toBn(res.maxTotal)}</span>
                      </td>

                      {/* Achievement % */}
                      <td className="py-2.5 px-3 text-center text-slate-800 bg-slate-50/60 border-r border-gray-100">
                        {res.isAssessed ? `${toBn(res.pct.toFixed(1))}%` : '—'}
                      </td>

                      {/* Competency Level */}
                      <td className="py-2.5 px-3.5 text-center bg-slate-50/60">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] border font-body ${lvl.badgeClass}`}
                        >
                          {lvl.label}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>

              {/* Table Footer: Class Stats */}
              <tfoot className="bg-slate-100 text-slate-800 font-mono text-xs border-t-2 border-slate-300 select-none">
                <tr className="font-semibold">
                  <td colSpan={2} className="py-3 px-4 font-body font-bold sticky left-0 bg-slate-100 border-r border-slate-300">
                    শ্রেণি গড় ও ঝুঁকি %
                  </td>
                  {classSummary.tasks.map((t) => (
                    <td key={t.key} className="py-2 px-2 text-center border-r border-slate-200">
                      <div className="font-bold text-slate-900">{toBn(t.avgScore.toFixed(1))}</div>
                      <div
                        className={`text-[10px] font-bold ${
                          t.atRiskPct >= 40 ? 'text-rose-600' : 'text-slate-500'
                        }`}
                      >
                        ঝুঁকি: {toBn(t.atRiskPct.toFixed(0))}%
                      </div>
                    </td>
                  ))}
                  <td className="py-3 px-3 text-center font-bold text-slate-900 border-r border-slate-200">
                    {toBn(classSummary.overallAvgScore.toFixed(1))}
                  </td>
                  <td className="py-3 px-3 text-center font-bold text-slate-900 border-r border-slate-200">
                    {toBn(classSummary.overallAvgPct.toFixed(1))}%
                  </td>
                  <td className="py-3 px-3 text-center font-body text-xs font-semibold text-emerald-800">
                    অন-ট্র্যাক: {toBn(classSummary.onTrackCount)} জন
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* VIEW MODE 2: 1-ON-1 INDIVIDUAL STUDENT DIAGNOSTIC CARD */}
      {viewMode === 'one_on_one' && currentStudent && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column: Student Selector & 1-Minute CWPM Stopwatch */}
          <div className="space-y-4">
            {/* Student Navigation Card */}
            <div className="glass-card p-5 rounded-2xl border border-gray-200 bg-white space-y-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="font-heading font-bold text-gray-900 text-base">শিক্ষার্থী নির্বাচন</h3>
                <span className="text-xs bg-emerald-50 text-emerald-800 font-semibold px-2 py-0.5 rounded-md border border-emerald-200">
                  রোল {toBn(currentStudent.roll)}
                </span>
              </div>

              {/* Student Dropdown */}
              <select
                value={activeRoll}
                onChange={(e) => setActiveRoll(Number(e.target.value))}
                className="w-full text-sm font-semibold p-2.5 rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:border-emerald-600 outline-none"
              >
                {sortedStudents.map((s) => (
                  <option key={s.id} value={s.roll}>
                    রোল {s.roll} — {s.name}
                  </option>
                ))}
              </select>

              {/* Prev / Next navigation buttons */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={activeRoll <= 1}
                  onClick={() => setActiveRoll((r) => Math.max(1, r - 1))}
                  className="flex-1 py-2 rounded-xl text-xs font-semibold border border-gray-200 bg-gray-50 hover:bg-gray-100 disabled:opacity-40 transition-all flex items-center justify-center gap-1"
                >
                  <ArrowLeftIcon size={13} />
                  <span>পূর্ববর্তী</span>
                </button>
                <button
                  type="button"
                  disabled={activeRoll >= sortedStudents.length}
                  onClick={() => setActiveRoll((r) => Math.min(sortedStudents.length, r + 1))}
                  className="flex-1 py-2 rounded-xl text-xs font-semibold bg-bd-green-800 text-white hover:bg-bd-green-900 disabled:opacity-40 shadow-sm transition-all flex items-center justify-center gap-1"
                >
                  <span>পরবর্তী</span>
                  <ArrowRightIcon size={13} />
                </button>
              </div>

              {/* Current Student Profile Snapshot */}
              <div className="pt-3 border-t border-gray-100 text-xs space-y-1.5 text-slate-600">
                <div className="flex justify-between">
                  <span>অভিভাবক:</span>
                  <span className="font-medium text-slate-800">{currentStudent.guardian || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span>গ্রাম:</span>
                  <span className="font-medium text-slate-800">{currentStudent.village || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span>মোট প্রাপ্ত স্কোর:</span>
                  <span className="font-bold text-emerald-800">
                    {toBn(currentRubricResult.total)} / {toBn(currentRubricResult.maxTotal)} ({toBn(currentRubricResult.pct.toFixed(1))}%)
                  </span>
                </div>
                <div className="flex justify-between items-center pt-1">
                  <span>দক্ষতার স্তর:</span>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] border ${currentLevel.badgeClass}`}>
                    {currentLevel.label}
                  </span>
                </div>
              </div>
            </div>

            {/* 1-Minute CWPM Oral Reading Stopwatch */}
            <div className="glass-card p-5 rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 to-teal-50/40 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TimerIcon size={18} className="text-emerald-800" />
                  <h4 className="font-heading font-bold text-emerald-950 text-sm">
                    ১ মিনিট রিডিং স্টপওয়াচ (CWPM)
                  </h4>
                </div>
                <span className="text-xs font-mono font-bold bg-white px-2 py-0.5 rounded-md border border-emerald-200 text-emerald-900">
                  {toBn(timerSeconds)} সেকেন্ড
                </span>
              </div>
              <p className="text-xs text-emerald-800 leading-relaxed">
                শিক্ষার্থীকে ১ মিনিট অনুচ্ছেদ পড়তে দিন। সময় শেষ হলে মোট সঠিক পঠিত শব্দ গণনা করে সাবলীলতা ঘরে লিখুন।
              </p>

              {/* Timer Dial & Controls */}
              <div className="flex items-center justify-between pt-1">
                <div className="text-3xl font-mono font-extrabold text-emerald-950">
                  00:{timerSeconds < 10 ? `0${timerSeconds}` : timerSeconds}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTimerRunning(!timerRunning)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold text-white shadow-sm flex items-center gap-1.5 transition-all ${
                      timerRunning ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-700 hover:bg-emerald-800'
                    }`}
                  >
                    {timerRunning ? <PauseIcon size={13} /> : <PlayIcon size={13} />}
                    <span>{timerRunning ? 'থামান' : 'শুরু করুন'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={resetTimer}
                    title="রিসেট"
                    className="p-1.5 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-800 transition-all"
                  >
                    <RotateCcwIcon size={14} />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: 1-on-1 Subtask Scoring Form */}
          <div className="lg:col-span-2 space-y-4">
            <div className="glass-card p-6 rounded-2xl border border-gray-200 bg-white shadow-sm space-y-6">
              <div className="flex items-center justify-between pb-3 border-b border-gray-100">
                <div>
                  <h3 className="font-heading font-bold text-gray-900 text-lg">
                    {currentStudent.name} — রুব্রিক মূল্যায়ন
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {PHASE_LABELS[phase]} • বিষয়: {subject === 'bangla' ? 'বাংলা' : subject === 'math' ? 'গণিত' : 'ইংরেজি'}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">মূল্যায়ন পূর্ণতা</div>
                  <div className="text-sm font-bold text-emerald-800">
                    {toBn(currentRubricResult.enteredCount)} / {toBn(currentRubricResult.totalSubtasks)} টাস্ক
                  </div>
                </div>
              </div>

              {/* Subtask Scoring List */}
              <div className="space-y-5">
                {subtasks.map((st, i) => {
                  const val = currentRecord?.scores?.[st.key]
                  const cellKey = `${currentStudent.roll}_${st.key}`
                  const error = cellErrors[cellKey]

                  return (
                    <div
                      key={st.key}
                      className="p-4 rounded-2xl border border-gray-100 bg-gray-50/60 hover:bg-gray-50 transition-all space-y-2.5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                        <div>
                          <div className="font-heading font-bold text-sm text-gray-900 flex items-center gap-2">
                            <span className="w-5 h-5 rounded-full bg-slate-900 text-white text-xs flex items-center justify-center font-bold font-mono">
                              {i + 1}
                            </span>
                            <span>{st.label}</span>
                          </div>
                          <p className="text-xs text-slate-600 mt-0.5 ml-7">{st.desc}</p>
                        </div>
                        <div className="text-xs font-mono font-bold text-emerald-800 shrink-0 ml-7 sm:ml-0">
                          পূর্ণমান: {toBn(st.maxScore)} {st.unit ? `(${st.unit})` : ''}
                        </div>
                      </div>

                      {/* Scoring Inputs & Presets */}
                      <div className="flex flex-wrap items-center gap-2 ml-7">
                        {/* Direct input */}
                        <div className="relative w-28">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={val == null ? '' : String(val)}
                            placeholder="স্কোর দিন"
                            onChange={(e) =>
                              handleScoreChange(currentStudent.roll, st.key, e.target.value, st.maxScore)
                            }
                            className={`w-full py-1.5 px-3 text-center text-sm font-mono font-bold rounded-xl border bg-white focus:outline-none transition-all ${
                              error
                                ? 'border-rose-500 text-rose-800 ring-2 ring-rose-200'
                                : 'border-gray-200 focus:border-bd-green-700 focus:ring-2 focus:ring-emerald-100'
                            }`}
                          />
                        </div>

                        {/* Quick preset buttons */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleScoreChange(currentStudent.roll, st.key, '0', st.maxScore)
                            }
                            className="px-2.5 py-1 text-xs font-mono rounded-lg bg-gray-200 hover:bg-gray-300 text-slate-700"
                          >
                            ০
                          </button>
                          {st.maxScore > 5 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleScoreChange(
                                  currentStudent.roll,
                                  st.key,
                                  String(Math.round(st.maxScore / 2)),
                                  st.maxScore
                                )
                              }
                              className="px-2.5 py-1 text-xs font-mono rounded-lg bg-gray-200 hover:bg-gray-300 text-slate-700"
                            >
                              ৫০%
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              handleScoreChange(
                                currentStudent.roll,
                                st.key,
                                String(st.maxScore),
                                st.maxScore
                              )
                            }
                            className="px-2.5 py-1 text-xs font-mono font-semibold rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-900"
                          >
                            পূর্ণমান ({toBn(st.maxScore)})
                          </button>
                          {val != null && (
                            <button
                              type="button"
                              onClick={() =>
                                handleScoreChange(currentStudent.roll, st.key, '', st.maxScore)
                              }
                              className="px-2 py-1 text-xs rounded-lg text-rose-600 hover:bg-rose-50"
                              title="ক্লিয়ার"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      </div>

                      {error && (
                        <p className="text-xs text-rose-600 font-medium ml-7" role="alert">
                          {error}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>

              {/* Save & Advance Next Student Button */}
              <div className="pt-4 border-t border-gray-100 flex items-center justify-between">
                <span className="text-xs text-slate-500 font-medium">
                  {showSavedBadge ? '✓ সমস্ত স্কোর সংরক্ষিত' : 'টাইপ করার সাথে সাথে সংরক্ষিত হয়'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    show(`${currentStudent.name}-এর রুব্রিক স্কোর সংরক্ষিত হয়েছে ✓`, 'success')
                    if (activeRoll < sortedStudents.length) {
                      setActiveRoll(activeRoll + 1)
                      window.scrollTo({ top: 0, behavior: 'smooth' })
                    }
                  }}
                  className="px-5 py-2.5 rounded-xl bg-bd-green-800 hover:bg-bd-green-900 text-white font-semibold text-sm shadow-md shadow-bd-green-900/15 transition-all flex items-center gap-2"
                >
                  <span>সংরক্ষণ ও পরবর্তী শিক্ষার্থী →</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

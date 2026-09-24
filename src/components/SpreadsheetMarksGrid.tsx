import { useState, useMemo, useRef, useEffect, useCallback } from 'react'
import type { Student, ClassConfig, GradingScaleRow, TermKey } from '../types'
import {
  calculateTotal,
  calculateAverage,
  lookupGpaAndGrade,
  calculateResult,
  calculateMeritRank,
  getStudentTermMarks,
  passThreshold,
  getActiveSubjects
} from '../lib/calculations'
import {
  parseMarkInput,
  parseSpreadsheetPaste,
  calculateSpreadsheetStats,
  applyBulkMarksOperation
} from '../lib/spreadsheet'
import { useDebouncedCallback } from '../hooks/useDebouncedCallback'
import { db } from '../db/schema'
import { useToast } from './Toast'
import {
  CheckIcon,
  SearchIcon,
  TrashIcon,
  ClipboardIcon,
  SparklesIcon,
  DownloadIcon
} from './Icons'

const BN_DIGITS = '০১২৩৪৫৬৭৮৯'
function toBn(n: number | string): string {
  return String(n).replace(/\d/g, (d) => BN_DIGITS[parseInt(d, 10)])
}

const RESULT_STYLE: Record<'Pass' | 'Fail' | 'Incomplete', string> = {
  Pass: 'bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold',
  Fail: 'bg-rose-50 text-rose-800 border-rose-200 font-semibold',
  Incomplete: 'bg-amber-50 text-amber-900 border-amber-200 font-semibold'
}

const RESULT_LABEL: Record<'Pass' | 'Fail' | 'Incomplete', string> = {
  Pass: 'উত্তীর্ণ',
  Fail: 'অনুত্তীর্ণ',
  Incomplete: 'অসম্পূর্ণ'
}

interface SpreadsheetMarksGridProps {
  classConfig: ClassConfig
  students: Student[]
  scale: GradingScaleRow[]
  term: TermKey
  onTermChange?: (term: TermKey) => void
  readOnly?: boolean
}

export function SpreadsheetMarksGrid({
  classConfig,
  students,
  scale,
  term,
  onTermChange,
  readOnly = false
}: SpreadsheetMarksGridProps) {
  const { show } = useToast()
  const [filterQuery, setFilterQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'incomplete' | 'fail' | 'pass'>('all')
  const [activeCell, setActiveCell] = useState<{ studentId: string; subjectName: string } | null>(null)
  const [cellErrors, setCellErrors] = useState<Record<string, string>>({})
  const [savedAt, setSavedAt] = useState<number>(0)
  const [isSaving, setIsSaving] = useState(false)
  const [bulkMenuOpen, setBulkMenuOpen] = useState(false)

  // Local state for snappy typing without lag
  const [localStudents, setLocalStudents] = useState<Student[]>(students)
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({})

  useEffect(() => {
    setLocalStudents(students)
  }, [students])

  const activeSubjects = useMemo(() => getActiveSubjects(classConfig), [classConfig])
  const threshold = scale && scale.length ? passThreshold(scale) : 33

  // Debounced database sync
  const debouncedSaveToDb = useDebouncedCallback(async (updatedList: Student[]) => {
    try {
      setIsSaving(true)
      await db.students.bulkPut(updatedList)
      setSavedAt(Date.now())
    } catch {
      show('ডাটাবেসে সংরক্ষণে সমস্যা হয়েছে', 'error')
    } finally {
      setIsSaving(false)
    }
  }, 400)

  // Sort students by roll
  const sortedStudents = useMemo(() => {
    return [...localStudents].sort((a, b) => (a.roll || 0) - (b.roll || 0))
  }, [localStudents])

  // Filter students
  const filteredStudents = useMemo(() => {
    let list = sortedStudents
    if (filterQuery.trim()) {
      const q = filterQuery.normalize('NFC').toLowerCase()
      list = list.filter(
        (s) =>
          s.name.normalize('NFC').toLowerCase().includes(q) ||
          String(s.roll).includes(q) ||
          (s.village && s.village.normalize('NFC').toLowerCase().includes(q))
      )
    }
    if (statusFilter !== 'all') {
      list = list.filter((s) => {
        const res = calculateResult(s, classConfig, scale, term)
        if (statusFilter === 'incomplete') return res === 'Incomplete'
        if (statusFilter === 'fail') return res === 'Fail'
        if (statusFilter === 'pass') return res === 'Pass'
        return true
      })
    }
    return list
  }, [sortedStudents, filterQuery, statusFilter, classConfig, scale, term])

  // Merit ranks
  const ranks = useMemo(() => {
    return calculateMeritRank(sortedStudents, classConfig, term)
  }, [sortedStudents, classConfig, term])

  // Class & subject level stats
  const stats = useMemo(() => {
    return calculateSpreadsheetStats(sortedStudents, classConfig, scale, term)
  }, [sortedStudents, classConfig, scale, term])

  // Cell change handler
  const handleCellChange = useCallback(
    (studentId: string, subjectName: string, rawVal: string, fullMarks: number) => {
      const parsed = parseMarkInput(rawVal, fullMarks)
      const cellKey = `${studentId}_${subjectName}`

      if (!parsed.valid && parsed.error) {
        setCellErrors((prev) => ({ ...prev, [cellKey]: parsed.error! }))
      } else {
        setCellErrors((prev) => {
          const next = { ...prev }
          delete next[cellKey]
          return next
        })
      }

      setLocalStudents((prev) => {
        const next = prev.map((s) => {
          if (s.id !== studentId) return s
          const currentTermMarks = { ...getStudentTermMarks(s, term), [subjectName]: parsed.value }
          const updatedTermMarks = {
            ...(s.termMarks ?? { term1: s.marks ?? {}, term2: {}, term3: {} }),
            [term]: currentTermMarks
          }
          return {
            ...s,
            marks: term === 'term1' ? currentTermMarks : (s.marks ?? currentTermMarks),
            termMarks: updatedTermMarks
          }
        })
        debouncedSaveToDb(next)
        return next
      })
    },
    [term, debouncedSaveToDb]
  )

  // Navigate focus across the spreadsheet matrix
  const focusCell = useCallback(
    (rowIndex: number, colIndex: number) => {
      const student = filteredStudents[rowIndex]
      const subject = activeSubjects[colIndex]
      if (student && subject) {
        const cellKey = `${student.id}_${subject.name}`
        const el = inputRefs.current[cellKey]
        if (el) {
          el.focus()
          el.select()
          setActiveCell({ studentId: student.id, subjectName: subject.name })
        }
      }
    },
    [filteredStudents, activeSubjects]
  )

  // Keyboard navigation inside cell
  const handleKeyDown = useCallback(
    (
      e: React.KeyboardEvent<HTMLInputElement>,
      rowIndex: number,
      colIndex: number
    ) => {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault()
        if (rowIndex < filteredStudents.length - 1) {
          focusCell(rowIndex + 1, colIndex)
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        if (rowIndex > 0) {
          focusCell(rowIndex - 1, colIndex)
        }
      } else if (e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey)) {
        if (e.key === 'ArrowRight' && e.currentTarget.selectionEnd !== e.currentTarget.value.length) {
          return // Let cursor move inside text if not at end
        }
        e.preventDefault()
        if (colIndex < activeSubjects.length - 1) {
          focusCell(rowIndex, colIndex + 1)
        } else if (rowIndex < filteredStudents.length - 1) {
          focusCell(rowIndex + 1, 0)
        }
      } else if (e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey)) {
        if (e.key === 'ArrowLeft' && e.currentTarget.selectionStart !== 0) {
          return // Let cursor move inside text if not at start
        }
        e.preventDefault()
        if (colIndex > 0) {
          focusCell(rowIndex, colIndex - 1)
        } else if (rowIndex > 0) {
          focusCell(rowIndex - 1, activeSubjects.length - 1)
        }
      } else if (e.key === 'Escape') {
        e.currentTarget.blur()
        setActiveCell(null)
      }
    },
    [filteredStudents.length, activeSubjects.length, focusCell]
  )

  // Handle Paste from Excel / Google Sheets
  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLInputElement>, startRowIndex: number, startColIndex: number) => {
      const clipboardText = e.clipboardData.getData('text')
      if (!clipboardText || (!clipboardText.includes('\t') && !clipboardText.includes('\n'))) {
        return // Allow normal single-cell typing/paste
      }

      e.preventDefault()
      const subjectNames = activeSubjects.slice(startColIndex).map((s) => s.name)
      const parsedRows = parseSpreadsheetPaste(clipboardText, subjectNames)

      if (parsedRows.length === 0) return

      setLocalStudents((prev) => {
        const copy = [...prev]
        parsedRows.forEach((pRow, rOffset) => {
          const targetIndex = startRowIndex + rOffset
          if (targetIndex >= filteredStudents.length) return
          const targetStudent = filteredStudents[targetIndex]
          const originalIndex = copy.findIndex((s) => s.id === targetStudent.id)
          if (originalIndex === -1) return

          const currentStudent = copy[originalIndex]
          const currentTermMarks = { ...getStudentTermMarks(currentStudent, term) }

          Object.entries(pRow).forEach(([sName, val]) => {
            const subj = activeSubjects.find((s) => s.name === sName)
            if (subj && (val == null || (val >= 0 && val <= subj.fullMarks))) {
              currentTermMarks[sName] = val
            }
          })

          const updatedTermMarks = {
            ...(currentStudent.termMarks ?? { term1: currentStudent.marks ?? {}, term2: {}, term3: {} }),
            [term]: currentTermMarks
          }

          copy[originalIndex] = {
            ...currentStudent,
            marks: term === 'term1' ? currentTermMarks : (currentStudent.marks ?? currentTermMarks),
            termMarks: updatedTermMarks
          }
        })

        debouncedSaveToDb(copy)
        return copy
      })

      show(`Excel থেকে ${toBn(parsedRows.length)}টি সারির নম্বর সফলভাবে পেস্ট হয়েছে ✓`, 'success')
    },
    [activeSubjects, filteredStudents, term, debouncedSaveToDb, show]
  )

  // Bulk Operations
  const handleBulkOperation = (
    mode: 'full' | 'zero_blank' | 'clear_subject' | 'clear_all',
    targetSubject?: string
  ) => {
    let confirmMsg = ''
    if (mode === 'zero_blank') {
      confirmMsg = 'সব ফাঁকা নম্বর ঘরে ০ বসাতে চান?'
    } else if (mode === 'full') {
      confirmMsg = targetSubject
        ? `সব শিক্ষার্থীর "${targetSubject}" বিষয়ে পূর্ণমান দিতে চান?`
        : 'সব শিক্ষার্থীর সকল বিষয়ে পূর্ণমান দিতে চান?'
    } else if (mode === 'clear_subject') {
      confirmMsg = `"${targetSubject}" বিষয়ের সকল নম্বর মুছে ফেলতে চান?`
    } else if (mode === 'clear_all') {
      confirmMsg = 'সকল বিষয়ের সকল নম্বর মুছে ফেলতে চান?'
    }

    if (!window.confirm(confirmMsg)) return

    const updated = applyBulkMarksOperation(localStudents, activeSubjects, term, mode, targetSubject)
    setLocalStudents(updated)
    debouncedSaveToDb(updated)
    setBulkMenuOpen(false)
    show('নম্বর তালিকা হালনাগাদ হয়েছে ✓', 'success')
  }

  // Export CSV
  const handleExportCsv = () => {
    const headers = ['রোল', 'নাম', 'মেধা স্থান', ...activeSubjects.map((s) => `${s.name} (${s.fullMarks})`), 'মোট', 'গড়%', 'GPA', 'গ্রেড', 'ফলাফল']
    const rows = sortedStudents.map((s) => {
      const studentMarks = getStudentTermMarks(s, term)
      const total = calculateTotal(s, classConfig, term)
      const avg = calculateAverage(s, classConfig, term)
      const { gpa, grade } = lookupGpaAndGrade(avg, scale)
      const result = calculateResult(s, classConfig, scale, term)

      return [
        s.roll,
        `"${s.name.replace(/"/g, '""')}"`,
        ranks[s.id] ?? '',
        ...activeSubjects.map((sub) => studentMarks[sub.name] ?? ''),
        total,
        avg.toFixed(2),
        gpa.toFixed(2),
        grade,
        RESULT_LABEL[result]
      ].join(',')
    })

    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `marks-spreadsheet-${classConfig.name}-${term}-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
    show('CSV ফাইল ডাউনলোড হয়েছে', 'success')
  }

  const showSavedBadge = Date.now() - savedAt < 2500 && savedAt > 0

  return (
    <div className="space-y-4">
      {/* Control Bar */}
      <div className="glass-card p-4 rounded-2xl border border-gray-200/80 bg-white shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        {/* Left: Term Switcher & Class Info */}
        <div className="flex flex-wrap items-center gap-2.5">
          {onTermChange && (
            <div className="inline-flex rounded-xl bg-gray-100 p-1 border border-gray-200 text-xs font-semibold">
              {[
                { k: 'term1', label: '১ম প্রান্তিক' },
                { k: 'term2', label: '২য় প্রান্তিক' },
                { k: 'term3', label: '৩য় প্রান্তিক' }
              ].map((t) => (
                <button
                  key={t.k}
                  type="button"
                  onClick={() => onTermChange(t.k as TermKey)}
                  className={`px-3 py-1.5 rounded-lg transition-all ${
                    term === t.k
                      ? 'bg-bd-green-800 text-white shadow-sm font-bold'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
            <span>স্প্রেডশিট সেল এন্ট্রি মোড (Excel Grid)</span>
          </div>

          {/* Autosave Status */}
          <div className="text-xs font-medium text-slate-500 flex items-center gap-1">
            {isSaving ? (
              <span className="text-amber-600 animate-pulse">সংরক্ষণ হচ্ছে…</span>
            ) : showSavedBadge ? (
              <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                <CheckIcon size={13} className="text-emerald-600" />
                <span>সংরক্ষিত ✓</span>
              </span>
            ) : (
              <span>স্বয়ংক্রিয় সংরক্ষণ সক্রিয়</span>
            )}
          </div>
        </div>

        {/* Right: Search, Filter, Bulk Tools */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Search box */}
          <div className="relative min-w-[180px]">
            <SearchIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="রোল বা নাম দিয়ে ফিল্টার…"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:border-bd-green-700 outline-none transition-all"
            />
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="text-xs px-2.5 py-1.5 rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:border-bd-green-700 outline-none text-slate-700 font-medium"
          >
            <option value="all">সব শিক্ষার্থী ({toBn(sortedStudents.length)})</option>
            <option value="incomplete">অসম্পূর্ণ ({toBn(stats.incompleteCount)})</option>
            <option value="fail">অনুত্তীর্ণ ({toBn(stats.failedCount)})</option>
            <option value="pass">উত্তীর্ণ ({toBn(stats.passedCount)})</option>
          </select>

          {/* Bulk Action Dropdown */}
          {!readOnly && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setBulkMenuOpen(!bulkMenuOpen)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-gray-100 hover:bg-gray-200 text-slate-800 border border-gray-300 transition-all"
              >
                <SparklesIcon size={13} className="text-bd-green-700" />
                <span>দ্রুত এন্ট্রি টুলস</span>
              </button>

              {bulkMenuOpen && (
                <div
                  className="absolute right-0 top-full mt-1.5 w-64 rounded-2xl bg-white shadow-xl border border-gray-200 py-1.5 z-40 text-xs animate-slide-up"
                  onClick={() => setBulkMenuOpen(false)}
                >
                  <div className="px-3 py-1 font-bold text-gray-400 uppercase tracking-wider text-[10px]">
                    বাল্ক ফিল অপশন
                  </div>
                  <button
                    type="button"
                    onClick={() => handleBulkOperation('zero_blank')}
                    className="w-full text-left px-3 py-2 hover:bg-emerald-50 hover:text-emerald-900 text-slate-700 flex items-center justify-between"
                  >
                    <span>ফাঁকা সব ঘরে ০ দিন</span>
                    <span className="text-[10px] bg-gray-100 px-1.5 py-0.5 rounded text-gray-500">Auto 0</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkOperation('full')}
                    className="w-full text-left px-3 py-2 hover:bg-emerald-50 hover:text-emerald-900 text-slate-700 flex items-center justify-between"
                  >
                    <span>সকলকে পূর্ণমান দিন</span>
                    <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">Full</span>
                  </button>
                  <div className="border-t border-gray-100 my-1" />
                  <div className="px-3 py-1 font-bold text-gray-400 uppercase tracking-wider text-[10px]">
                    বিষয়ভিত্তিক পূর্ণমান
                  </div>
                  {activeSubjects.map((sub) => (
                    <button
                      key={sub.name}
                      type="button"
                      onClick={() => handleBulkOperation('full', sub.name)}
                      className="w-full text-left px-3 py-1.5 hover:bg-gray-50 text-slate-600 flex items-center justify-between"
                    >
                      <span>{sub.name}-এ পূর্ণমান ({sub.fullMarks})</span>
                    </button>
                  ))}
                  <div className="border-t border-gray-100 my-1" />
                  <button
                    type="button"
                    onClick={() => handleBulkOperation('clear_all')}
                    className="w-full text-left px-3 py-2 hover:bg-rose-50 text-rose-700 font-semibold flex items-center gap-1.5"
                  >
                    <TrashIcon size={12} />
                    <span>সকল নম্বর রিসেট করুন</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Export CSV Button */}
          <button
            type="button"
            onClick={handleExportCsv}
            title="CSV এক্সপোর্ট"
            className="p-1.5 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-slate-700 transition-all"
          >
            <DownloadIcon size={15} />
          </button>
        </div>
      </div>

      {/* Helper notice */}
      <div className="px-4 py-2.5 bg-emerald-50/60 border border-emerald-100 rounded-xl text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClipboardIcon size={14} className="text-emerald-700 shrink-0" />
          <span>
            <b>কিবোর্ড শর্টকাট:</b> <kbd className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 font-mono text-[11px]">Enter</kbd> বা <kbd className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 font-mono text-[11px]">↓</kbd> নিচে যান • <kbd className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 font-mono text-[11px]">Tab</kbd> বা <kbd className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 font-mono text-[11px]">→</kbd> ডানে যান • <kbd className="bg-white px-1.5 py-0.5 rounded border border-emerald-200 font-mono text-[11px]">Ctrl+V</kbd> Excel থেকে সরাসরি পেস্ট করুন
          </span>
        </div>
        <div className="font-semibold text-emerald-800">
          মোট শিক্ষার্থী: {toBn(filteredStudents.length)} জন
        </div>
      </div>

      {/* Spreadsheet Matrix Table */}
      <div
        tabIndex={0}
        role="region"
        aria-label="স্প্রেডশিট সেল এন্ট্রি গ্রিড টেবিল"
        className="overflow-x-auto rounded-2xl border border-gray-200 bg-white shadow-sm"
      >
        <table className="w-full border-collapse text-sm text-left">
          <caption className="sr-only">স্প্রেডশিট নম্বর এন্ট্রি গ্রিড টেবিল</caption>
          <thead>
            <tr className="bg-slate-900 text-white text-xs font-semibold select-none">
              <th className="py-3 px-3.5 w-14 text-center sticky left-0 z-20 bg-slate-900 border-r border-slate-700">
                রোল
              </th>
              <th className="py-3 px-4 min-w-[140px] sticky left-14 z-20 bg-slate-900 border-r border-slate-700">
                শিক্ষার্থীর নাম
              </th>
              <th className="py-3 px-3 text-center w-16 border-r border-slate-800">
                মেধা
              </th>
              {activeSubjects.map((sub) => (
                <th
                  key={sub.name}
                  className="py-3 px-3 text-center min-w-[100px] border-r border-slate-800 bg-slate-800/90"
                >
                  <div className="truncate font-heading font-bold">{sub.name}</div>
                  <div className="text-[11px] font-mono text-emerald-400 font-normal">
                    পূর্ণমান: {toBn(sub.fullMarks)}
                  </div>
                </th>
              ))}
              <th className="py-3 px-3 text-center w-16 bg-slate-800/60 border-r border-slate-800">মোট</th>
              <th className="py-3 px-3 text-center w-16 bg-slate-800/60 border-r border-slate-800">গড় %</th>
              <th className="py-3 px-3 text-center w-14 bg-slate-800/60 border-r border-slate-800">GPA</th>
              <th className="py-3 px-3 text-center w-14 bg-slate-800/60 border-r border-slate-800">গ্রেড</th>
              <th className="py-3 px-3.5 text-center w-24 bg-slate-800/60">ফলাফল</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 font-mono text-xs">
            {filteredStudents.map((s, rowIndex) => {
              const studentMarks = getStudentTermMarks(s, term)
              const total = calculateTotal(s, classConfig, term)
              const avg = calculateAverage(s, classConfig, term)
              const { gpa, grade } = lookupGpaAndGrade(avg, scale)
              const result = calculateResult(s, classConfig, scale, term)

              return (
                <tr
                  key={s.id}
                  className={`hover:bg-emerald-50/30 transition-colors ${
                    result === 'Fail' ? 'bg-rose-50/20' : ''
                  }`}
                >
                  {/* Sticky Roll */}
                  <td className="py-2.5 px-3.5 text-center font-bold text-gray-900 sticky left-0 z-10 bg-white border-r border-gray-200">
                    {toBn(s.roll)}
                  </td>

                  {/* Sticky Name */}
                  <td className="py-2.5 px-4 font-body font-medium text-gray-900 sticky left-14 z-10 bg-white border-r border-gray-200 truncate max-w-[160px]">
                    <span title={s.name}>{s.name}</span>
                  </td>

                  {/* Merit Rank */}
                  <td className="py-2.5 px-3 text-center font-bold text-slate-700 border-r border-gray-100">
                    {ranks[s.id] ? toBn(ranks[s.id]) : '—'}
                  </td>

                  {/* Editable Subject Cells */}
                  {activeSubjects.map((sub, colIndex) => {
                    const rawMark = studentMarks[sub.name]
                    const cellKey = `${s.id}_${sub.name}`
                    const hasError = !!cellErrors[cellKey]
                    const isLow =
                      rawMark != null && (rawMark / sub.fullMarks) * 100 < threshold
                    const isCellActive =
                      activeCell?.studentId === s.id && activeCell?.subjectName === sub.name

                    return (
                      <td
                        key={sub.name}
                        className={`p-1 text-center border-r border-gray-100 relative ${
                          isLow ? 'bg-rose-50/50' : ''
                        }`}
                      >
                        <input
                          ref={(el) => {
                            inputRefs.current[cellKey] = el
                          }}
                          type="text"
                          inputMode="numeric"
                          readOnly={readOnly}
                          value={rawMark == null ? '' : String(rawMark)}
                          placeholder="—"
                          onFocus={() => setActiveCell({ studentId: s.id, subjectName: sub.name })}
                          onBlur={() => {
                            if (isCellActive) setActiveCell(null)
                          }}
                          onChange={(e) =>
                            handleCellChange(s.id, sub.name, e.target.value, sub.fullMarks)
                          }
                          onKeyDown={(e) =>
                            handleKeyDown(e, rowIndex, colIndex)
                          }
                          onPaste={(e) => handlePaste(e, rowIndex, colIndex)}
                          aria-label={`রোল ${s.roll} ${s.name} এর ${sub.name} বিষয়ের নম্বর`}
                          className={`w-full h-8 text-center rounded-lg font-mono font-bold text-sm outline-none transition-all ${
                            hasError
                              ? 'border-2 border-rose-500 bg-rose-50 text-rose-800'
                              : isCellActive
                              ? 'ring-2 ring-bd-green-700 bg-emerald-50 text-bd-green-950 font-extrabold shadow-sm'
                              : isLow
                              ? 'text-rose-700 bg-rose-50/40 hover:bg-rose-50 border border-rose-200'
                              : rawMark == null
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

                  {/* Calculated Columns */}
                  <td className="py-2.5 px-3 text-center font-bold text-gray-900 bg-slate-50/60 border-r border-gray-100">
                    {toBn(total)}
                  </td>
                  <td className="py-2.5 px-3 text-center text-slate-800 bg-slate-50/60 border-r border-gray-100">
                    {toBn(avg.toFixed(1))}%
                  </td>
                  <td className="py-2.5 px-3 text-center font-bold text-slate-800 bg-slate-50/60 border-r border-gray-100">
                    {toBn(gpa.toFixed(2))}
                  </td>
                  <td className="py-2.5 px-3 text-center font-bold text-gray-900 bg-slate-50/60 border-r border-gray-100">
                    {grade}
                  </td>
                  <td className="py-2.5 px-3.5 text-center bg-slate-50/60">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] border font-body ${RESULT_STYLE[result]}`}
                    >
                      {RESULT_LABEL[result]}
                    </span>
                  </td>
                </tr>
              )
            })}
            {filteredStudents.length === 0 && (
              <tr>
                <td
                  colSpan={5 + activeSubjects.length}
                  className="py-12 text-center text-slate-500 font-body text-sm"
                >
                  কোনো শিক্ষার্থী পাওয়া যায়নি
                </td>
              </tr>
            )}
          </tbody>

          {/* Table Footer: Class Stats */}
          {sortedStudents.length > 0 && (
            <tfoot className="bg-slate-100 text-slate-800 font-mono text-xs border-t-2 border-slate-300 select-none">
              <tr className="font-semibold">
                <td colSpan={2} className="py-3 px-4 font-body font-bold sticky left-0 bg-slate-100 border-r border-slate-300">
                  শ্রেণি সারসংক্ষেপ ও গড়
                </td>
                <td className="py-3 px-3 text-center text-slate-500 border-r border-slate-200">
                  —
                </td>
                {stats.subjectStats.map((st) => (
                  <td key={st.name} className="py-2 px-2 text-center border-r border-slate-200">
                    <div className="font-bold text-slate-900">{toBn(st.avg.toFixed(1))}</div>
                    <div className="text-[10px] text-slate-600 font-normal">
                      সর্বোচ্চ {toBn(st.highest)} • সর্ব {toBn(st.lowest)}
                    </div>
                  </td>
                ))}
                <td className="py-3 px-3 text-center font-bold text-slate-900 border-r border-slate-200">
                  {toBn(stats.highestTotal)}
                </td>
                <td className="py-3 px-3 text-center font-bold text-slate-900 border-r border-slate-200">
                  {toBn(stats.classAvgPct.toFixed(1))}%
                </td>
                <td colSpan={3} className="py-3 px-3 text-center font-body text-xs font-semibold text-emerald-800">
                  পাসের হার: {toBn(stats.passRatePct.toFixed(1))}% ({toBn(stats.passedCount)}/{toBn(stats.completedCount)})
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  )
}

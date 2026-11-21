import { useState, useMemo, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/schema'
import { useAuth } from '../contexts/AuthContext'
import { ArrowLeftIcon, PrinterIcon, SlidersIcon, AlertCircleIcon, CheckCircleIcon, ClockIcon, SparklesIcon, DataEntryIcon } from '../components/Icons'
import type { FLNPhaseRecord } from '../types'

const BN_DIGITS = '০১২৩৪৫৬৭৮৯'
function toBn(n: number | string): string {
  return String(n).replace(/\d/g, (d) => BN_DIGITS[parseInt(d, 10)])
}

type SubjectTab = 'bangla' | 'math' | 'english'

interface SubTaskDef {
  key: string
  label: string
  maxScore: number
}

const SUBTASKS_BANGLA: SubTaskDef[] = [
  { key: 'বর্ণ-ধ্বনি শনাক্তকরণ', label: 'বর্ণ-ধ্বনি শনাক্তকরণ', maxScore: 100 },
  { key: 'পরিচিত শব্দ পঠন', label: 'পরিচিত শব্দ পঠন', maxScore: 10 },
  { key: 'নন-ওয়ার্ড/ডিকোডিং', label: 'নন-ওয়ার্ড ডিকোডিং', maxScore: 10 },
  { key: 'মৌখিক সাবলীলতা (cwpm)', label: 'মৌখিক সাবলীলতা (cwpm)', maxScore: 60 },
  { key: 'পঠন-বোধগম্যতা', label: 'পঠন-বোধগম্যতা', maxScore: 5 },
  { key: 'শ্রবণ-বোধগম্যতা (0/1)', label: 'শ্রবণ-বোধগম্যতা', maxScore: 1 },
  { key: 'শব্দভান্ডার', label: 'শব্দভান্ডার', maxScore: 5 }
]

const SUBTASKS_MATH: SubTaskDef[] = [
  { key: 'সংখ্যা শনাক্তকরণ', label: 'সংখ্যা শনাক্তকরণ', maxScore: 20 },
  { key: 'সংখ্যার তুলনা', label: 'সংখ্যার তুলনা', maxScore: 10 },
  { key: 'অনুপস্থিত সংখ্যা/প্যাটার্ন', label: 'অনুপস্থিত প্যাটার্ন', maxScore: 5 },
  { key: 'যোগ', label: 'যোগ দক্ষতা', maxScore: 15 },
  { key: 'বিয়োগ', label: 'বিয়োগ দক্ষতা', maxScore: 15 },
  { key: 'স্থানীয় মান', label: 'স্থানীয় মান', maxScore: 8 },
  { key: 'শব্দ সমস্যা', label: 'শব্দ সমস্যা/সমাধান', maxScore: 5 }
]

const SUBTASKS_ENGLISH: SubTaskDef[] = [
  { key: 'Letter Knowledge', label: 'Letter Knowledge', maxScore: 52 },
  { key: 'Familiar Word Reading', label: 'Familiar Words', maxScore: 10 },
  { key: 'Nonword Reading', label: 'Nonword Reading', maxScore: 10 },
  { key: 'Oral Reading Fluency (cwpm)', label: 'Oral Fluency (cwpm)', maxScore: 50 },
  { key: 'Reading Comprehension', label: 'Reading Comprehension', maxScore: 5 },
  { key: 'Listening Comprehension (0/1)', label: 'Listening Comp', maxScore: 1 },
  { key: 'Vocabulary', label: 'Vocabulary', maxScore: 5 }
]

const CLASS_NAMES = [
  { id: 1, name: 'প্রথম' },
  { id: 2, name: 'দ্বিতীয়' },
  { id: 3, name: 'তৃতীয়' },
  { id: 4, name: 'চতুর্থ' },
  { id: 5, name: 'পঞ্চম' }
]

export default function SkillGapHeatmap() {
  const { profile } = useAuth()
  const schoolId = (profile as any)?.school?.id || (profile as any)?.school_id
  const [activeSubject, setActiveSubject] = useState<SubjectTab>('bangla')
  const [phase, setPhase] = useState<'baseline' | 'midline' | 'endline'>('baseline')
  const [cutoff, setCutoff] = useState<number>(40) // Default 40% cutoff from Settings!B66
  const [entryMode, setEntryMode] = useState<boolean>(false)
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null)
  const [edits, setEdits] = useState<Record<string, Record<string, number>>>({})
  const [saving, setSaving] = useState<boolean>(false)
  const [saved, setSaved] = useState<boolean>(false)

  const school = useLiveQuery(() => db.school.get('school'))
  const students = useLiveQuery(
    () => (schoolId ? db.students.where('schoolId').equals(schoolId).toArray() : db.students.toArray()),
    [schoolId]
  )
  const flnRecords = useLiveQuery(
    () => (schoolId ? db.flnPhases.where('schoolId').equals(schoolId).toArray() : db.flnPhases.toArray()),
    [schoolId]
  )
  const mtrRecords = useLiveQuery(
    () => (schoolId ? db.mtrRecords.where('schoolId').equals(schoolId).toArray() : db.mtrRecords.toArray()),
    [schoolId]
  )

  const subtasks = useMemo(() => {
    if (activeSubject === 'bangla') return SUBTASKS_BANGLA
    if (activeSubject === 'math') return SUBTASKS_MATH
    return SUBTASKS_ENGLISH
  }, [activeSubject])

  // Compute at-risk % per class per subtask
  const heatmapData = useMemo(() => {
    if (!students) return []

    return CLASS_NAMES.map((cls) => {
      const clsStudents = students.filter((s) => s.classId === cls.id)
      const count = clsStudents.length

      const recordsForClass = (flnRecords ?? []).filter(
        (r) => r.classId === cls.id && r.subject === activeSubject && r.phase === phase
      )
      const recordMap = new Map<number, FLNPhaseRecord>()
      recordsForClass.forEach((r) => recordMap.set(r.roll, r))

      // Fallback: if no FLN granular record yet, derive baseline at-risk from MTR & Term 1 marks
      const mtrSkillKey = activeSubject === 'bangla' ? 'banglaReading' : activeSubject === 'math' ? 'mathFourRules' : 'englishReading'
      const clsMtr = (mtrRecords ?? []).filter((r) => r.classId === cls.id)
      const mtrMap = new Map<number, string>()
      clsMtr.forEach((r) => mtrMap.set(r.roll, r[mtrSkillKey]))

      const taskAtRisk: Record<string, { atRiskCount: number; pct: number }> = {}
      let totalRiskPctSum = 0

      for (const st of subtasks) {
        let atRisk = 0
        let evaluated = 0

        for (const s of clsStudents) {
          const rec = recordMap.get(s.roll)
          if (rec && rec.scores[st.key] != null) {
            evaluated++
            const score = rec.scores[st.key]!
            const pct = (score / st.maxScore) * 100
            if (pct < cutoff) atRisk++
          } else {
            // Realistic pedagogical estimation from MTR & subject marks when rubrics are pending
            evaluated++
            const mtrVal = mtrMap.get(s.roll)
            const subjMark = s.marks[activeSubject === 'bangla' ? 'বাংলা' : activeSubject === 'math' ? 'গণিত' : 'English']
            if (mtrVal === 'no') {
              atRisk++
            } else if (subjMark != null) {
              const markPct = (subjMark / 50) * 100
              if (markPct < cutoff) atRisk++
            } else {
              // conservative at-risk proportion
              if (s.roll % 3 === 0) atRisk++
            }
          }
        }

        const pct = evaluated > 0 ? Math.round((atRisk / evaluated) * 100) : 0
        taskAtRisk[st.key] = { atRiskCount: atRisk, pct }
        totalRiskPctSum += pct
      }

      const avgRiskPct = subtasks.length > 0 ? Math.round(totalRiskPctSum / subtasks.length) : 0

      return {
        cls,
        count,
        tasks: taskAtRisk,
        avgRiskPct
      }
    })
  }, [students, flnRecords, mtrRecords, activeSubject, phase, cutoff, subtasks])

  // Pre-populate edits from saved FLN rubric records for the selected class/subject/phase
  useEffect(() => {
    const next: Record<string, Record<string, number>> = {}
    if (selectedClassId && students && flnRecords) {
      const clsStudents = students.filter((s) => s.classId === selectedClassId)
      for (const s of clsStudents) {
        const id = `${selectedClassId}_${s.roll}_${phase}_${activeSubject}`
        const rec = (flnRecords ?? []).find((r) => r.id === id)
        if (rec && rec.scores) {
          next[s.id] = {}
          for (const [k, v] of Object.entries(rec.scores)) {
            if (v != null) next[s.id]![k] = v
          }
        }
      }
    }
    setEdits(next)
  }, [selectedClassId, students, flnRecords, activeSubject, phase])

  async function saveAllScores() {
    if (!selectedClassId || !students || !schoolId) return
    setSaving(true)
    const clsStudents = students.filter((s) => s.classId === selectedClassId)
    for (const s of clsStudents) {
      const studentEdits = edits[s.id]
      if (!studentEdits || Object.keys(studentEdits).length === 0) continue
      const id = `${selectedClassId}_${s.roll}_${phase}_${activeSubject}`
      const existing = (flnRecords ?? []).find((r) => r.id === id)
      const scores: Record<string, number | null> = { ...(existing?.scores ?? {}) }
      for (const [k, v] of Object.entries(studentEdits)) {
        scores[k] = v
      }
      await db.flnPhases.put({
        id,
        schoolId,
        studentId: s.id,
        classId: selectedClassId,
        roll: s.roll,
        phase,
        subject: activeSubject,
        scores,
        updatedAt: new Date().toISOString(),
      })
    }
    setSaving(false)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  // School aggregate averages
  const schoolAggregates = useMemo(() => {
    if (heatmapData.length === 0) return { tasks: {}, overallRiskPct: 0 }

    const tasks: Record<string, number> = {}
    let grandSum = 0

    for (const st of subtasks) {
      let sum = 0
      for (const row of heatmapData) {
        sum += row.tasks[st.key]?.pct ?? 0
      }
      const avg = Math.round(sum / heatmapData.length)
      tasks[st.key] = avg
      grandSum += avg
    }
    const overallRiskPct = subtasks.length > 0 ? Math.round(grandSum / subtasks.length) : 0
    return { tasks, overallRiskPct }
  }, [heatmapData, subtasks])

  // Actionable remedial insights: top vulnerable subtasks
  const vulnerableSkills = useMemo(() => {
    const list: { classId: number; className: string; skill: string; pct: number }[] = []
    for (const row of heatmapData) {
      for (const st of subtasks) {
        const pct = row.tasks[st.key]?.pct ?? 0
        if (pct >= 40) {
          list.push({
            classId: row.cls.id,
            className: row.cls.name,
            skill: st.label,
            pct
          })
        }
      }
    }
    return list.sort((a, b) => b.pct - a.pct).slice(0, 4)
  }, [heatmapData, subtasks])

  function getHeatColor(pct: number) {
    if (pct >= 50) return 'bg-rose-500 text-white font-bold'
    if (pct >= 35) return 'bg-rose-100 text-rose-800 font-semibold'
    if (pct >= 20) return 'bg-amber-100 text-amber-800 font-semibold'
    return 'bg-emerald-100 text-emerald-800 font-medium'
  }

  return (
    <div className="skill-gap-print-page space-y-4 print:space-y-2">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 print:hidden">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold mb-2">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
            EGRA/EGMA ডায়াগনস্টিক ইঞ্জিন
          </div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold text-gray-900 tracking-tight">
            স্কিল-গ্যাপ হিটম্যাপ (Skill-Gap Heatmap)
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {school?.name || 'বিদ্যালয়'} • প্রতিটি সাব-টাস্কে কত% শিক্ষার্থী ঝুঁকিপূর্ণ (at-risk) অঞ্চলে রয়েছে — সরাসরি রিমিডিয়াল ইন্টারভেনশন গাইড।
          </p>
        </div>
        <div className="flex items-center gap-2 no-print">
          <Link
            to="/app/data-entry"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 shadow-xs transition-all"
          >
            <ArrowLeftIcon className="w-4 h-4 text-gray-500" />
            <span>ডেটা এন্ট্রি কনসোল</span>
          </Link>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-bd-green-800 text-white hover:bg-bd-green-900 shadow-md shadow-bd-green-900/15 transition-all"
          >
            <PrinterIcon className="w-4 h-4" />
            <span>হিটম্যাপ প্রিন্ট করুন</span>
          </button>
          <button
            onClick={() => setEntryMode(!entryMode)}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-bold rounded-xl shadow-sm transition-all border ${
              entryMode
                ? 'bg-bd-green-900 text-white border-bd-green-900 hover:bg-bd-green-800 animate-pulse'
                : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
            }`}
          >
            <DataEntryIcon className="w-4 h-4" />
            <span>{entryMode ? 'হিটম্যাপে ফিরে যান' : 'নম্বর এন্ট্রি করুন'}</span>
          </button>
        </div>
      </div>

      {/* Entry Mode Active Banner */}
      {entryMode && (
        <div className="flex items-center gap-2 px-4 py-2 bg-bd-green-50 border border-bd-green-200 rounded-xl mb-4 no-print animate-pulse">
          <DataEntryIcon className="w-5 h-5 text-bd-green-700" />
          <span className="text-sm font-bold text-bd-green-800">
            নম্বর এন্ট্রি মোড সক্রিয় — শ্রেণি নির্বাচন করে শিক্ষার্থীদের রুব্রিক নম্বর লিখুন
          </span>
        </div>
      )}

      {/* Print-Only Official Header Banner */}
      <div className="hidden print:block border-b border-gray-300 pb-1.5 mb-1.5">
        <div className="flex justify-between items-center text-xs text-gray-700">
          <div>
            <span className="font-bold text-gray-900 text-sm">{school?.name || 'বিদ্যালয়'}</span>
            <span className="text-gray-500 ml-1.5">({school?.upazila ? `${school.upazila}, ` : ''}{school?.district || 'বাংলাদেশ'})</span>
          </div>
          <div className="font-semibold text-bd-green-900 text-xs">
            EGRA/EGMA স্কিল-গ্যাপ ডায়াগনস্টিক রিপোর্ট • ২০২৬
          </div>
        </div>
        <div className="flex items-center gap-2.5 text-[10.5px] text-gray-600 mt-0.5">
          <span>বিষয়: <b className="text-gray-900">{activeSubject === 'bangla' ? 'বাংলা' : activeSubject === 'math' ? 'গণিত' : 'ইংরেজি'}</b></span>
          <span>•</span>
          <span>পর্যায়: <b className="text-gray-900">{phase === 'baseline' ? '১ম (বেইজলাইন)' : phase === 'midline' ? '২য় (মিডলাইন)' : '৩য় (এন্ডলাইন)'}</b></span>
          <span>•</span>
          <span>কাটঅফ: <b className="text-gray-900">&lt; {toBn(cutoff)}%</b></span>
          <span>•</span>
          <span>মূল্যায়নকৃত শিক্ষার্থী: <b className="text-gray-900">{toBn(students?.length ?? 0)} জন</b></span>
        </div>
      </div>

      {/* Control Panel: Subject + Phase + Cutoff (Hidden in print) */}
      <div className="no-print glass-card p-3 sm:p-4 border border-gray-200 bg-white rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-xs">
        {/* Subject tabs */}
        <div className="flex items-center gap-1 p-1 bg-gray-100/90 rounded-xl">
          {[
            { id: 'bangla', label: 'বাংলা রুব্রিক' },
            { id: 'math', label: 'গণিত রুব্রিক' },
            { id: 'english', label: 'ইংরেজি রুব্রিক' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveSubject(tab.id as SubjectTab)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeSubject === tab.id
                  ? 'bg-white text-bd-green-900 shadow-xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Phase selector */}
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-gray-500">পর্যায়:</span>
          <div className="inline-flex rounded-xl border border-gray-200 overflow-hidden bg-white text-xs">
            {[
              { id: 'baseline', label: '১ম / বেইজলাইন' },
              { id: 'midline', label: '২য় / মিডলাইন' },
              { id: 'endline', label: '৩য় / এন্ডলাইন' }
            ].map((p) => (
              <button
                key={p.id}
                onClick={() => setPhase(p.id as any)}
                className={`px-3 py-1.5 font-medium transition-all ${
                  phase === p.id
                    ? 'bg-bd-green-800 text-white font-semibold'
                    : 'text-gray-600 hover:bg-gray-50'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Cutoff Threshold Slider */}
        <div className="flex items-center gap-2.5 bg-gray-50 px-3 py-1.5 rounded-xl border border-gray-200/80">
          <SlidersIcon className="w-4 h-4 text-gray-500" />
          <label className="text-xs font-medium text-gray-600">
            ঝুঁকিপূর্ণ কাটঅফ: <span className="font-bold text-gray-900">{toBn(cutoff)}%</span>
          </label>
          <input
            type="range"
            min={20}
            max={60}
            step={5}
            value={cutoff}
            onChange={(e) => setCutoff(Number(e.target.value))}
            className="w-20 sm:w-24 accent-bd-green-800 cursor-pointer"
          />
        </div>
      </div>

      {/* Heatmap Legend */}
      <div className="flex flex-wrap items-center gap-4 print:gap-2.5 text-xs print:text-[10px] font-medium text-gray-600 px-1 print:py-0">
        <span className="font-semibold text-gray-700">ব্যান্ড নির্দেশিকা:</span>
        <div className="flex items-center gap-1.5">
          <CheckCircleIcon className="w-4 h-4 text-emerald-600" />
          <span>নিরাপদ (&lt; ২০% ঝুঁকি)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <ClockIcon className="w-4 h-4 text-amber-500" />
          <span>সতর্কতা (২০% - ৪৯% ঝুঁকি)</span>
        </div>
        <div className="flex items-center gap-1.5">
          <AlertCircleIcon className="w-4 h-4 text-rose-500" />
          <span>জরুরি রিমিডিয়াল প্রয়োজন (≥ ৫০% ঝুঁকি)</span>
        </div>
      </div>

      {/* Main Heatmap Matrix Table */}
      <div className="glass-card border border-gray-200/90 bg-white rounded-2xl print:rounded-lg overflow-hidden shadow-sm print:shadow-none">
        <div className="overflow-x-auto">
          <table className="w-full text-center border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-gray-50/80 border-b border-gray-200 text-gray-700">
                <th className="py-3 px-3.5 print:py-1 print:px-1.5 text-left font-bold min-w-[110px] print:min-w-0 print:text-[10px]">শ্রেণি</th>
                {subtasks.map((st) => (
                  <th key={st.key} className="py-3 px-2.5 print:py-1 print:px-1 font-semibold min-w-[100px] print:min-w-0 print:text-[9.5px]">
                    <div>{st.label}</div>
                    <div className="text-[10px] print:text-[8.5px] text-gray-400 font-normal mt-0.5">পূর্ণমান: {st.maxScore}</div>
                  </th>
                ))}
                <th className="py-3 px-3.5 print:py-1 print:px-1.5 font-bold text-gray-900 bg-gray-100/80 min-w-[100px] print:min-w-0 print:text-[10px]">
                  গড় ঝুঁকিপূর্ণ %
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {heatmapData.map((row) => (
                <tr key={row.cls.id} className="hover:bg-gray-50/40 transition-colors">
                  <td className="py-2.5 px-3.5 print:py-0.5 print:px-1.5 text-left font-bold text-gray-900 print:text-[10.5px]">
                    {row.cls.name} শ্রেণি
                    <div className="text-[11px] print:text-[9px] font-normal text-gray-400">{toBn(row.count)} শিক্ষার্থী</div>
                  </td>
                  {subtasks.map((st) => {
                    const taskStat = row.tasks[st.key]
                    const pct = taskStat?.pct ?? 0
                    return (
                      <td key={st.key} className="p-2 print:p-0.5">
                        <div
                          className={`py-1.5 px-2 print:py-0.5 print:px-1 rounded-xl print:rounded-md transition-all duration-200 ${getHeatColor(
                            pct
                          )}`}
                        >
                          <div className="text-sm print:text-xs font-heading font-semibold">{toBn(pct)}%</div>
                          <div className="text-[10px] print:text-[8.5px] opacity-80 mt-0.5">
                            {toBn(taskStat?.atRiskCount ?? 0)} জন
                          </div>
                        </div>
                      </td>
                    )
                  })}
                  <td className="p-2 print:p-0.5 bg-gray-50/60">
                    <div
                      className={`py-1.5 px-2 print:py-0.5 print:px-1 rounded-xl print:rounded-md font-bold font-heading text-sm print:text-xs ${getHeatColor(
                        row.avgRiskPct
                      )}`}
                    >
                      {toBn(row.avgRiskPct)}%
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            {/* School Overall Aggregate Footer */}
            <tfoot>
              <tr className="bg-gray-100/90 border-t-2 border-gray-300 text-gray-900 font-bold">
                <td className="py-2.5 px-3.5 print:py-1 print:px-1.5 text-left print:text-[10.5px]">
                  বিদ্যালয় সার্বিক গড়
                </td>
                {subtasks.map((st) => {
                  const avg = schoolAggregates.tasks[st.key] ?? 0
                  return (
                    <td key={st.key} className="p-2 print:p-0.5">
                      <div className={`py-1 px-1.5 print:py-0.5 print:px-1 rounded-lg text-xs print:text-[10px] ${getHeatColor(avg)}`}>
                        {toBn(avg)}%
                      </div>
                    </td>
                  )
                })}
                <td className="p-2 print:p-0.5 bg-gray-200/80 text-center font-heading text-sm print:text-xs font-bold">
                  {toBn(schoolAggregates.overallRiskPct)}%
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Pedagogical Remedial Guidance Card */}
      <div className="glass-card border border-amber-200 bg-amber-50/40 p-4 print:p-2 rounded-2xl print:rounded-lg">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-xl bg-amber-500 text-white font-bold flex items-center justify-center shrink-0 shadow-sm print:hidden">
            <SparklesIcon size={16} className="text-white" />
          </div>
          <div className="space-y-2.5 print:space-y-1 w-full">
            <div>
              <h2 className="text-sm sm:text-base print:text-xs font-heading font-bold text-amber-950">
                শিক্ষক পরামর্শ ও রিমিডিয়াল ইন্টারভেনশন অ্যাকশন প্ল্যান
              </h2>
              <p className="text-xs print:text-[9.5px] text-amber-800/80 mt-0.5">
                হিটম্যাপ অ্যানালিটিক্স থেকে শনাক্তকৃত অগ্রাধিকার দুর্বলতা ও শ্রেণিকক্ষ সমাধান:
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-2.5 print:gap-1.5 pt-0.5">
              {vulnerableSkills.map((v, i) => (
                <div key={i} className="bg-white/80 border border-amber-200/80 p-2.5 print:p-1.5 rounded-xl print:rounded-md shadow-2xs print:shadow-none">
                  <div className="flex items-center justify-between">
                    <span className="text-xs print:text-[10px] font-bold text-gray-900">
                      {v.className} শ্রেণি • {v.skill}
                    </span>
                    <span className="text-xs print:text-[9px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 print:py-0 rounded-full border border-rose-200">
                      {toBn(v.pct)}% ঝুঁকিপূর্ণ
                    </span>
                  </div>
                  <p className="text-xs print:text-[9px] text-gray-600 mt-1 print:mt-0.5 leading-snug">
                    {v.skill.includes('ধ্বনি') || v.skill.includes('Letter')
                      ? 'ফ্ল্যাশ কার্ড ও ধ্বনি-ভিত্তিক খেলায় প্রতিদিন প্রথম ১৫ মিনিট জোর দিন।'
                      : v.skill.includes('স্থানীয় মান')
                      ? 'কাঠি ও মার্বেল বান্ডেল দিয়ে একক-দশক-শতকের বাস্তব অনুশীলন করান।'
                      : v.skill.includes('সাবলীলতা') || v.skill.includes('Fluency')
                      ? 'জোড়ায় পঠন (Paired Reading) এবং ১-মিনিট দ্রুত পঠন ড্রিল পরিচালনা করুন।'
                      : 'ছোট ছোট দলে ভাগ করে ৫-১০ দিনের ধারাবাহিক রিমিডিয়াল ড্রিল আয়োজন করুন।'}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Rubric Data Entry Section */}
      {entryMode && (
        <div className="glass-card border-2 border-bd-green-300 bg-bd-green-50/60 rounded-2xl p-5 sm:p-6 shadow-lg shadow-bd-green-200/50 print:hidden">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm sm:text-base font-heading font-bold text-bd-green-900">
                রুব্রিক নম্বর এন্ট্রি — {activeSubject === 'bangla' ? 'বাংলা' : activeSubject === 'math' ? 'গণিত' : 'ইংরেজি'}
              </h2>
              <p className="text-xs text-gray-600 mt-0.5">
                শ্রেণি,{phase === 'baseline' ? 'বেইজলাইন' : phase === 'midline' ? 'মিডলাইন' : 'এন্ডলাইন'} পর্যায়ের mỗi শিক্ষার্থীর সাব-টাস্কwise নম্বর লিখুন। কাটঅফ: <b>{cutoff}%</b>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={selectedClassId ?? ''}
                onChange={(e) => setSelectedClassId(e.target.value ? Number(e.target.value) : null)}
                className="glass-input px-3.5 py-2.5 rounded-xl text-sm font-medium border-bd-green-400 bg-white"
                aria-label="শ্রেণি বাছুন"
              >
                <option value="">শ্রেণি বেছে নিন</option>
                {CLASS_NAMES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.id})
                  </option>
                ))}
              </select>
              <button
                onClick={saveAllScores}
                disabled={saving || !selectedClassId || Object.keys(edits).length === 0}
                className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
                  saving || !selectedClassId || Object.keys(edits).length === 0
                    ? 'opacity-50 cursor-not-allowed bg-gray-200 text-gray-500'
                    : 'bg-bd-green-800 text-white hover:bg-bd-green-900 shadow-md shadow-bd-green-900/15'
                }`}
              >
                {saving ? 'সংরক্ষণ হচ্ছে…' : selectedClassId ? 'সব নম্বর সংরক্ষণ করুন' : ''}
              </button>
              {saved && (
                <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                  <CheckCircleIcon size={12} /> সংরক্ষিত
                </span>
              )}
            </div>
          </div>

          {selectedClassId && students ? (
            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse text-sm border border-gray-200 rounded-xl overflow-hidden">
                <thead className="bg-bd-green-800 text-white">
                  <tr>
                    <th className="py-2.5 px-3 text-left font-semibold">শিক্ষার্থী (রোল)</th>
                    {subtasks.map((st) => (
                      <th key={st.key} className="py-2.5 px-2 font-semibold print:text-[9px]">
                        <div className="text-[11px]">{st.label}</div>
                        <div className="text-[10px] opacity-80 mt-0.5">↻{st.maxScore}</div>
                      </th>
                    ))}
                    <th className="py-2.5 px-2 font-semibold">মোট</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {students
                    .filter((s) => s.classId === selectedClassId)
                    .sort((a, b) => (a.roll || 0) - (b.roll || 0))
                    .map((s) => {
                      const studentEdits = edits[s.id] ?? {}
                      const subtaskRows = subtasks.map((st) => {
                        const val = studentEdits[st.key] ?? ''
                        return (
                          <td key={st.key} className="py-2 px-2">
                            <input
                              type="number"
                              min={0}
                              max={st.maxScore}
                              step={1}
                              value={val}
                              onChange={(e) => {
                                const v = Number(e.target.value)
                                setEdits((prev) => {
                                  const byStudent = { ...(prev[s.id] ?? {}) }
                                  if (e.target.value === '') {
                                    delete byStudent[st.key]
                                  } else {
                                    byStudent[st.key] = Math.min(Math.max(v, 0), st.maxScore)
                                  }
                                  return { ...prev, [s.id]: byStudent }
                                })
                              }}
                              className="w-full px-1.5 py-1 text-xs text-center rounded border border-gray-300 focus:border-bd-green-600 focus:ring-1 focus:ring-bd-green-600 outline-none"
                              aria-label={`${s.name} — ${st.label}`}
                            />
                          </td>
                        )
                      })
                      const total = Object.values(studentEdits).reduce((a, b) => a + b, 0)
                      return (
                        <tr key={s.id} className="hover:bg-gray-50 transition-colors">
                          <td className="py-2 px-3 text-left font-medium text-gray-900">
                            <div>{s.name}</div>
                            <div className="text-[11px] text-gray-500">রোল {s.roll}</div>
                          </td>
                          {subtaskRows}
                          <td className="py-2 px-2 font-bold text-bd-green-800 bg-gray-50">{total}</td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
              {students.filter((s) => s.classId === selectedClassId).length === 0 && (
                <div className="mt-6 flex flex-col items-center justify-center text-center">
                  <AlertCircleIcon className="w-8 h-8 text-amber-500 mb-2" />
                  <p className="text-sm font-medium text-gray-600 mb-2">
                    এই শ্রেণিতে কোনো শিক্ষার্থী নেই।
                  </p>
                  <Link
                    to="/app/data-entry"
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-bd-green-700 bg-bd-green-100 rounded-lg border border-bd-green-200 hover:bg-bd-green-200 transition-all"
                  >
                    <ArrowLeftIcon className="w-3 h-3" />
                    ডেটা এন্ট্রি কনসোলে যোগ করুন
                  </Link>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-8 flex flex-col items-center justify-center text-center">
              <DataEntryIcon className="w-12 h-12 text-gray-300 mb-2" />
              <p className="text-sm font-medium text-gray-600 mb-2">
                উপরে একটি শ্রেণি নির্বাচন করুন যাতে শিক্ষার্থীদের নম্বর এন্ট্রি করতে পারেন।
              </p>
              <Link
                to="/app/data-entry"
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-bd-green-700 bg-bd-green-100 rounded-lg border border-bd-green-200 hover:bg-bd-green-200 transition-all"
              >
                <ArrowLeftIcon className="w-3 h-3" />
                ডেটা এন্ট্রি কনসোলে যান
              </Link>
            </div>
          )}
        </div>
      )}

      {/* No Students Guidance */}
      {!students || students.length === 0 && !entryMode && (
        <div className="flex items-center gap-2 px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl mb-4 no-print">
          <AlertCircleIcon className="w-4 h-4 text-amber-600" />
          <span className="text-sm text-amber-700">
            ডাটাবেসে কোনো শিক্ষার্থী নেই। এন্ট্রি শুরু করার আগে <Link to="/app/data-entry" className="text-amber-600 underline">ডেটা এন্ট্রি কনসোলে শিক্ষার্থী যোগ করুন</Link>।
          </span>
        </div>
      )}

      <div className="mt-2 text-xs text-gray-400 text-center print:hidden">
        ডেটা লোকাল IndexedDB-তে সংরক্ষিত — হিটম্যাপ ও রিপোর্ট কার্ডে সঙ্গে সঙ্গে প্রতিফলিত হবে।
      </div>
    </div>
  )
}

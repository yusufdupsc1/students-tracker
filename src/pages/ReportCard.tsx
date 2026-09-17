import { useState, useEffect, useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useSearchParams } from 'react-router-dom'
import { db } from '../db/schema'
import {
  calculateTotal,
  calculateAverage,
  lookupGpaAndGrade,
  calculateResult,
  calculateMeritRank,
  passThreshold,
  getActiveSubjects
} from '../lib/calculations'
import { useAuth } from '../contexts/AuthContext'
import type { Student, ClassConfig, GradingScaleRow, School } from '../types'

function subjectRow(
  name: string,
  full: number,
  obtained: number | null,
  scale: GradingScaleRow[]
) {
  if (obtained == null) {
    return { name, full, obtained: '—', pct: '—', gpa: '—', grade: '—', status: '—', remark: '—' }
  }
  const pct = (obtained / full) * 100
  const { gpa, grade, remark } = lookupGpaAndGrade(pct, scale)
  const status = pct < passThreshold(scale) ? 'Fail' : 'Pass'
  return {
    name,
    full,
    obtained: String(obtained),
    pct: pct.toFixed(2),
    gpa: gpa.toFixed(2),
    grade,
    status,
    remark
  }
}

function promotionLabel(result: string) {
  if (result === 'Pass') return 'উত্তীর্ণ (Promoted)'
  if (result === 'Fail') return 'অনুত্তীর্ণ (Not Promoted)'
  return 'মুলতুবি (Pending)'
}

function ReportCardView({
  student,
  classConfig,
  scale,
  school,
  rank,
  term = 'term1'
}: {
  student: Student
  classConfig: ClassConfig
  scale: GradingScaleRow[]
  school: School
  rank?: number
  term?: 'term1' | 'term2' | 'term3' | 'annual'
}) {
  const active = getActiveSubjects(classConfig)
  const total = calculateTotal(student, classConfig)
  const totalFull = active.reduce((sum, s) => sum + s.fullMarks, 0)
  const avg = calculateAverage(student, classConfig)
  const { gpa, grade, remark } = lookupGpaAndGrade(avg, scale)
  const result = calculateResult(student, classConfig, scale)

  const rows = active.map((s) => subjectRow(s.name, s.fullMarks, student.marks?.[s.name] ?? null, scale))

  const examName =
    term === 'term1' ? 'প্রথম প্রান্তিক মূল্যায়ন' :
    term === 'term2' ? 'দ্বিতীয় প্রান্তিক মূল্যায়ন' :
    term === 'term3' ? 'তৃতীয় প্রান্তিক মূল্যায়ন' :
    'বার্ষিক সমন্বিত মূল্যায়ন (৩ প্রান্তিক সম্মিলিত)'

  return (
    <div className="report-card mx-auto max-w-[820px] border-2 border-bd-green-800 rounded-2xl p-6 bg-white text-gray-900 shadow-soft-lg print:border print:border-gray-800 print:shadow-none print:p-5 print:rounded-none">
      {/* Header Banner - Royal Theme */}
      <div className="text-center relative pb-3 border-b-2 border-gold/40">
        <div className="text-2xl sm:text-3xl font-heading font-bold text-bd-green-900 tracking-tight">{school.name}</div>
        <div className="text-xs sm:text-sm text-gray-600 font-medium mt-0.5">
          {school.village ? `গ্রাম: ${school.village}` : ''}
          {school.postOffice ? `, পোস্ট: ${school.postOffice}` : ''}
          {school.upazila ? `, উপজেলা: ${school.upazila}` : ''}
          {school.district ? `, জেলা: ${school.district}` : ''}
        </div>
        <div className="mt-2.5 inline-flex items-center gap-2 px-4 py-1 rounded-full bg-gradient-to-r from-bd-green-900 via-bd-green-800 to-bd-green-900 text-gold font-heading text-xs font-bold tracking-widest shadow-sm">
          <span>◆</span>
          <span>{term === 'annual' ? 'ANNUAL PROGRESS & PROMOTION RECORD' : 'ACADEMIC PROGRESS REPORT'}</span>
          <span>◆</span>
        </div>
        <div className="mt-1.5 text-xs sm:text-sm text-gray-700 font-semibold flex items-center justify-center gap-3 flex-wrap">
          <span className={`px-2.5 py-0.5 rounded border font-bold ${term === 'annual' ? 'bg-bd-green-900 text-gold border-gold/30' : 'bg-bd-green-50 text-bd-green-900 border-bd-green-200'}`}>
            {examName}
          </span>
          <span className="text-gray-400">•</span>
          <span>শিক্ষাবর্ষ: <b className="text-bd-green-900">২০২৬</b></span>
          <span className="text-gray-400">•</span>
          <span>শ্রেণি: <b className="text-bd-green-900">{classConfig.name}</b></span>
        </div>
      </div>

      {/* Student Info Grid */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs sm:text-sm border border-bd-green-200 rounded-xl p-3.5 bg-bd-green-50/25">
        <div className="bg-white/80 p-2 rounded-lg border border-bd-green-100">
          <span className="text-gray-500 font-medium block text-[11px]">শিক্ষার্থীর নাম</span>
          <b className="text-bd-green-900 text-sm font-semibold">{student.name}</b>
        </div>
        <div className="bg-white/80 p-2 rounded-lg border border-bd-green-100">
          <span className="text-gray-500 font-medium block text-[11px]">রোল নম্বর</span>
          <b className="text-bd-green-900 text-sm font-semibold">{student.roll}</b>
        </div>
        <div className="bg-white/80 p-2 rounded-lg border border-bd-green-100">
          <span className="text-gray-500 font-medium block text-[11px]">মেধাক্রম (Rank)</span>
          <b className="text-bd-green-900 text-sm font-semibold">{rank ?? '—'}</b>
        </div>
        <div className="bg-white/80 p-2 rounded-lg border border-bd-green-100">
          <span className="text-gray-500 font-medium block text-[11px]">অভিভাবকের নাম</span>
          <b className="text-gray-800 text-sm font-semibold">{student.guardian || '—'}</b>
        </div>
        <div className="bg-white/80 p-2 rounded-lg border border-bd-green-100">
          <span className="text-gray-500 font-medium block text-[11px]">গ্রাম / ঠিকানা</span>
          <b className="text-gray-800 text-sm font-semibold">{student.village || '—'}</b>
        </div>
        <div className="bg-white/80 p-2 rounded-lg border border-bd-green-100">
          <span className="text-gray-500 font-medium block text-[11px]">উপস্থিতির হার</span>
          <b className="text-bd-green-900 text-sm font-semibold">{student.attendance != null ? `${student.attendance}%` : '—'}</b>
        </div>
      </div>

      {/* Scholastic Area Table */}
      <div className="mt-4">
        <div className="text-xs font-heading font-bold text-bd-green-900 flex items-center gap-1.5 mb-1.5">
          <span className="text-bd-green-700">■</span>
          <span>SCHOLASTIC AREA / শিক্ষাক্রমিক মূল্যায়ন</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs sm:text-sm leading-5 min-w-[620px]">
            <thead>
              <tr className="bg-gradient-to-r from-bd-green-900 to-bd-green-800 text-white">
                <th className="border border-bd-green-700 px-3 py-2 text-left font-semibold">বিষয় (Subject)</th>
                <th className="border border-bd-green-700 px-2.5 py-2 text-center font-semibold w-16">পূর্ণমান</th>
                <th className="border border-bd-green-700 px-2.5 py-2 text-center font-semibold w-16">প্রাপ্ত</th>
                <th className="border border-bd-green-700 px-2.5 py-2 text-center font-semibold w-16">%</th>
                <th className="border border-bd-green-700 px-2.5 py-2 text-center font-semibold w-16">GPA</th>
                <th className="border border-bd-green-700 px-2.5 py-2 text-center font-semibold w-16">গ্রেড</th>
                <th className="border border-bd-green-700 px-2.5 py-2 text-center font-semibold w-20">স্ট্যাটাস</th>
                <th className="border border-bd-green-700 px-3 py-2 text-left font-semibold">মন্তব্য</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name} className="hover:bg-bd-green-50/30 transition-colors duration-150">
                  <td className="border border-bd-green-200 px-3 py-2 font-semibold text-gray-800">{r.name}</td>
                  <td className="border border-bd-green-200 px-2.5 py-2 text-center text-gray-600 font-medium">{r.full}</td>
                  <td className="border border-bd-green-200 px-2.5 py-2 text-center font-bold text-bd-green-900">{r.obtained}</td>
                  <td className="border border-bd-green-200 px-2.5 py-2 text-center text-gray-700">{r.pct}</td>
                  <td className="border border-bd-green-200 px-2.5 py-2 text-center font-semibold text-gray-800">{r.gpa}</td>
                  <td className="border border-bd-green-200 px-2.5 py-2 text-center font-bold text-bd-green-900">{r.grade}</td>
                  <td className="border border-bd-green-200 px-2.5 py-2 text-center">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                      r.status === 'Pass' ? 'bg-bd-green-100 text-bd-green-800 border-bd-green-300' :
                      r.status === 'Fail' ? 'bg-bd-red-100 text-bd-red-800 border-bd-red-300' :
                      'bg-gold/15 text-yellow-800 border-gold/30'
                    }`}>
                      {r.status}
                    </span>
                  </td>
                  <td className="border border-bd-green-200 px-3 py-2 text-gray-700 text-xs">{r.remark}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Summary Chips */}
      <div className="mt-3.5 grid grid-cols-2 sm:grid-cols-6 gap-2 text-center text-xs">
        <div className="bg-bd-green-50 p-2 rounded-lg border border-bd-green-200">
          <span className="text-gray-500 block text-[11px]">মোট নম্বর</span>
          <b className="text-bd-green-900 text-sm">{total} / {totalFull}</b>
        </div>
        <div className="bg-bd-green-50 p-2 rounded-lg border border-bd-green-200">
          <span className="text-gray-500 block text-[11px]">গড় শতকরা</span>
          <b className="text-bd-green-900 text-sm">{avg.toFixed(2)}%</b>
        </div>
        <div className="bg-bd-green-50 p-2 rounded-lg border border-bd-green-200">
          <span className="text-gray-500 block text-[11px]">সামগ্রিক GPA</span>
          <b className="text-bd-green-900 text-sm">{gpa.toFixed(2)}</b>
        </div>
        <div className="bg-bd-green-50 p-2 rounded-lg border border-bd-green-200">
          <span className="text-gray-500 block text-[11px]">গ্রেড</span>
          <b className="text-bd-green-900 text-sm">{grade}</b>
        </div>
        <div className="bg-bd-green-50 p-2 rounded-lg border border-bd-green-200">
          <span className="text-gray-500 block text-[11px]">ফলাফল</span>
          <b className={`text-sm ${result === 'Pass' ? 'text-bd-green-800' : 'text-bd-red-700'}`}>{result}</b>
        </div>
        <div className="bg-bd-green-50 p-2 rounded-lg border border-bd-green-200">
          <span className="text-gray-500 block text-[11px]">পদোন্নতি</span>
          <b className="text-bd-green-900 text-xs font-semibold">{promotionLabel(result)}</b>
        </div>
      </div>

      {/* Performance Meter */}
      <div className="mt-3">
        <div className="flex justify-between items-center text-[11px] text-gray-500 font-medium mb-1">
          <span>★ Performance Meter</span>
          <span>{avg.toFixed(1)}%</span>
        </div>
        <div className="h-2.5 w-full bg-gray-100 rounded-full overflow-hidden border border-gray-200">
          <div className="h-full bg-gradient-to-r from-bd-green-600 via-gold to-emerald-500 transition-all duration-500" style={{ width: `${Math.min(100, Math.max(0, avg))}%` }} />
        </div>
      </div>

      {/* Co-Scholastic & Discipline Panels (from v9 A4 Royal Convent Theme) */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        {/* Co-Scholastic Area */}
        <div className="border border-bd-green-200 rounded-xl p-3 bg-white">
          <div className="font-heading font-bold text-bd-green-900 flex items-center gap-1.5 pb-2 border-b border-bd-green-100">
            <span className="text-gold">★</span>
            <span>CO-SCHOLASTIC AREA / সহ-শিক্ষাক্রমিক</span>
          </div>
          <div className="mt-2 space-y-1.5">
            <div className="flex justify-between items-center text-gray-700">
              <span>কর্ম ও জীবনমুখী শিক্ষা (Work Education)</span>
              <span className="px-2 py-0.5 rounded bg-bd-green-50 text-bd-green-800 font-semibold border border-bd-green-200 text-[11px]">সন্তোষজনক</span>
            </div>
            <div className="flex justify-between items-center text-gray-700">
              <span>চারু ও কারুকলা (Art & Craft)</span>
              <span className="px-2 py-0.5 rounded bg-bd-green-50 text-bd-green-800 font-semibold border border-bd-green-200 text-[11px]">সন্তোষজনক</span>
            </div>
            <div className="flex justify-between items-center text-gray-700">
              <span>শারীরিক ও স্বাস্থ্য শিক্ষা (Health & Sports)</span>
              <span className="px-2 py-0.5 rounded bg-bd-green-50 text-bd-green-800 font-semibold border border-bd-green-200 text-[11px]">সন্তোষজনক</span>
            </div>
          </div>
        </div>

        {/* Discipline Area */}
        <div className="border border-bd-green-200 rounded-xl p-3 bg-white">
          <div className="font-heading font-bold text-bd-green-900 flex items-center gap-1.5 pb-2 border-b border-bd-green-100">
            <span className="text-bd-green-700">✓</span>
            <span>DISCIPLINE & VALUES / শৃঙ্খলা ও মূল্যবোধ</span>
          </div>
          <div className="mt-2 space-y-1.5">
            <div className="flex justify-between items-center text-gray-700">
              <span>নিয়মানুবর্তিতা (Regularity & Punctuality)</span>
              <span className="px-2 py-0.5 rounded bg-bd-green-50 text-bd-green-800 font-semibold border border-bd-green-200 text-[11px]">উত্তম</span>
            </div>
            <div className="flex justify-between items-center text-gray-700">
              <span>আন্তরিকতা ও শিষ্টাচার (Sincerity)</span>
              <span className="px-2 py-0.5 rounded bg-bd-green-50 text-bd-green-800 font-semibold border border-bd-green-200 text-[11px]">উত্তম</span>
            </div>
            <div className="flex justify-between items-center text-gray-700">
              <span>আচরণ ও মূল্যবোধ (Behaviour & Values)</span>
              <span className="px-2 py-0.5 rounded bg-bd-green-50 text-bd-green-800 font-semibold border border-bd-green-200 text-[11px]">চমৎকার</span>
            </div>
          </div>
        </div>
      </div>

      {/* Grading Scale Legend Table (v9 A4) */}
      <div className="mt-3.5 border border-gray-200 rounded-lg p-2.5 bg-gray-50/70 text-[10px] text-gray-600">
        <div className="font-bold text-gray-700 mb-1 flex items-center gap-1">
          <span>◆</span>
          <span>গ্রেডিং নির্দেশিকা (Official Grade Scale):</span>
        </div>
        <div className="grid grid-cols-4 sm:grid-cols-7 gap-1 text-center font-medium">
          <div className="bg-white p-1 rounded border border-gray-200"><b className="text-bd-green-800">80-100%:</b> A+ (5.00)</div>
          <div className="bg-white p-1 rounded border border-gray-200"><b className="text-bd-green-800">70-79%:</b> A (4.00)</div>
          <div className="bg-white p-1 rounded border border-gray-200"><b className="text-bd-green-800">60-69%:</b> A- (3.50)</div>
          <div className="bg-white p-1 rounded border border-gray-200"><b className="text-bd-green-800">50-59%:</b> B (3.00)</div>
          <div className="bg-white p-1 rounded border border-gray-200"><b className="text-bd-green-800">40-49%:</b> C (2.00)</div>
          <div className="bg-white p-1 rounded border border-gray-200"><b className="text-bd-green-800">33-39%:</b> D (1.00)</div>
          <div className="bg-white p-1 rounded border border-gray-200"><b className="text-bd-red-700">0-32%:</b> F (0.00)</div>
        </div>
      </div>

      {/* Auto Remark */}
      <div className="mt-3 text-xs sm:text-sm font-medium border-t border-bd-green-100 pt-2 flex items-center justify-between">
        <div>শিক্ষকের মূল্যায়ন ও মন্তব্য: <b className="text-bd-green-900">{remark || 'সন্তোষজনক'}</b></div>
      </div>

      {/* Signatures */}
      <div className="mt-7 flex justify-between text-xs sm:text-sm text-gray-600 font-medium">
        <div className="border-t border-gray-400 pt-1.5 w-1/4 text-center">শ্রেণি শিক্ষক</div>
        <div className="border-t border-gray-400 pt-1.5 w-1/4 text-center font-semibold text-gray-800">প্রধান শিক্ষক</div>
        <div className="border-t border-gray-400 pt-1.5 w-1/4 text-center">অভিভাবকের স্বাক্ষর</div>
      </div>
    </div>
  )
}

export default function ReportCard() {
  const { profile } = useAuth()
  const schoolId = (profile as any)?.school?.id || (profile as any)?.school_id
  const [params, setParams] = useSearchParams()
  const [classId, setClassId] = useState<number>(Number(params.get('classId')) || 1)
  const [studentId, setStudentId] = useState<string>(params.get('studentId') || '')
  const [batch, setBatch] = useState(false)
  const [term, setTerm] = useState<'term1' | 'term2' | 'term3' | 'annual'>('term1')

  const allClasses = useLiveQuery(() => db.classes.orderBy('id').toArray(), [], [] as ClassConfig[])
  const classConfig = useLiveQuery(
    () => schoolId ? db.classes.where('schoolId').equals(schoolId).and(c => c.id === classId).first() : db.classes.get(classId),
    [schoolId, classId]
  )
  const students = useLiveQuery(
    () => schoolId ? db.students.where('schoolId').equals(schoolId).and(s => s.classId === classId).toArray() : db.students.where('classId').equals(classId).toArray(),
    [schoolId, classId]
  )
  const scale = useLiveQuery(
    () => schoolId ? db.gradingScale.where('schoolId').equals(schoolId).toArray() : db.gradingScale.toArray(),
    [schoolId]
  )
  const school = useLiveQuery(() => db.school.get('school'))

  // Keep URL in sync (so roster deep-links work and back/forward is sane).
  useEffect(() => {
    const next = new URLSearchParams()
    next.set('classId', String(classId))
    if (!batch && studentId) next.set('studentId', studentId)
    setParams(next, { replace: true })
  }, [classId, studentId, batch, setParams])

  // If the URL carries a classId that no longer exists (deleted class or
  // stale bookmark), fall back to the first available class instead of
  // showing "loading" forever.
  useEffect(() => {
    if (allClasses.length > 0 && !allClasses.some((c) => c.id === classId)) {
      setClassId(allClasses[0].id)
      setStudentId('')
    }
  }, [allClasses, classId])

  const sorted = useMemo(
    () => [...(students ?? [])].sort((a, b) => (a.roll || 0) - (b.roll || 0)),
    [students]
  )
  const ranks = useMemo(
    () => (classConfig && students ? calculateMeritRank(students, classConfig) : {}),
    [students, classConfig]
  )

  const selected = sorted.find((s) => s.id === studentId) ?? sorted[0]

  if (!classConfig || !scale || scale.length === 0 || !school) {
    return <p className="text-gray-500 p-4">লোড হচ্ছে…</p>
  }

  const visible = batch ? sorted : selected ? [selected] : []

  const termLabel = 
    term === 'term1' ? 'প্রথম প্রান্তিক মূল্যায়ন' :
    term === 'term2' ? 'দ্বিতীয় প্রান্তিক মূল্যায়ন' :
    term === 'term3' ? 'তৃতীয় প্রান্তিক মূল্যায়ন' :
    'বার্ষিক সমন্বিত ফলাফল সারাংশ'

  return (
    <div>
      {/* Controls (hidden when printing) */}
      <div className="no-print space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h1 className="text-2xl sm:text-3xl font-heading font-bold text-bd-green-900 tracking-tight">ফলাফল কার্ড</h1>
          {/* Term Selector */}
          <div className="inline-flex rounded-xl bg-gray-100 p-1 border border-gray-200 text-xs font-semibold">
            <button
              onClick={() => setTerm('term1')}
              className={`px-3 py-1.5 rounded-lg transition-all ${term === 'term1' ? 'bg-white text-bd-green-900 shadow-sm font-bold' : 'text-gray-600 hover:text-gray-900'}`}
            >
              ১ম প্রান্তিক
            </button>
            <button
              onClick={() => setTerm('term2')}
              className={`px-3 py-1.5 rounded-lg transition-all ${term === 'term2' ? 'bg-white text-bd-green-900 shadow-sm font-bold' : 'text-gray-600 hover:text-gray-900'}`}
            >
              ২য় প্রান্তিক
            </button>
            <button
              onClick={() => setTerm('term3')}
              className={`px-3 py-1.5 rounded-lg transition-all ${term === 'term3' ? 'bg-white text-bd-green-900 shadow-sm font-bold' : 'text-gray-600 hover:text-gray-900'}`}
            >
              ৩য় প্রান্তিক
            </button>
            <button
              onClick={() => setTerm('annual')}
              className={`px-3 py-1.5 rounded-lg transition-all ${term === 'annual' ? 'bg-bd-green-800 text-white shadow-sm font-bold' : 'text-gray-600 hover:text-gray-900'}`}
            >
              ★ বার্ষিক সারাংশ
            </button>
          </div>
        </div>

        {/* Class selection pills */}
        <div className="flex flex-wrap gap-1.5">
          {(allClasses.length ? allClasses : []).map((cls) => (
            <button
              key={cls.id}
              onClick={() => setClassId(cls.id)}
              className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition-all duration-200 ${
                classId === cls.id ? 'tab-active' : 'tab-inactive'
              }`}
            >
              {cls.name}
            </button>
          ))}
        </div>

        {/* Action row */}
        <div className="flex flex-wrap gap-3 items-center justify-between pt-1">
          {!batch && (
            <select
              className="glass-input max-w-xs"
              value={selected?.id ?? ''}
              onChange={(e) => setStudentId(e.target.value)}
              aria-label="শিক্ষার্থী বাছুন"
            >
              {sorted.map((s) => (
                <option key={s.id} value={s.id}>
                  রোল {s.roll} — {s.name}
                </option>
              ))}
            </select>
          )}
          <div className="flex flex-wrap items-center gap-3 ml-auto">
            <label className="flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
              <input type="checkbox" checked={batch} onChange={(e) => setBatch(e.target.checked)} className="rounded border-bd-green-300 text-bd-green-700 focus:ring-bd-green-500" />
              ব্যাচ প্রিন্ট (পুরো ক্লাস)
            </label>
            <button
              className="btn-primary"
              onClick={() => window.print()}
            >
              প্রিন্ট করুন
            </button>
          </div>
        </div>
        {batch && (
          <p className="text-sm text-gray-500 font-medium">
            ব্যাচ মোড: এই ক্লাসের {sorted.length} জন শিক্ষার্থীর জন্য একটি করে পৃষ্ঠা তৈরি হবে ({termLabel})।
          </p>
        )}
      </div>

      <div className="mt-5 space-y-6">
        {visible.map((s) => (
          <ReportCardView
            key={s.id}
            student={s}
            classConfig={classConfig}
            scale={scale}
            school={school as School}
            rank={ranks[s.id]}
            term={term}
          />
        ))}
        {visible.length === 0 && (
          <p className="text-gray-500">এই ক্লাসে কোনো শিক্ষার্থী নেই।</p>
        )}
      </div>
    </div>
  )
}

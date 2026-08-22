/**
 * FLN Command Center — default dashboard (স্কুল হোম).
 *
 * "মৌলিক সাক্ষরতা ও সংখ্যাজ্ঞান নিয়ন্ত্রণ কেন্দ্র" — every number on this page is
 * computed live from IndexedDB; there is no demo data, no hardcoded counts.
 *
 * Sections:
 *  - KPI gauge: MTR assessment progress + school totals (classes 1–5)
 *  - Baseline survey: jump to any student's report card
 *  - Student grid: search/filter by class, tap to open report card
 *  - Action feed: students who still need MTR assessment, per class
 *  - Skill gap: MTR attainment per competency
 *  - Weekly action brief: real CSV export
 *  - Data control: factory reset (manual)
 */
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/schema'
import { CLASS_LIST, CLASS_NAMES, className as classLabel, type ClassId } from '../lib/classes'
import { calculateAverage, calculateResult } from '../lib/calculations'
import { downloadCsv } from '../lib/importCsv'
import { performFactoryReset } from '../lib/factoryReset'
import { useToast } from '../components/Toast'
import type { MTRRecord, Student } from '../types'

const ACHIEVED_MIN = 80 // ৮০%+
const AT_RISK_MAX = 50 // <৫০%

const BN_DIGITS = '০১২৩৪৫৬৭৮৯'
function toBn(value: number | string): string {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)])
}

function mtrUnassessed(rec: MTRRecord | undefined): boolean {
  if (!rec) return true
  return rec.banglaReading === 'unassessed' && rec.mathFourRules === 'unassessed' && rec.englishReading === 'unassessed'
}

function RingGauge({ percent }: { percent: number }) {
  const r = 86
  const c = 2 * Math.PI * r
  const clamped = Math.max(0, Math.min(100, percent))
  return (
    <svg viewBox="0 0 200 200" className="w-48 h-48 md:w-56 md:h-56" role="img" aria-label={`মূল্যায়ন সম্পন্ন ${toBn(Math.round(clamped))}%`}>
      <circle cx="100" cy="100" r={r} fill="none" stroke="#1e293b" strokeWidth="12" />
      <circle
        cx="100"
        cy="100"
        r={r}
        fill="none"
        stroke="#06b6d4"
        strokeWidth="12"
        strokeLinecap="round"
        strokeDasharray={`${(clamped / 100) * c} ${c}`}
        transform="rotate(-90 100 100)"
        style={{ transition: 'stroke-dasharray 0.6s ease' }}
      />
      <text x="100" y="96" textAnchor="middle" fill="#e2e8f0" fontSize="30" fontFamily="monospace" fontWeight="bold">
        {toBn(Math.round(clamped))}%
      </text>
      <text x="100" y="122" textAnchor="middle" fill="#64748b" fontSize="12">
        মূল্যায়ন সম্পন্ন
      </text>
    </svg>
  )
}

export default function FLNCommandCenter() {
  const navigate = useNavigate()
  const toast = useToast()

  const [time, setTime] = useState(() => new Date())
  const [search, setSearch] = useState('')
  const [filterClass, setFilterClass] = useState<number | 'all'>('all')
  const [surveyClass, setSurveyClass] = useState<ClassId>(1)
  const [surveyRoll, setSurveyRoll] = useState('')

  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  const school = useLiveQuery(() => db.school.get('school'))
  const classes = useLiveQuery(() => db.classes.orderBy('id').toArray())
  const students = useLiveQuery(() => db.students.toArray())
  const mtrRecords = useLiveQuery(() => db.mtrRecords.toArray())
  const scale = useLiveQuery(() => db.gradingScale.toArray())

  const ready = !!classes && !!students && !!scale && scale.length > 0

  const mtrMap = useMemo(() => {
    const map = new Map<string, MTRRecord>()
    for (const r of mtrRecords ?? []) map.set(r.studentId, r)
    return map
  }, [mtrRecords])

  const classMap = useMemo(() => new Map((classes ?? []).map((c) => [c.id, c])), [classes])

  // Real per-student results.
  const derived = useMemo(() => {
    if (!ready) return []
    return (students ?? [])
      .map((s) => {
        const cfg = classMap.get(s.classId)
        if (!cfg) return null
        const avg = calculateAverage(s, cfg)
        const result = calculateResult(s, cfg, scale)
        return { student: s, avg, result }
      })
      .filter((d): d is { student: Student; avg: number; result: 'Pass' | 'Fail' | 'Incomplete' } => d !== null)
  }, [ready, students, classMap, scale])

  const kpi = useMemo(() => {
    const total = derived.length
    const evaluated = derived.filter((d) => d.result !== 'Incomplete')
    const achieved = derived.filter((d) => d.result === 'Pass' && d.avg >= ACHIEVED_MIN).length
    const atRisk = derived.filter((d) => d.result === 'Fail' && d.avg < AT_RISK_MAX).length
    const mtrPending = derived.filter((d) => mtrUnassessed(mtrMap.get(d.student.id))).length
    const mtrDone = total - mtrPending
    return {
      total,
      evaluated: evaluated.length,
      achieved,
      atRisk,
      mtrPending,
      mtrDone,
      mtrPct: total ? (mtrDone / total) * 100 : 0
    }
  }, [derived, mtrMap])

  // Per-class rows for the filter pills + action feed.
  const classRows = useMemo(
    () =>
      CLASS_LIST.map((cid) => {
        const list = (students ?? []).filter((s) => s.classId === cid)
        const pending = list.filter((s) => mtrUnassessed(mtrMap.get(s.id))).length
        return { classId: cid, count: list.length, mtrPending: pending }
      }),
    [students, mtrMap]
  )

  const filteredStudents = useMemo(() => {
    let list = students ?? []
    if (filterClass !== 'all') list = list.filter((s) => s.classId === filterClass)
    const q = search.trim().toLowerCase()
    if (q) list = list.filter((s) => s.name.toLowerCase().includes(q) || String(s.roll).includes(q))
    return list.sort((a, b) => a.classId - b.classId || a.roll - b.roll)
  }, [students, filterClass, search])

  // Skill gap: attainment per MTR competency across assessed students.
  const skillGap = useMemo(() => {
    const keys: { key: keyof Pick<MTRRecord, 'banglaReading' | 'mathFourRules' | 'englishReading'>; label: string }[] = [
      { key: 'banglaReading', label: 'বাংলা সাবলীল পঠন' },
      { key: 'mathFourRules', label: 'গণিত চার নিয়ম দক্ষতা' },
      { key: 'englishReading', label: 'English সাবলীল পঠন' }
    ]
    return keys.map(({ key, label }) => {
      let yes = 0
      let no = 0
      for (const s of students ?? []) {
        const st = mtrMap.get(s.id)?.[key]
        if (st === 'yes') yes++
        else if (st === 'no') no++
      }
      const assessed = yes + no
      return { label, yes, no, assessed, pct: assessed ? (yes / assessed) * 100 : null }
    })
  }, [students, mtrMap])

  const timeStr = time.toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
  const bnTime = timeStr.replace(/\d/g, (d) => BN_DIGITS[Number(d)])

  function openReportCard(classId: number, studentId: string) {
    navigate(`/app/report-card?classId=${classId}&studentId=${studentId}`)
  }

  function onSurvey() {
    const roll = Number(surveyRoll)
    if (!Number.isInteger(roll) || roll < 1) {
      toast.show('সঠিক রোল নম্বর দিন', 'error')
      return
    }
    const target = (students ?? []).find((s) => s.classId === surveyClass && s.roll === roll)
    if (!target) {
      toast.show(`${classLabel(surveyClass)} শ্রেণিতে রোল ${toBn(roll)} পাওয়া যায়নি`, 'error')
      return
    }
    openReportCard(surveyClass, target.id)
  }

  function exportWeeklyBrief() {
    const rows: string[][] = [['শ্রেণি', 'রোল', 'নাম', 'ফলাফল', 'গড় %', 'MTR']]
    for (const d of derived) {
      const rec = mtrMap.get(d.student.id)
      rows.push([
        classLabel(d.student.classId),
        String(d.student.roll),
        d.student.name,
        d.result,
        d.avg.toFixed(1),
        mtrUnassessed(rec) ? 'মূল্যায়ন বাকি' : 'মূল্যায়িত'
      ])
    }
    const csv = rows.map((r) => r.map((f) => `"${f.replace(/"/g, '""')}"`).join(',')).join('\n')
    const date = new Date().toISOString().slice(0, 10)
    downloadCsv(csv, `fln-action-brief-${date}.csv`)
    toast.show('সাপ্তাহিক অ্যাকশন ব্রিফ এক্সপোর্ট হয়েছে', 'success')
  }

  async function onFactoryReset() {
    if (!window.confirm('সব তথ্য মুছে ফেলবেন?')) return
    const confirmText = window.prompt('নিশ্চিত করতে RESET লিখুন')
    if (confirmText !== 'RESET') return
    await performFactoryReset()
  }

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#020617] flex items-center justify-center">
        <p className="font-mono text-sm text-slate-500 tracking-widest">লোড হচ্ছে…</p>
      </div>
    )
  }

  const total = kpi.total

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 relative overflow-hidden selection:bg-cyan-500/30">
      {/* FLN grid background */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute inset-0 bg-[#020617]" />
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(6,182,214,0.3) 1px, transparent 1px), linear-gradient(90deg, rgba(6,182,214,0.3) 1px, transparent 1px)',
            backgroundSize: '32px 32px'
          }}
        />
      </div>

      {/* Header */}
      <header className="relative border-b border-cyan-900/30 bg-[#020617]/80 backdrop-blur-xl sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 flex items-center justify-center font-mono text-xs font-bold">
              FLN
            </span>
            <span className="font-mono text-xs md:text-sm tracking-[0.12em] font-bold text-white truncate">
              {school?.name?.toUpperCase() ?? 'BEJKHONDA GOVERNMENT PRIMARY SCHOOL'}
            </span>
          </div>
          <span className="font-mono text-xs md:text-sm tracking-[0.18em] text-cyan-300 font-light tabular-nums">
            {bnTime}
          </span>
        </div>
      </header>

      <div className="relative max-w-6xl mx-auto px-4 py-6 space-y-5">
        {/* Hero */}
        <div className="text-center pt-4">
          <p className="font-mono text-xs tracking-[0.2em] text-slate-400">BEJKHONDA GOVERNMENT PRIMARY SCHOOL</p>
          <h2 className="mt-2 text-3xl md:text-4xl font-black tracking-[0.08em] text-white">FLN COMMAND CENTER</h2>
          <p className="mt-1 text-sm md:text-base font-medium text-cyan-400">
            মৌলিক সাক্ষরতা ও সংখ্যাজ্ঞান নিয়ন্ত্রণ কেন্দ্র
          </p>
          <div className="mt-4 inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 font-mono text-xs tracking-widest">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.6)] animate-pulse" />
            SYSTEM ONLINE
          </div>
          <p className="mt-4 font-mono text-2xl md:text-3xl tracking-[0.18em] text-cyan-300 font-light tabular-nums">
            {bnTime}
          </p>
          {school?.academicYear && (
            <p className="mt-1 font-mono text-xs tracking-widest text-slate-500">
              শিক্ষাবর্ষ {toBn(school.academicYear)}
            </p>
          )}
        </div>

        {/* Main gauge card */}
        <div className="relative rounded-[1.5rem] border border-cyan-900/40 bg-[#0f172a]/80 backdrop-blur overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-cyan-500/[0.03] to-transparent pointer-events-none" />
          <div className="relative p-6 md:p-8 flex flex-col items-center">
            <RingGauge percent={kpi.mtrPct} />

            <div className="mt-8 grid grid-cols-4 divide-x divide-slate-800 w-full max-w-2xl">
              <div className="text-center px-2">
                <div className="text-xl md:text-2xl font-black font-mono text-white">{toBn(total)}</div>
                <div className="text-[11px] leading-tight text-slate-400 mt-1">
                  মোট
                  <br />
                  শিক্ষার্থী
                </div>
              </div>
              <div className="text-center px-2">
                <div className="text-xl md:text-2xl font-black font-mono text-white">{toBn(CLASS_LIST.length)}</div>
                <div className="text-[11px] leading-tight text-slate-400 mt-1">শ্রেণি (১-৫)</div>
              </div>
              <div className="text-center px-2">
                <div className="text-xl md:text-2xl font-black font-mono text-emerald-400">{toBn(kpi.achieved)}</div>
                <div className="text-[11px] leading-tight text-slate-400 mt-1">
                  অর্জিত
                  <br />
                  (৮০%+)
                </div>
              </div>
              <div className="text-center px-2">
                <div className="text-xl md:text-2xl font-black font-mono text-red-500">{toBn(kpi.atRisk)}</div>
                <div className="text-[11px] leading-tight text-slate-400 mt-1">
                  ঝুঁকিপূর্ণ
                  <br />&lt;৫০%
                </div>
              </div>
            </div>

            <div className="mt-6 w-full max-w-2xl flex items-center justify-between border-l-2 border-amber-500 pl-3">
              <span className="text-sm font-mono font-bold text-amber-400">{toBn(kpi.mtrPending)}</span>
              <span className="text-xs text-slate-400">
                মূল্যায়ন বাকি (মোট {toBn(kpi.evaluated)} জন ফলাফল সম্পন্ন)
              </span>
            </div>
          </div>
        </div>

        {/* Baseline survey */}
        <div className="rounded-[1.25rem] border border-cyan-900/40 bg-[#0f172a]/90 backdrop-blur p-4 md:p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-cyan-400 flex items-center gap-2">
              <span>🔍</span> বেইজলাইন সার্ভে
            </h3>
            <span className="text-xs font-mono px-2.5 py-1 rounded-full border border-slate-700 text-slate-400">
              যেকোনো শ্রেণি · যেকোনো সময়
            </span>
          </div>

          <div className="grid md:grid-cols-3 gap-3">
            <label className="block">
              <span className="text-xs font-mono tracking-widest text-slate-400">শ্রেণি নির্বাচন করুন</span>
              <div className="mt-1.5 relative">
                <select
                  value={surveyClass}
                  onChange={(e) => setSurveyClass(Number(e.target.value) as ClassId)}
                  className="w-full appearance-none rounded-xl border border-slate-700 bg-[#020617] px-4 py-3 pr-10 text-sm text-white focus:border-cyan-500 focus:outline-none"
                >
                  {CLASS_LIST.map((cid) => (
                    <option key={cid} value={cid}>
                      {CLASS_NAMES[cid]}
                    </option>
                  ))}
                </select>
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none">▼</span>
              </div>
            </label>
            <label className="block">
              <span className="text-xs font-mono tracking-widest text-slate-400">রোল নম্বর</span>
              <input
                value={surveyRoll}
                onChange={(e) => setSurveyRoll(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && onSurvey()}
                placeholder="যেমন: ৭"
                inputMode="numeric"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#020617] px-4 py-3 text-sm text-white placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
              />
            </label>
            <div className="flex items-end">
              <button
                onClick={onSurvey}
                className="w-full rounded-xl bg-gradient-to-r from-cyan-600 to-cyan-500 hover:from-cyan-500 hover:to-cyan-400 text-white font-medium py-3 text-sm transition-colors"
              >
                শিক্ষার্থীর প্রোফাইল খুলুন →
              </button>
            </div>
          </div>
        </div>

        {/* Filter pills */}
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setFilterClass('all')}
            className={`px-5 py-2.5 rounded-xl font-medium text-sm transition-colors ${
              filterClass === 'all'
                ? 'bg-cyan-500 text-white shadow-[0_0_15px_rgba(6,182,212,0.3)]'
                : 'border border-slate-800 bg-[#0f172a] text-slate-400 hover:border-slate-700'
            }`}
          >
            সকল শ্রেণি
            <span className="font-mono text-xs block opacity-80">{toBn(total)} জন</span>
          </button>
          {classRows.map((row) => (
            <button
              key={row.classId}
              onClick={() => setFilterClass(row.classId)}
              className={`px-4 py-2.5 rounded-xl text-sm transition-colors ${
                filterClass === row.classId
                  ? 'bg-cyan-500 text-white shadow-[0_0_15px_rgba(6,182,212,0.3)]'
                  : 'border border-slate-800 bg-[#0f172a] text-slate-400 hover:border-slate-700'
              }`}
            >
              <div className="font-medium">{CLASS_NAMES[row.classId as ClassId]}</div>
              <div className="font-mono text-xs">{toBn(row.count)} জন</div>
            </button>
          ))}
        </div>

        {/* Student grid */}
        <div className="rounded-[1.25rem] border border-cyan-900/30 bg-[#0f172a]/60 backdrop-blur overflow-hidden">
          <div className="p-4 border-b border-slate-800/50 flex flex-wrap gap-3 items-center justify-between">
            <h3 className="font-bold text-cyan-400">শিক্ষার্থী গ্রিড</h3>
            <span className="text-xs font-mono px-2.5 py-1 rounded-full border border-slate-700 text-slate-400">
              {filterClass === 'all' ? 'সকল শ্রেণি' : `${CLASS_NAMES[filterClass as ClassId]} (${toBn(filteredStudents.length)} জন)`}
            </span>
          </div>

          <div className="p-4 space-y-3">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="নাম বা রোল দিয়ে খুঁজুন..."
              className="w-full rounded-xl border border-slate-700 bg-[#020617] px-4 py-3 text-sm text-white placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
            />

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 max-h-[420px] overflow-y-auto pr-1 fln-scroll">
              {filteredStudents.map((s) => (
                <button
                  key={s.id}
                  onClick={() => openReportCard(s.classId, s.id)}
                  className="rounded-xl border border-cyan-900/30 bg-[#0b1220] p-4 text-center hover:border-cyan-800/50 hover:bg-[#0f172a] transition-colors text-left"
                >
                  <div className="text-sm font-medium text-white truncate">{s.name}</div>
                  <div className="mt-1 text-xs font-mono text-slate-500">
                    {classLabel(s.classId)} · রোল {toBn(s.roll)}
                  </div>
                </button>
              ))}
              {filteredStudents.length === 0 && (
                <div className="col-span-full py-12 text-center text-sm text-slate-500">
                  কোনো শিক্ষার্থী পাওয়া যায়নি
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Action feed */}
        <div className="rounded-[1.25rem] border border-amber-900/30 bg-[#0f172a]/80 backdrop-blur p-4">
          <h3 className="font-bold text-amber-400 flex items-center gap-2">
            <span className="w-6 h-6 rounded bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">⚠</span>
            অ্যাকশন ফিড
            <span className="ml-2 text-xs font-mono px-2 py-0.5 rounded-full border border-slate-700 text-slate-400">
              {toBn(kpi.mtrPending)}
            </span>
          </h3>

          <div className="mt-4 space-y-2.5">
            {classRows
              .filter((row) => row.count > 0)
              .map((row) => (
                <div
                  key={row.classId}
                  className="flex items-center justify-between rounded-xl border border-slate-800 border-l-4 border-l-amber-500 bg-[#020617] px-4 py-3"
                >
                  <div>
                    <div className="font-medium text-white text-sm">
                      {CLASS_NAMES[row.classId as ClassId]} — {row.mtrPending > 0 ? 'মূল্যায়ন প্রয়োজন' : 'মূল্যায়ন সম্পন্ন'}
                    </div>
                    <div className="text-xs text-slate-500">
                      {row.mtrPending > 0
                        ? 'এখনো শুরু হয়নি এমন শিক্ষার্থী'
                        : 'সব শিক্ষার্থী মূল্যায়িত ✓'}
                    </div>
                  </div>
                  <div className={`font-mono font-black ${row.mtrPending > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                    {toBn(row.mtrPending)}/{toBn(row.count)}
                  </div>
                </div>
              ))}
            {classRows.every((row) => row.count === 0) && (
              <p className="text-sm text-slate-500 py-2">
                এখনও কোনো শিক্ষার্থী যোগ করা হয়নি — তালিকা পেজ থেকে শুরু করুন।
              </p>
            )}
          </div>
        </div>

        {/* Skill gap */}
        <div className="rounded-[1.25rem] border border-cyan-900/30 bg-[#0f172a]/60 backdrop-blur p-4">
          <h3 className="font-bold text-cyan-400">স্কিল-গ্যাপ বিশ্লেষণ</h3>
          {skillGap.every((s) => s.assessed === 0) ? (
            <p className="mt-2 text-sm text-slate-500 leading-relaxed">
              তথ্য এন্ট্রি শুরু হলে এখানে সবচেয়ে দুর্বল দক্ষতা মাত্রাগুলো দেখা যাবে।
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {skillGap.map((s) => (
                <div key={s.label}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-300">{s.label}</span>
                    <span className="font-mono text-xs text-slate-400">
                      {s.pct != null ? `${toBn(s.pct.toFixed(0))}% (সক্ষম ${toBn(s.yes)} / অক্ষম ${toBn(s.no)})` : 'মূল্যায়ন বাকি'}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400"
                      style={{ width: `${s.pct ?? 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Weekly export */}
        <button
          onClick={exportWeeklyBrief}
          className="w-full rounded-xl border border-slate-700 bg-[#0f172a] hover:bg-slate-800 text-slate-300 py-3.5 flex items-center justify-center gap-2 text-sm transition-colors"
        >
          <span>📄</span> সাপ্তাহিক অ্যাকশন ব্রিফ এক্সপোর্ট করুন (CSV)
        </button>

        {/* Data control */}
        <div className="rounded-[1.25rem] border border-cyan-900/30 bg-[#0f172a]/60 backdrop-blur p-4">
          <h3 className="font-bold text-cyan-400">ডেটা নিয়ন্ত্রণ</h3>
          <p className="mt-1 text-sm text-slate-500">এই ব্রাউজারে সংরক্ষিত সকল মূল্যায়ন তথ্য মুছে ফেলুন।</p>
          <button
            onClick={() => void onFactoryReset()}
            className="mt-3 w-full rounded-xl border border-red-900/50 bg-red-950/30 hover:bg-red-950/50 text-red-400 py-3 flex items-center justify-center gap-2 text-sm transition-colors"
          >
            <span>🗑</span> সব তথ্য রিসেট করুন
          </button>
        </div>

        {/* Footer */}
        <p className="text-center font-mono text-[10px] tracking-widest text-slate-600 pb-2">
          বাংলা ফ্লুয়েন্টসি FGRA কার্ড সামারি ভিজ্যুয়ালাইজেশন — ৫টি সাবটাস্ক
        </p>
      </div>

      <style>{`
        .fln-scroll::-webkit-scrollbar { width: 4px; }
        .fln-scroll::-webkit-scrollbar-track { background: #0f172a; }
        .fln-scroll::-webkit-scrollbar-thumb { background: #1e3a4a; border-radius: 9999px; }
        .fln-scroll::-webkit-scrollbar-thumb:hover { background: #0e7490; }
      `}</style>
    </div>
  )
}

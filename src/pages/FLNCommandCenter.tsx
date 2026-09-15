import { useState, useMemo, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/schema'
import { useAuth } from '../contexts/AuthContext'
import { CLASS_NAMES } from '../lib/classes'
import { calculateAverage, calculateResult, lookupGpaAndGrade } from '../lib/calculations'
import { exportCsv, downloadCsv } from '../lib/importCsv'
import { manualFactoryReset } from '../lib/factoryReset'
import type { ClassConfig, Student } from '../types'

// FLN Command Center — dark navy #020617, grid, teal #06b6d4, gold #f59e0b.
// Every number on this screen is computed live from IndexedDB.

const BN_DIGITS = '০১২৩৪৫৬৭৮৯'
function toBn(n: number | string): string {
  return String(n).replace(/\d/g, (d) => BN_DIGITS[parseInt(d, 10)])
}

export default function FLNCommandCenter() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const schoolId = (profile as { school?: { id?: string }; school_id?: string } | null)?.school?.id
    || (profile as { school_id?: string } | null)?.school_id
  const [time, setTime] = useState(new Date())
  const [search, setSearch] = useState('')
  const [filterClass, setFilterClass] = useState<number | 'all'>('all')
  const [surveyClass, setSurveyClass] = useState(1)
  const [surveyRoll, setSurveyRoll] = useState('')
  const [surveyError, setSurveyError] = useState('')
  const [exportBusy, setExportBusy] = useState(false)

  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  const students = useLiveQuery(
    () => (schoolId ? db.students.where('schoolId').equals(schoolId).toArray() : db.students.toArray()),
    [schoolId]
  )
  const classes = useLiveQuery(
    () => (schoolId ? db.classes.where('schoolId').equals(schoolId).toArray() : db.classes.toArray()),
    [schoolId]
  )
  const scale = useLiveQuery(
    () => (schoolId ? db.gradingScale.where('schoolId').equals(schoolId).toArray() : db.gradingScale.toArray()),
    [schoolId]
  )
  const school = useLiveQuery(() => db.school.get('school'))

  const classMap = useMemo(() => {
    const m = new Map<number, ClassConfig>()
    for (const c of classes ?? []) m.set(c.id, c)
    return m
  }, [classes])

  // Per-student assessment state, derived live (no hardcoded numbers anywhere).
  const assessed = useMemo(() => {
    const list = students ?? []
    const ready = scale && scale.length > 0
    let achieved = 0
    let atRisk = 0
    let pending = 0
    for (const s of list) {
      const cc = classMap.get(s.classId)
      if (!cc || !ready) {
        pending++
        continue
      }
      const result = calculateResult(s, cc, scale)
      if (result === 'Incomplete') {
        pending++
        continue
      }
      const avg = calculateAverage(s, cc)
      if (avg >= 80) achieved++
      if (avg < 50) atRisk++
    }
    return { achieved, atRisk, pending }
  }, [students, classMap, scale])

  const totalStudents = students?.length ?? 0
  const overallPct = useMemo(() => {
    const list = students ?? []
    if (list.length === 0 || !scale || scale.length === 0) return null
    let sum = 0
    let n = 0
    for (const s of list) {
      const cc = classMap.get(s.classId)
      if (!cc) continue
      sum += calculateAverage(s, cc)
      n++
    }
    return n ? sum / n : null
  }, [students, classMap, scale])
  const overallGrade = overallPct != null && scale && scale.length > 0
    ? lookupGpaAndGrade(overallPct, scale)
    : null

  const filteredStudents = useMemo(() => {
    let list: Student[] = students ?? []
    if (filterClass !== 'all') {
      list = list.filter((s) => s.classId === filterClass)
    }
    if (search.trim()) {
      // NFC on both sides: stored names are largely NFD (xlsx source) while
      // typed queries are usually NFC — canonicalize so matches aren't missed.
      const q = search.normalize('NFC').toLowerCase()
      list = list.filter((s) => s.name.normalize('NFC').toLowerCase().includes(q) || String(s.roll).includes(q))
    }
    return [...list].sort((a, b) => a.classId - b.classId || (a.roll || 0) - (b.roll || 0))
  }, [students, filterClass, search])

  const countInClass = (classId: number) => (students ?? []).filter((s) => s.classId === classId).length

  // Only classes with enrolled students belong in the active operational view (classes 1-5 for primary school)
  const activeClasses = useMemo(() => {
    const list = (classes ?? []).filter((c) => countInClass(c.id) > 0)
    return list.length > 0 ? list : (classes ?? [])
  }, [classes, students])

  // Action feed: per-class "মূল্যায়ন বাকি" counts for active classes (suppresses empty 0/0 rows)
  const actionFeed = useMemo(() => {
    return (classes ?? [])
      .map((c) => {
        const list = (students ?? []).filter((s) => s.classId === c.id)
        let pending = 0
        if (scale && scale.length > 0) {
          for (const s of list) {
            if (calculateResult(s, c, scale) === 'Incomplete') pending++
          }
        } else {
          pending = list.length
        }
        return { id: c.id, name: c.name, total: list.length, pending }
      })
      .filter((a) => a.total > 0)
  }, [classes, students, scale])

  const totalPendingInActionFeed = useMemo(() => {
    return actionFeed.reduce((sum, a) => sum + a.pending, 0)
  }, [actionFeed])

  const weakestSkills = useMemo(() => {
    // Subject-wise average across the school — the lowest ones surface here.
    if (!scale || scale.length === 0) return []
    const sums = new Map<string, { sum: number; n: number }>()
    for (const s of students ?? []) {
      const cc = classMap.get(s.classId)
      if (!cc) continue
      for (const subj of cc.subjects) {
        if (subj.fullMarks <= 0) continue
        const m = s.marks?.[subj.name]
        if (m == null) continue
        const e = sums.get(subj.name) ?? { sum: 0, n: 0 }
        e.sum += (m / subj.fullMarks) * 100
        e.n++
        sums.set(subj.name, e)
      }
    }
    return [...sums.entries()]
      .map(([name, e]) => ({ name, avg: e.n ? e.sum / e.n : 0, n: e.n }))
      .filter((x) => x.n > 0)
      .sort((a, b) => a.avg - b.avg)
      .slice(0, 4)
  }, [students, classMap, scale])

  function openSurveyProfile() {
    setSurveyError('')
    const roll = Number(surveyRoll)
    if (!Number.isInteger(roll) || roll < 1) {
      setSurveyError('সঠিক রোল নম্বর দিন')
      return
    }
    const found = (students ?? []).find((s) => s.classId === surveyClass && s.roll === roll)
    if (!found) {
      setSurveyError(`ক্লাস ${CLASS_NAMES[surveyClass] ?? surveyClass}-এ রোল ${roll} পাওয়া যায়নি`)
      return
    }
    navigate(`/app/report-card?classId=${found.classId}&studentId=${encodeURIComponent(found.id)}`)
  }

  async function handleExport() {
    setExportBusy(true)
    try {
      const csv = await exportCsv()
      downloadCsv(csv, `fln-action-brief-${new Date().toISOString().slice(0, 10)}.csv`)
    } catch {
      setSurveyError('এক্সপোর্ট করার মতো কোনো শিক্ষার্থী নেই')
      setTimeout(() => setSurveyError(''), 3000)
    } finally {
      setExportBusy(false)
    }
  }

  async function handleReset() {
    if (!window.confirm('সব তথ্য মুছে ফেলবেন? এই কাজটি ফিরিয়ে আনা যাবে না।')) return
    const typed = window.prompt('নিশ্চিত করতে RESET লিখুন')
    if (typed !== 'RESET') return
    await manualFactoryReset()
  }

  const timeStr = time.toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
  const bnTime = toBn(timeStr)

  return (
    <div className="min-h-screen bg-[#020617] text-slate-100 relative overflow-hidden selection:bg-cyan-500/30">
      {/* FLN Grid Background — subtle teal grid */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute inset-0 bg-[#020617]" />
        <div
          className="absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage: `linear-gradient(rgba(6,182,214,0.3) 1px, transparent 1px), linear-gradient(90deg, rgba(6,182,214,0.3) 1px, transparent 1px)`,
            backgroundSize: '32px 32px',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#020617]/80" />
      </div>

      {/* Header (mobile only — desktop uses sidebar + hero) */}
      <header className="relative border-b border-cyan-900/30 bg-[#020617]/80 backdrop-blur-xl sticky top-0 z-20 md:hidden">
        <div className="max-w-6xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 font-bold">
              বে
            </div>
            <h1 className="text-center font-mono text-sm md:text-base tracking-[0.14em] font-bold text-white truncate">
              {school?.name || 'FLN COMMAND CENTER'}
            </h1>
            <div
              className="w-8 h-8 rounded-full border border-emerald-500/40 bg-emerald-500/10 flex items-center justify-center"
              title="System online"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            </div>
          </div>
        </div>
      </header>

      <div className="relative max-w-6xl mx-auto px-4 py-6 space-y-5">
        {/* Hero */}
        <div className="text-center py-6">
          <p className="font-mono text-xs tracking-[0.2em] text-slate-400">
            {(school?.name || 'BEJKHONDA SCHOOL').toUpperCase()}
          </p>
          <h2 className="mt-2 text-3xl md:text-4xl font-black tracking-[0.08em] text-white">FLN COMMAND CENTER</h2>
          <p className="mt-1 text-sm md:text-base font-medium text-cyan-400">মৌলিক সাক্ষরতা ও সংখ্যাজ্ঞান নিয়ন্ত্রণ কেন্দ্র</p>
          <div className="mt-4 inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 font-mono text-xs tracking-widest">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.6)] animate-pulse" />
            SYSTEM ONLINE
          </div>
          <div className="mt-4 font-mono text-2xl md:text-3xl tracking-[0.18em] text-cyan-300 font-light">{bnTime}</div>
          <p className="mt-1 font-mono text-xs tracking-widest text-slate-500">
            শিক্ষাবর্ষ {toBn(school?.academicYear || new Date().getFullYear())}
          </p>
        </div>

        {/* Main Gauge Card */}
        <div className="relative rounded-[1.5rem] border border-cyan-900/40 bg-[#0f172a]/80 backdrop-blur overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-cyan-500/[0.03] to-transparent pointer-events-none" />
          <div className="relative p-6 md:p-8 flex flex-col items-center">
            {/* Gauge — live school-wide average */}
            <div className="relative w-48 h-48 md:w-56 md:h-56">
              <div className="absolute inset-0 rounded-full border-[12px] border-slate-800" />
              {overallPct != null && (
                <div
                  className="absolute inset-0 rounded-full border-[12px] border-transparent border-t-cyan-500"
                  style={{ transform: `rotate(${(overallPct / 100) * 360}deg)`, clipPath: 'inset(0 0 50% 0)' }}
                />
              )}
              <div className="absolute inset-4 rounded-full bg-[#0b1220] border border-slate-800 flex flex-col items-center justify-center">
                {overallPct != null ? (
                  <>
                    <span className="text-3xl font-mono font-bold text-cyan-300">{overallPct.toFixed(1)}%</span>
                    <span className="text-xs font-mono text-slate-500 mt-1">সার্বিক গড়{overallGrade ? ` · ${overallGrade.grade}` : ''}</span>
                  </>
                ) : (
                  <span className="text-3xl font-mono text-slate-600">—</span>
                )}
              </div>
            </div>

            {/* Stats row — unified 5-stat HUD */}
            <div className="mt-8 grid grid-cols-2 sm:grid-cols-5 gap-3 w-full max-w-3xl">
              <div className="rounded-xl border border-slate-800/80 bg-[#020617]/70 p-3.5 text-center hover:border-slate-700 transition-colors">
                <div className="text-xl md:text-2xl font-black font-mono text-white">{toBn(totalStudents)}</div>
                <div className="text-[11px] font-medium text-slate-400 mt-1">মোট শিক্ষার্থী</div>
              </div>
              <div className="rounded-xl border border-slate-800/80 bg-[#020617]/70 p-3.5 text-center hover:border-cyan-900/50 transition-colors">
                <div className="text-xl md:text-2xl font-black font-mono text-cyan-400">{toBn(activeClasses.length)}</div>
                <div className="text-[11px] font-medium text-slate-400 mt-1">সক্রিয় শ্রেণি</div>
              </div>
              <div className="rounded-xl border border-emerald-950/60 border-t-2 border-t-emerald-500 bg-[#020617]/70 p-3.5 text-center shadow-[0_4px_20px_rgba(16,185,129,0.05)] hover:border-emerald-900/50 transition-colors">
                <div className="text-xl md:text-2xl font-black font-mono text-emerald-400">{toBn(assessed.achieved)}</div>
                <div className="text-[11px] font-medium text-slate-400 mt-1">অর্জিত (৮০%+)</div>
              </div>
              <div className="rounded-xl border border-red-950/60 border-t-2 border-t-red-500 bg-[#020617]/70 p-3.5 text-center shadow-[0_4px_20px_rgba(239,68,68,0.05)] hover:border-red-900/50 transition-colors">
                <div className="text-xl md:text-2xl font-black font-mono text-red-400">{toBn(assessed.atRisk)}</div>
                <div className="text-[11px] font-medium text-slate-400 mt-1">ঝুঁকিপূর্ণ (&lt;৫০%)</div>
              </div>
              <div className="rounded-xl border border-amber-950/60 border-t-2 border-t-amber-500 bg-[#020617]/70 p-3.5 text-center shadow-[0_4px_20px_rgba(245,158,11,0.05)] col-span-2 sm:col-span-1 hover:border-amber-900/50 transition-colors">
                <div className="text-xl md:text-2xl font-black font-mono text-amber-400">{toBn(assessed.pending)}</div>
                <div className="text-[11px] font-medium text-slate-400 mt-1">মূল্যায়ন বাকি</div>
              </div>
            </div>
          </div>
        </div>

        {/* Baseline Survey — opens a real student profile */}
        <div className="rounded-[1.25rem] border border-cyan-900/40 bg-[#0f172a]/90 backdrop-blur p-4 md:p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-cyan-400 flex items-center gap-2">
              <span>🔍</span> বেইজলাইন সার্ভে
            </h3>
            <span className="text-xs font-mono px-2.5 py-1 rounded-full border border-slate-700 text-slate-400">যেকোনো শ্রেণি · যেকোনো সময়</span>
          </div>

          <div className="grid md:grid-cols-3 gap-3">
            <label className="block">
              <span className="text-xs font-mono tracking-widest text-slate-400">শ্রেণি নির্বাচন করুন</span>
              <div className="mt-1.5 relative">
                <select
                  value={surveyClass}
                  onChange={(e) => setSurveyClass(Number(e.target.value))}
                  className="w-full appearance-none rounded-xl border border-slate-700 bg-[#020617] px-4 py-3 pr-10 text-sm text-white focus:border-cyan-500 focus:outline-none"
                >
                  {(classes ?? []).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500">▼</span>
              </div>
            </label>
            <label className="block">
              <span className="text-xs font-mono tracking-widest text-slate-400">রোল নম্বর</span>
              <input
                value={surveyRoll}
                onChange={(e) => setSurveyRoll(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') openSurveyProfile() }}
                inputMode="numeric"
                placeholder="যেমন: ৭"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-[#020617] px-4 py-3 text-sm text-white placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
              />
            </label>
            <div className="flex items-end">
              <button
                onClick={openSurveyProfile}
                className="w-full rounded-xl bg-gradient-to-r from-cyan-600 to-cyan-500 hover:from-cyan-500 hover:to-cyan-400 text-white font-medium py-3 text-sm transition-colors"
              >
                শিক্ষার্থীর প্রোফাইল খুলুন →
              </button>
            </div>
          </div>
          {surveyError && (
            <p className="mt-3 text-sm text-red-400" role="alert">{surveyError}</p>
          )}
        </div>

        {/* Filter Bar — working class filter */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            onClick={() => setFilterClass('all')}
            className={`px-5 py-2.5 rounded-xl font-medium text-sm shrink-0 transition-all ${
              filterClass === 'all'
                ? 'bg-cyan-500 text-white shadow-[0_0_15px_rgba(6,182,214,0.3)]'
                : 'border border-slate-800 bg-[#0f172a] text-slate-400 hover:border-slate-700'
            }`}
          >
            সকল শ্রেণি
            <br />
            <span className="font-mono text-xs">{toBn(totalStudents)} জন</span>
          </button>
          {(activeClasses ?? []).map((c) => (
            <button
              key={c.id}
              onClick={() => setFilterClass(filterClass === c.id ? 'all' : c.id)}
              className={`px-4 py-2.5 rounded-xl text-sm shrink-0 transition-all ${
                filterClass === c.id
                  ? 'bg-cyan-500 text-white shadow-[0_0_15px_rgba(6,182,214,0.3)]'
                  : 'border border-slate-800 bg-[#0f172a] text-slate-400 hover:border-slate-700'
              }`}
            >
              <div className="font-medium">{c.name}</div>
              <div className="font-mono text-xs">{toBn(countInClass(c.id))} জন</div>
            </button>
          ))}
        </div>

        {/* Student Grid */}
        <div className="rounded-[1.25rem] border border-cyan-900/30 bg-[#0f172a]/60 backdrop-blur overflow-hidden">
          <div className="p-4 border-b border-slate-800/50 flex flex-wrap gap-3 items-center justify-between">
            <h3 className="font-bold text-cyan-400">শিক্ষার্থী গ্রিড</h3>
            <span className="text-xs font-mono px-2.5 py-1 rounded-full border border-slate-700 text-slate-400">
              {filterClass === 'all' ? 'সকল শ্রেণি' : (CLASS_NAMES[filterClass] ?? `ক্লাস ${filterClass}`)} · {toBn(filteredStudents.length)} জন
            </span>
          </div>

          <div className="p-4 space-y-3">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="নাম বা রোল দিয়ে খুঁজুন..."
              aria-label="শিক্ষার্থী খুঁজুন"
              className="w-full rounded-xl border border-slate-700 bg-[#020617] px-4 py-3 text-sm text-white placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none"
            />

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 max-h-[480px] overflow-y-auto pr-1 custom-scrollbar">
              {filteredStudents.slice(0, 24).map((s) => (
                <button
                  key={s.id}
                  onClick={() => navigate(`/app/report-card?classId=${s.classId}&studentId=${encodeURIComponent(s.id)}`)}
                  className="rounded-xl border border-cyan-900/30 bg-[#0b1220] p-3 text-center hover:border-cyan-800/50 hover:bg-[#0f172a] transition-colors group"
                >
                  <div className="w-12 h-12 rounded-full bg-[#020617] border border-slate-800 flex items-center justify-center mx-auto text-base font-bold text-cyan-400 group-hover:border-cyan-900/50 transition-colors">
                    {s.name.charAt(0)}
                  </div>
                  <div className="mt-2.5 font-medium text-white text-xs truncate">{s.name}</div>
                  <div className="mt-1 text-[11px] font-mono text-slate-500">
                    {CLASS_NAMES[s.classId] || `ক্লাস ${s.classId}`} · রোল {toBn(s.roll)}
                  </div>
                </button>
              ))}
              {filteredStudents.length === 0 && (
                <div className="col-span-full py-12 text-center text-sm text-slate-500">
                  {totalStudents === 0 ? 'এখনও কোনো শিক্ষার্থী নেই — তালিকা থেকে যোগ করুন' : 'কোনো শিক্ষার্থী পাওয়া যায়নি'}
                </div>
              )}
            </div>
            {filteredStudents.length > 24 && (
              <button
                onClick={() => navigate('/app/search')}
                className="w-full py-2 text-sm text-cyan-400 hover:text-cyan-300 transition-colors font-medium"
              >
                আরও {toBn(filteredStudents.length - 24)} জন দেখুন →
              </button>
            )}
          </div>
        </div>

        {/* Action Feed */}
        <div className="rounded-[1.25rem] border border-amber-900/30 bg-[#0f172a]/80 backdrop-blur p-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-amber-400 flex items-center gap-2">
              <span className="w-6 h-6 rounded bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 text-xs">⚠</span>
              অ্যাকশন ফিড
              <span className="text-xs font-mono px-2 py-0.5 rounded-full border border-amber-500/40 bg-amber-500/10 text-amber-400 font-bold">
                {toBn(totalPendingInActionFeed)} টি বাকি
              </span>
            </h3>
            {totalPendingInActionFeed === 0 && (
              <span className="text-xs font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 rounded-full">
                সকল শ্রেণির মূল্যায়ন সম্পন্ন ✓
              </span>
            )}
          </div>

          <div className="mt-4 space-y-2.5">
            {actionFeed.map((a) => (
              <button
                key={a.id}
                onClick={() => navigate(`/app/roster?classId=${a.id}`)}
                className={`w-full text-left flex items-center justify-between rounded-xl border px-4 py-3 transition-colors ${
                  a.pending > 0
                    ? 'border-slate-800 border-l-4 border-l-amber-500 bg-[#020617] hover:border-slate-700'
                    : 'border-slate-800/80 border-l-4 border-l-emerald-500 bg-[#020617]/60 hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="font-medium text-white text-sm flex items-center gap-2">
                    {a.name} — {a.pending > 0 ? 'মূল্যায়ন প্রয়োজন' : 'মূল্যায়ন সম্পন্ন'}
                    {a.pending === 0 && (
                      <span className="text-[11px] text-emerald-400 font-mono font-normal">✓</span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    {a.pending > 0 ? 'এখনো শুরু হয়নি এমন শিক্ষার্থী' : 'সব শিক্ষার্থীর মার্ক এন্ট্রি হয়েছে'}
                  </div>
                </div>
                <div className={`font-mono font-black ${a.pending > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                  {toBn(a.pending)}/{toBn(a.total)}
                </div>
              </button>
            ))}
            {actionFeed.length === 0 && (
              <p className="text-sm text-slate-500">কোনো সক্রিয় শ্রেণি নেই</p>
            )}
          </div>
        </div>

        {/* Skill Gap — live weakest subjects */}
        <div className="rounded-[1.25rem] border border-cyan-900/30 bg-[#0f172a]/60 backdrop-blur p-4">
          <h3 className="font-bold text-cyan-400">স্কিল-গ্যাপ বিশ্লেষণ</h3>
          {weakestSkills.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500 leading-relaxed">তথ্য এন্ট্রি শুরু হলে এখানে সবচেয়ে দুর্বল দক্ষতা মাত্রাগুলো দেখা যাবে।</p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {weakestSkills.map((w) => (
                <div key={w.name}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-300">{w.name}</span>
                    <span className="font-mono text-cyan-300">{w.avg.toFixed(1)}%</span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-500 to-cyan-500"
                      style={{ width: `${Math.min(100, Math.max(0, w.avg))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Weekly Export */}
        <button
          onClick={handleExport}
          disabled={exportBusy}
          className="w-full rounded-xl border border-slate-700 bg-[#0f172a] hover:bg-slate-800 disabled:opacity-50 text-slate-300 py-3.5 flex items-center justify-center gap-2 text-sm transition-colors"
        >
          <span>📄</span> {exportBusy ? 'এক্সপোর্ট হচ্ছে…' : 'সাপ্তাহিক অ্যাকশন ব্রিফ এক্সপোর্ট করুন (CSV)'}
        </button>

        {/* Data Control */}
        <div className="rounded-[1.25rem] border border-cyan-900/30 bg-[#0f172a]/60 backdrop-blur p-4">
          <h3 className="font-bold text-cyan-400">ডেটা নিয়ন্ত্রণ</h3>
          <p className="mt-1 text-sm text-slate-500">এই ব্রাউজারে সংরক্ষিত সকল মূল্যায়ন তথ্য মুছে ফেলুন।</p>
          <button
            onClick={handleReset}
            className="mt-3 w-full rounded-xl border border-red-900/50 bg-red-950/30 hover:bg-red-950/50 text-red-400 py-3 flex items-center justify-center gap-2 text-sm transition-colors"
          >
            <span>🗑</span> সব তথ্য রিসেট করুন
          </button>
        </div>

        {/* Footer */}
        <p className="text-center font-mono text-[10px] tracking-widest text-slate-600 py-2">
          ১০০% অফলাইন · সব ডেটা এই ব্রাউজারে · INDEXEDDB
        </p>
      </div>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: #0f172a; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #1e3a4a; border-radius: 9999px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #0e7490; }
      `}</style>
    </div>
  )
}

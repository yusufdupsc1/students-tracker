import { useState, useEffect } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/schema'
import { useAuth } from '../contexts/AuthContext'
import { useDebouncedCallback } from '../hooks/useDebouncedCallback'
import type { School, ClassConfig, GradingScaleRow, SubjectSlot } from '../types'
import { DarkModeToggle } from '../components/DarkModeToggle'
import { stampSchoolId, SCHOOL_ID } from '../lib/schoolScope'
import { manualFactoryReset } from '../lib/factoryReset'
import { downloadBackup } from '../lib/backup'
import { generateId as uid } from '../lib/localAuth'
import { TrashIcon, CheckIcon, ShieldCheckIcon } from '../components/Icons'

type ScaleRowLocal = GradingScaleRow & { _uid: string }


function AddNewClassForm({ classes }: { classes: ClassConfig[] }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const nextId = classes.length ? Math.max(...classes.map(c => c.id)) + 1 : 1
  async function onAdd() {
    const trimmed = name.trim()
    if (!trimmed) {
      alert('ক্লাসের নাম দিন')
      return
    }
    if (classes.some(c => c.name.toLowerCase() === trimmed.toLowerCase())) {
      alert('এই নামে ক্লাস ইতিমধ্যে আছে')
      return
    }
    setBusy(true)
    try {
      const newClass: ClassConfig = {
        id: nextId,
        name: trimmed,
        subjects: [
          { id: uid(), name: 'বাংলা', fullMarks: 100 },
          { id: uid(), name: 'English', fullMarks: 100 },
          { id: uid(), name: 'গণিত', fullMarks: 100 },
        ],
        schoolId: SCHOOL_ID,
      }
      await db.classes.put(newClass)
      setName('')
    } catch (e) {
      alert('যোগ করতে সমস্যা')
    } finally {
      setBusy(false)
    }
  }
  async function onDelete(id: number) {
    const cls = classes.find(c => c.id === id)
    if (!cls) return
    // Never orphan students: refuse while the class still has a roster.
    const rosterCount = await db.students.where('classId').equals(id).count()
    if (rosterCount > 0) {
      alert(`ক্লাস ${cls.name}-এ ${rosterCount} জন শিক্ষার্থী আছে — আগে তাদের অন্য ক্লাসে সরান বা মুছুন, তারপর ক্লাস মুছুন।`)
      return
    }
    if (!window.confirm(`ক্লাস ${cls.name} (${id}) মুছবেন?`)) return
    await db.transaction('rw', db.classes, db.mtrRecords, async () => {
      await db.classes.delete(id)
      await db.mtrRecords.where('classId').equals(id).delete()
    })
  }
  return (
    <div>
      <div className="flex gap-2">
        <input
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder={`নতুন ক্লাস নাম (উদা: ত্রয়োদশ, প্লে, ${nextId})`}
          className="glass-input flex-1"
          aria-label="নতুন ক্লাসের নাম"
        />
        <button onClick={onAdd} disabled={busy} className="btn-primary whitespace-nowrap">
          {busy ? '...' : `+ ক্লাস ${nextId}`}
        </button>
      </div>
      {classes.length > 12 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {classes.filter(c => c.id > 12).map(c => (
            <span key={c.id} className="inline-flex items-center gap-2 rounded-full border border-bd-green-300 bg-white px-3 py-1.5 text-xs font-medium">
              {c.name} ({c.id})
              <button onClick={() => onDelete(c.id)} className="text-bd-red-600 hover:text-bd-red-800" aria-label={`ক্লাস ${c.name} মুছুন`}>×</button>
            </span>
          ))}
        </div>
      )}
      <p className="mt-2 text-xs text-slate-700 font-medium">১-১২ ডিফল্ট, এর বাইরে যেকোনো নামে ক্লাস যোগ করা যায় — Roster/Report/Import সবখানে দেখা যাবে।</p>
    </div>
  )
}


function Field({
  label,
  value,
  onChange,
  type = 'text'
}: {
  label: string
  value: string
  onChange: (v: string) => void
  type?: string
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-gray-600">{label}</span>
      <input
        type={type}
        className="glass-input mt-1.5"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}

export default function Settings() {
  const { profile } = useAuth()
  const schoolId = (profile as any)?.school?.id || (profile as any)?.school_id
  const [savedAt, setSavedAt] = useState(0)

  // --- School (single row) — 100% local IndexedDB, no Supabase ---
  const schoolLive = useLiveQuery(() => db.school.get('school'))
  const [school, setSchool] = useState<School | null>(null)
  useEffect(() => {
    if (schoolLive && !school) setSchool(schoolLive)
  }, [schoolLive, school])

  const saveSchool = useDebouncedCallback((s: School) => {
    void db.school.put(s)
    setSavedAt(Date.now())
    // Also keep per-user school copy in sync (for multi-school local)
    if (schoolId && s.id !== schoolId) {
      // If user has separate schoolId, keep that one too
      void db.school.put({ ...s, id: schoolId }).catch(() => {})
    }
  }, 600)
  const onSchool = (patch: Partial<School>) => {
    if (!school) return
    const next = { ...school, ...patch }
    setSchool(next)
    saveSchool(next)
  }

  // --- Grading scale (table keyed by minPercent) ---
  const scaleLive = useLiveQuery(
    () => schoolId ? db.gradingScale.where('schoolId').equals(schoolId).toArray() : db.gradingScale.toArray(),
    [schoolId]
  )
  const [scale, setScale] = useState<ScaleRowLocal[]>([])
  useEffect(() => {
    if (scaleLive && scale.length === 0) {
      setScale(scaleLive.map((r) => ({ ...r, _uid: uid() })))
    }
  }, [scaleLive, scale.length])

  const saveScale = useDebouncedCallback((rows: ScaleRowLocal[]) => {
    const clean = rows.map(({ _uid, ...r }) => r)
    void db.transaction('rw', db.gradingScale, async () => {
      await db.gradingScale.clear()
      await db.gradingScale.bulkPut(stampSchoolId(clean))
    })
    setSavedAt(Date.now())
  }, 600)

  const scaleDuplicate = (() => {
    const seen = new Set<number>()
    let dup = false
    for (const r of scale) {
      if (seen.has(r.minPercent)) dup = true
      seen.add(r.minPercent)
    }
    return dup
  })()
  // NOTE: update/remove handlers must validate the NEXT rows, not this
  // render's `scaleValid` — reading the current render's value is a stale
  // closure that either blocks saving a just-fixed scale or saves a
  // just-broken one.
  function rowsValid(rows: ScaleRowLocal[]): boolean {
    if (rows.length === 0) return false
    const seen = new Set<number>()
    for (const r of rows) {
      if (seen.has(r.minPercent)) return false
      seen.add(r.minPercent)
      if (
        r.minPercent < 0 ||
        r.minPercent > 100 ||
        Number.isNaN(r.minPercent) ||
        Number.isNaN(r.gpa) ||
        r.grade.trim() === ''
      ) {
        return false
      }
    }
    return true
  }
  const scaleValid = rowsValid(scale)

  const updateScaleRow = (u: string, patch: Partial<ScaleRowLocal>) => {
    const next = scale.map((r) => (r._uid === u ? { ...r, ...patch } : r))
    setScale(next)
    if (rowsValid(next)) saveScale(next)
  }
  const addScaleRow = () => {
    // Pick a minPercent that doesn't collide with an existing row.
    const used = new Set(scale.map((r) => r.minPercent))
    let minPercent = 100
    while (used.has(minPercent) && minPercent > 0) minPercent--
    const next = [...scale, { _uid: uid(), minPercent, gpa: 0, grade: 'N', remark: '' }]
    setScale(next)
  }
  const removeScaleRow = (u: string) => {
    const next = scale.filter((r) => r._uid !== u)
    setScale(next)
    if (rowsValid(next)) saveScale(next)
  }

  // --- Per-class subject configuration ---
  const classesLive = useLiveQuery(
    () => schoolId ? db.classes.where('schoolId').equals(schoolId).toArray() : db.classes.toArray(),
    [schoolId]
  )
  const [classes, setClasses] = useState<ClassConfig[]>([])
  useEffect(() => {
    if (classesLive && classes.length === 0) setClasses(classesLive)
  }, [classesLive, classes.length])

  const saveClasses = useDebouncedCallback((all: ClassConfig[]) => {
    void db.classes.bulkPut(all)
    setSavedAt(Date.now())
  }, 600)

  const updateClass = (classId: number, subjects: SubjectSlot[]) => {
    const next = classes.map((c) => (c.id === classId ? { ...c, subjects } : c))
    setClasses(next)
    saveClasses(next)
  }
  const updateSubject = (classId: number, subjId: string, patch: Partial<SubjectSlot>) => {
    const cls = classes.find((c) => c.id === classId)
    if (!cls) return
    updateClass(
      classId,
      cls.subjects.map((s) => (s.id === subjId ? { ...s, ...patch } : s))
    )
  }
  const addSubject = (classId: number) => {
    const cls = classes.find((c) => c.id === classId)
    if (!cls || cls.subjects.length >= 8) return
    updateClass(classId, [...cls.subjects, { id: uid(), name: '', fullMarks: 0 }])
  }
  const removeSubject = (classId: number, subjId: string) => {
    const cls = classes.find((c) => c.id === classId)
    if (!cls) return
    updateClass(
      classId,
      cls.subjects.filter((s) => s.id !== subjId)
    )
  }

  // --- "saved" indicator ---
  const showSaved = Date.now() - savedAt < 1500
  useEffect(() => {
    if (!savedAt) return
    const t = setTimeout(() => setSavedAt(0), 1500)
    return () => clearTimeout(t)
  }, [savedAt])

  const scaleSorted = [...scale].sort((a, b) => b.minPercent - a.minPercent)

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-heading font-bold text-bd-green-900 tracking-tight">সেটিংস</h1>

      {/* School info — extended for goal: complete school profile */}
      <section className="glass-card p-6">
        <h2 className="text-lg font-heading font-semibold mb-4 text-bd-green-900">স্কুলের তথ্য — প্রোফাইল</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="স্কুলের নাম" value={school?.name ?? ''} onChange={(v) => onSchool({ name: v })} />
          <Field label="প্রধান শিক্ষক" value={(school as any)?.principalName ?? ''} onChange={(v) => onSchool({ principalName: v } as any)} />
          <Field label="গ্রাম" value={school?.village ?? ''} onChange={(v) => onSchool({ village: v })} />
          <Field label="ডাকঘর" value={school?.postOffice ?? ''} onChange={(v) => onSchool({ postOffice: v })} />
          <Field label="উপজেলা" value={school?.upazila ?? ''} onChange={(v) => onSchool({ upazila: v })} />
          <Field label="জেলা" value={school?.district ?? ''} onChange={(v) => onSchool({ district: v })} />
          <Field label="EIIN" value={(school as any)?.eiin ?? ''} onChange={(v) => onSchool({ eiin: v } as any)} />
          <Field label="স্থাপিত" value={(school as any)?.establishedYear ?? ''} onChange={(v) => onSchool({ establishedYear: v } as any)} />
          <Field label="ফোন" value={(school as any)?.phone ?? ''} onChange={(v) => onSchool({ phone: v } as any)} />
          <Field label="ইমেইল" value={(school as any)?.email ?? ''} onChange={(v) => onSchool({ email: v } as any)} />
          <Field label="শিক্ষাবর্ষ" value={(school as any)?.academicYear ?? ''} onChange={(v) => onSchool({ academicYear: v } as any)} />
          <Field label="সেশন" value={(school as any)?.session ?? ''} onChange={(v) => onSchool({ session: v } as any)} />
        </div>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-sm font-medium text-gray-600">পরীক্ষা টার্ম (কমা দিয়ে আলাদা)</span>
            <input className="glass-input mt-1.5" value={((school as any)?.examTerms ?? []).join(', ')} onChange={(e) => onSchool({ examTerms: e.target.value.split(',').map(s=>s.trim()).filter(Boolean) } as any)} placeholder="প্রান্তিক-১, প্রান্তিক-২, বার্ষিক" />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-gray-600">শাখা (কমা দিয়ে)</span>
            <input className="glass-input mt-1.5" value={((school as any)?.sections ?? []).join(', ')} onChange={(e) => onSchool({ sections: e.target.value.split(',').map(s=>s.trim()).filter(Boolean) } as any)} placeholder="ক, খ, গ" />
          </label>
        </div>
        <p className="mt-4 text-xs text-slate-700 font-medium">পরিবর্তন স্বয়ংক্রিয়ভাবে লোকাল ডেটাবেসে সংরক্ষিত — সব ফর্মে (Add Student, Report) প্রতিফলিত হয়।</p>
      </section>

      {/* Grading scale */}
      <section className="glass-card p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-heading font-semibold text-bd-green-900">গ্রেড স্কেল</h2>
          <button
            className="btn-primary"
            onClick={addScaleRow}
          >
            + সারি যোগ করুন
          </button>
        </div>
        <div
          tabIndex={0}
          role="region"
          aria-label="গ্রেড স্কেল কনফিগারেশন টেবিল"
          className="overflow-x-auto rounded-xl border border-bd-green-100 focus-visible:outline-2 focus-visible:outline-emerald-700"
        >
          <table className="w-full text-left border-collapse">
            <caption className="sr-only">গ্রেড স্কেল ও শতাংশ হার</caption>
            <thead>
              <tr className="text-sm text-bd-green-800 bg-bd-green-50/50">
                <th className="py-3 pr-3 font-semibold">ন্যূনতম %</th>
                <th className="py-3 pr-3 font-semibold">GPA</th>
                <th className="py-3 pr-3 font-semibold">গ্রেড</th>
                <th className="py-3"></th>
              </tr>
            </thead>
            <tbody>
              {scaleSorted.map((r) => (
                <tr key={r._uid} className="border-t border-bd-green-100">
                  <td className="py-2.5 pr-3">
                    <input
                      type="number"
                      className="glass-input w-24"
                      value={r.minPercent}
                      onChange={(e) =>
                        updateScaleRow(r._uid, { minPercent: Number(e.target.value) })
                      }
                      aria-label={`ন্যূনতম % (${r.grade || 'গ্রেড'})`}
                    />
                  </td>
                  <td className="py-2.5 pr-3">
                    <input
                      type="number"
                      step="0.01"
                      className="glass-input w-20"
                      value={r.gpa}
                      onChange={(e) => updateScaleRow(r._uid, { gpa: Number(e.target.value) })}
                      aria-label={`GPA (${r.grade || 'গ্রেড'})`}
                    />
                  </td>
                  <td className="py-2.5 pr-3">
                    <input
                      className="glass-input w-20"
                      value={r.grade}
                      onChange={(e) => updateScaleRow(r._uid, { grade: e.target.value })}
                      aria-label={`গ্রেড (ন্যূনতম ${r.minPercent}%)`}
                    />
                  </td>
                  <td className="py-2.5">
                    <button
                      className="text-bd-red-600 text-sm font-medium hover:text-bd-red-800 transition-colors duration-200"
                      onClick={() => removeScaleRow(r._uid)}
                      aria-label={`সারি মুছুন (${r.grade || 'গ্রেড'})`}
                    >
                      মুছুন
                    </button>
                  </td>
                </tr>
              ))}
              {scaleSorted.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-3 text-slate-600 font-medium">
                    কোনো সারি নেই
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {scaleDuplicate && (
          <p className="mt-3 text-sm text-bd-red-700 font-medium">
            ন্যূনতম % এর মান ডুপ্লিকেট হতে পারবে না (রেঞ্জ ওভারল্যাপ)।
          </p>
        )}
        {!scaleValid && !scaleDuplicate && (
          <p className="mt-3 text-sm text-bd-red-700 font-medium">
            {scale.length === 0
              ? 'কমপক্ষে একটি গ্রেড সারি থাকতে হবে।'
              : 'সব সারিতে বৈধ % (০–১০০), GPA ও গ্রেড থাকতে হবে।'}
          </p>
        )}
        <p className="mt-3 text-xs text-slate-700 font-medium">
          এই টেবিলটিই গ্রেডের একমাত্র উৎস (single source of truth) — লোকালেই সংরক্ষিত।
        </p>
      </section>

      {/* Per-class subjects */}
      <section className="space-y-4">
        <h2 className="text-lg font-heading font-semibold text-bd-green-900">ক্লাস অনুযায়ী বিষয় ও পূর্ণমান</h2>
        {classes.map((cls) => (
          <div key={cls.id} className="glass-card p-6">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-heading font-semibold text-bd-green-900">ক্লাস {cls.name}</h3>
              <button
                className="rounded-xl border border-bd-green-700 px-4 py-2 text-bd-green-700 text-sm font-semibold disabled:opacity-40 hover:bg-bd-green-50 transition-all duration-200"
                disabled={cls.subjects.length >= 8}
                onClick={() => addSubject(cls.id)}
              >
                + বিষয় (স্লট {cls.subjects.length}/8)
              </button>
            </div>
            <div
              tabIndex={0}
              role="region"
              aria-label={`ক্লাস ${cls.name} বিষয় ও পূর্ণমান টেবিল`}
              className="overflow-x-auto rounded-xl border border-bd-green-100 focus-visible:outline-2 focus-visible:outline-emerald-700"
            >
              <table className="w-full text-left border-collapse">
                <caption className="sr-only">ক্লাস {cls.name} এর পাঠ্য বিষয় ও পূর্ণমান তালিকা</caption>
                <thead>
                  <tr className="text-sm text-bd-green-800 bg-bd-green-50/50">
                    <th className="py-3 pr-3 font-semibold">বিষয়ের নাম</th>
                    <th className="py-3 pr-3 font-semibold">পূর্ণমান (০ = নিষ্ক্রিয়)</th>
                    <th className="py-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {cls.subjects.map((s, sIdx) => (
                    <tr key={`${cls.id}-${s.id || sIdx}-${s.name}`} className="border-t border-bd-green-100">
                      <td className="py-2.5 pr-3">
                        <input
                          className="glass-input w-full min-w-[160px]"
                          value={s.name}
                          onChange={(e) => updateSubject(cls.id, s.id, { name: e.target.value })}
                          aria-label={`বিষয় (ক্লাস ${cls.name})`}
                        />
                      </td>
                      <td className="py-2.5 pr-3">
                        <input
                          type="number"
                          className="glass-input w-28"
                          value={s.fullMarks}
                          onChange={(e) =>
                            updateSubject(cls.id, s.id, { fullMarks: Number(e.target.value) })
                          }
                          aria-label={`পূর্ণমান (ক্লাস ${cls.name})`}
                        />
                      </td>
                      <td className="py-2.5">
                        <button
                          className="text-bd-red-600 text-sm font-medium hover:text-bd-red-800 transition-colors duration-200"
                          onClick={() => removeSubject(cls.id, s.id)}
                          aria-label={`বিষয় মুছুন (${s.name || 'নতুন বিষয়'})`}
                        >
                          মুছুন
                        </button>
                      </td>
                    </tr>
                  ))}
                  {cls.subjects.length === 0 && (
                    <tr>
                      <td colSpan={3} className="py-3 text-slate-600 font-medium">
                        কোনো সক্রিয় বিষয় নেই
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </section>

      {/* Add New Class — dynamic, aligns with goal: any class beyond 12 */}
      <section className="glass-card p-6 border-2 border-bd-green-200 bg-bd-green-50/30">
        <h2 className="text-lg font-heading font-semibold mb-2 text-bd-green-900">নতুন ক্লাস যোগ করুন</h2>
        <p className="text-sm text-slate-700 font-medium mb-3">যেকোনো নতুন ক্লাস (১৩+, প্লে, নার্সারি, কাস্টম) যোগ করুন — সাথে বিষয় ও পূর্ণমান ঠিক করুন। সব পেজে (Roster, Report, MTR, QR) তাৎক্ষণিক দেখা যাবে।</p>
        <AddNewClassForm classes={classes} />
      </section>

      {/* Other Options — aligning with school goal */}
      <section className="glass-card p-6">
        <h2 className="text-lg font-heading font-semibold mb-3 text-bd-green-900">অন্যান্য অপশন — স্কুল ম্যানেজমেন্ট</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="rounded-xl border border-bd-green-100 p-4 bg-white">
            <div className="font-semibold text-bd-green-800">গ্রুপ (৯-১২)</div>
            <div className="text-xs text-slate-700 font-medium mt-1">Science / Arts / Commerce — Add Student ফর্মে দেখা যাবে</div>
            <input
              className="glass-input mt-2"
              value={((school as any)?.groups ?? []).join(', ')}
              onChange={(e) => onSchool({ groups: e.target.value.split(',').map(s=>s.trim()).filter(Boolean) } as any)}
              placeholder="Science, Arts, Commerce"
              aria-label="গ্রুপ অপশনসমূহ (৯-১২)"
            />
          </div>
          <div className="rounded-xl border border-bd-green-100 p-4 bg-white">
            <div className="font-semibold text-bd-green-800">থিম</div>
            <div className="text-xs text-slate-700 font-medium mt-1">ডার্ক / লাইট — সিস্টেম অনুযায়ী</div>
            <div className="mt-2"><DarkModeToggle /></div>
          </div>
          <div className="rounded-xl border border-bd-green-100 p-4 bg-white">
            <div className="font-semibold text-bd-green-800">লোগো URL</div>
            <div className="text-xs text-slate-700 font-medium mt-1">প্রিন্ট কার্ডে লোগো দেখাতে URL দিন (ঐচ্ছিক)</div>
            <input
              className="glass-input mt-2"
              value={(school as any)?.logoUrl ?? ''}
              onChange={(e) => onSchool({ logoUrl: e.target.value } as any)}
              placeholder="https://..."
              aria-label="স্কুল লোগো URL"
            />
          </div>
        </div>
        <div className="mt-3 text-xs text-slate-700 font-medium">এই অপশনগুলো Add Student, Report Card, MTR, QR — সবখানে প্রযোজ্য।</div>
      </section>

      {/* Device Security & Practical Guidance — Transparent Threat Model */}
      <section className="glass-card p-6 border border-emerald-200 bg-white/90 shadow-soft">
        <div className="flex items-center gap-2.5 mb-3">
          <div className="w-8 h-8 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-800">
            <ShieldCheckIcon size={18} />
          </div>
          <div>
            <h2 className="text-lg font-heading font-bold text-gray-950">ডিভাইস নিরাপত্তা চেকলিস্ট ও বাস্তবতা</h2>
            <p className="text-xs text-slate-700 font-medium">অফলাইন PWA ও লোকাল ডেটা সুরক্ষার বাস্তবায়ন নির্দেশনা</p>
          </div>
        </div>

        <div className="rounded-xl bg-amber-50/80 border border-amber-300 p-4 mb-5 text-xs text-amber-950 leading-relaxed font-medium">
          <p className="font-bold text-sm mb-1 text-amber-900">⚠️ নিরাপত্তা স্থাপত্য ও লোকাল স্টোরেজ বাস্তবতা:</p>
          এই অ্যাপ্লিকেশনটি <b>১০০% অফলাইন-ফার্স্ট</b> এবং সব ডেটা সরাসরি আপনার ডিভাইসের ব্রাউজারে (IndexedDB) সংরক্ষিত থাকে। কোনো কেন্দ্রীয় ক্লাউড সার্ভার নেই। এই অ্যাপের ভেতরের পাসওয়ার্ড/লগইন কেবল সাধারণ অন-স্ক্রিন লক হিসেবে কাজ করে। একই কম্পিউটার বা ডিভাইসে অন্য কোনো ব্যক্তি ব্রাউজার ডেভেলপার টুলস (F12) ব্যবহার করলে স্থানীয় ডেটা পড়তে বা কপি করতে পারেন। তাই <b>কম্পিউটার বা ডিভাইসের অপারেটিং সিস্টেম লেভেলের সুরক্ষাই</b> এই অ্যাপের মূল নিরাপত্তা সীমানা।
        </div>

        <div className="space-y-3">
          <h3 className="text-sm font-bold text-gray-900">প্রাতিষ্ঠানিক নিরাপত্তা চেকলিস্ট (৫টি অপরিহার্য ধাপ):</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-gray-200 bg-gray-50/60">
              <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0 text-[11px]">১</span>
              <div>
                <b className="text-gray-900 block">পৃথক কম্পিউটার/ওএস প্রোফাইল</b>
                <span className="text-slate-700">স্কুলের কাজের জন্য অপারেটিং সিস্টেমে পৃথক শিক্ষক ইউজার অ্যাকাউন্ট ব্যবহার করুন।</span>
              </div>
            </div>
            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-gray-200 bg-gray-50/60">
              <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0 text-[11px]">২</span>
              <div>
                <b className="text-gray-900 block">স্বয়ংক্রিয় স্ক্রিন লক</b>
                <span className="text-slate-700">কম্পিউটার বা ফোন ছেড়ে যাওয়ার সময় ২-৫ মিনিটের স্বয়ংক্রিয় স্ক্রিন লক ও পিন চালু রাখুন।</span>
              </div>
            </div>
            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-gray-200 bg-gray-50/60">
              <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0 text-[11px]">৩</span>
              <div>
                <b className="text-gray-900 block">ফুল ডিস্ক এনক্রিপশন</b>
                <span className="text-slate-700">ল্যাপটপ বা কম্পিউটারে Windows BitLocker, Linux LUKS বা Mac FileVault সক্রিয় রাখুন।</span>
              </div>
            </div>
            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-gray-200 bg-gray-50/60">
              <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0 text-[11px]">৪</span>
              <div>
                <b className="text-gray-900 block">ব্রাউজার ও ওএস আপডেট</b>
                <span className="text-slate-700">ব্রাউজার নিয়মিত আপডেট করুন যাতে ব্রাউজার স্যান্ডবক্স ও নিরাপত্তা প্যাচ কার্যকর থাকে।</span>
              </div>
            </div>
            <div className="flex items-start gap-2.5 p-3 rounded-xl border border-gray-200 bg-gray-50/60 md:col-span-2">
              <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0 text-[11px]">৫</span>
              <div>
                <b className="text-gray-900 block">পাসওয়ার্ড-সুরক্ষিত এনক্রিপ্টেড ব্যাকআপ</b>
                <span className="text-slate-700">প্রতি পরীক্ষার পর 'ইমপোর্ট ও ব্যাকআপ' থেকে শক্তিশালী পাসওয়ার্ড দিয়ে AES-256 এনক্রিপ্ট করা ফাইল ডাউনলোড করে নিরাপদ পেনড্রাইভে সংরক্ষণ করুন।</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Factory Reset — local lite DB */}
      <section className="glass-card p-6 border-2 border-bd-red-200 bg-bd-red-50/30">
        <h2 className="text-lg font-heading font-semibold mb-2 text-bd-red-700">ডেঞ্জার জোন — সব ডেটা রিসেট</h2>
        <p className="text-sm text-slate-700 font-medium mb-4">
          এই বাটন চাপলে <b>IndexedDB + LocalStorage</b> এর সব ডেটা (স্কুল, শিক্ষার্থী, ইউজার, সেশন) মুছে যাবে এবং ব্রাউজার রিফ্রেশ হয়ে আবার <b>নতুন করে সাইন আপ</b> করতে হবে। Vercel এ deploy এর পর নতুন ইউজাররা এখান থেকেই শুরু করবে — কোনো ইমেইল ভেরিফিকেশন লাগে না।
        </p>
        <div className="flex flex-col sm:flex-row gap-3">
          <button
            onClick={() => void downloadBackup()}
            className="rounded-xl border-2 border-bd-green-600 text-bd-green-700 px-6 py-3 text-sm font-bold hover:bg-bd-green-50 transition-colors"
          >
            ⤓ আগে ব্যাকআপ ডাউনলোড করুন (সুপারিশকৃত)
          </button>
          <button
            onClick={async () => {
              const first = window.confirm('সব লোকাল ডেটা মুছে যাবে! নিশ্চিত?')
              if (!first) return
              const second = window.prompt('নিশ্চিত করতে লিখুন: RESET')
              if (second !== 'RESET') {
                alert('বাতিল করা হয়েছে। RESET লিখতে হয়।')
                return
              }
              try {
                await manualFactoryReset()
              } catch (e) {
                console.error(e)
                alert('রিসেট করতে সমস্যা হয়েছে। DevTools → Application → Clear Storage চেষ্টা করুন।')
              }
            }}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-bd-red-600 text-white px-6 py-3 text-sm font-bold hover:bg-bd-red-700 transition-colors shadow-sm"
          >
            <TrashIcon size={16} />
            <span>সব ডেটা মুছে ফেলুন (Factory Reset)</span>
          </button>
        </div>
        <p className="mt-3 text-xs text-slate-700 font-medium">
          টিপস: নতুন ইউজার ইমেইল + পাসওয়ার্ড (৬ অক্ষর) দিয়ে সাইন আপ করবে → তাৎক্ষণিক লগইন → কোনো ইমেইল ভেরিফিকেশন নেই।
        </p>
      </section>

      {/* Saved indicator */}
      {showSaved && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 right-4 z-30 rounded-full bg-bd-green-700 px-5 py-2.5 text-white text-sm font-medium shadow-soft-lg inline-flex items-center gap-1.5"
        >
          <CheckIcon size={14} />
          <span>সংরক্ষিত</span>
        </div>
      )}
    </div>
  )
}

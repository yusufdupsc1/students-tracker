import { useState, useEffect } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/schema'
import { useAuth } from '../contexts/AuthContext'
import type { ClassConfig, TermKey } from '../types'
import { SpreadsheetMarksGrid } from '../components/SpreadsheetMarksGrid'
import {
  RosterIcon,
  DataEntryIcon,
  SkillGapIcon,
  TableIcon
} from '../components/Icons'

export default function SpreadsheetMarksEntry() {
  const { profile } = useAuth()
  const schoolId = (profile as any)?.school?.id || (profile as any)?.school_id
  const [params, setParams] = useSearchParams()

  const [classId, setClassId] = useState<number>(() => {
    const rawClass = Number(params.get('classId') || params.get('class'))
    return rawClass || 1
  })

  const [term, setTerm] = useState<TermKey>(() => {
    const rawTerm = params.get('term') as TermKey | null
    return rawTerm === 'term1' || rawTerm === 'term2' || rawTerm === 'term3' ? rawTerm : 'term1'
  })

  useEffect(() => {
    setParams({ classId: String(classId), term }, { replace: true })
  }, [classId, term, setParams])

  const allClasses = useLiveQuery(
    () => db.classes.orderBy('id').toArray(),
    [],
    [] as ClassConfig[]
  )

  const classConfig = useLiveQuery(
    () =>
      schoolId
        ? db.classes.where('schoolId').equals(schoolId).and((c) => c.id === classId).first()
        : db.classes.get(classId),
    [schoolId, classId]
  )

  const students = useLiveQuery(
    () =>
      schoolId
        ? db.students.where('schoolId').equals(schoolId).and((s) => s.classId === classId).toArray()
        : db.students.where('classId').equals(classId).toArray(),
    [schoolId, classId]
  )

  const scale = useLiveQuery(
    () =>
      schoolId
        ? db.gradingScale.where('schoolId').equals(schoolId).toArray()
        : db.gradingScale.toArray(),
    [schoolId]
  )

  const school = useLiveQuery(() => db.school.get('school'))

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold mb-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            স্প্রেডশিট সেল এন্ট্রি ইঞ্জিন • Excel v9
          </div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold text-gray-900 tracking-tight flex items-center gap-2.5">
            <TableIcon size={26} className="text-bd-green-800" />
            <span>স্প্রেডশিট নম্বর এন্ট্রি</span>
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {school?.name || 'বিদ্যালয়'} • এক্সেল বা গুগল শিটের মতো সরাসরি সেলে নম্বর টাইপ বা পেস্ট করুন।
          </p>
        </div>

        {/* Quick Link Navigation */}
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/app/roster?classId=${classId}&term=${term}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 shadow-xs transition-all"
          >
            <RosterIcon size={15} className="text-gray-500" />
            <span>রোস্টার ভিউ</span>
          </Link>
          <Link
            to="/app/rubrics"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-emerald-50 text-emerald-900 border border-emerald-300 hover:bg-emerald-100 shadow-xs transition-all"
          >
            <SkillGapIcon size={15} className="text-emerald-700" />
            <span>বেইজলাইন রুব্রিক্স</span>
          </Link>
          <Link
            to="/app/data-entry"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-bd-green-800 text-white hover:bg-bd-green-900 shadow-md shadow-bd-green-900/15 transition-all"
          >
            <DataEntryIcon size={15} className="text-white" />
            <span>এন্ট্রি ককপিট</span>
          </Link>
        </div>
      </div>

      {/* Class Selector Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1" tabIndex={0} role="region" aria-label="শ্রেণি নির্বাচন বোতাম">
        {(allClasses ?? []).map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setClassId(c.id)}
            className={`px-4 py-2.5 rounded-xl text-sm font-semibold shrink-0 transition-all ${
              classId === c.id
                ? 'bg-bd-green-800 text-white shadow-sm'
                : 'bg-white border border-gray-200 text-slate-700 hover:bg-gray-50'
            }`}
          >
            {c.name}
          </button>
        ))}
      </div>

      {/* Spreadsheet Grid */}
      {classConfig && students && scale && (
        <SpreadsheetMarksGrid
          classConfig={classConfig}
          students={students}
          scale={scale}
          term={term}
          onTermChange={setTerm}
        />
      )}
    </div>
  )
}

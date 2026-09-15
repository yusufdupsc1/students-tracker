import { useEffect, useState, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/schema'

type Command = { id: string; label: string; desc: string; action: () => void; icon: string }

export function CommandPalette() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const students = useLiveQuery(() => db.students.limit(50).toArray())
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((v) => !v)
        return
      }
      if (e.key === 'Escape' && open) {
        setOpen(false)
        setQuery('')
        return
      }
      // "/" opens the palette, except while typing in an editable element
      // or when the palette is already open (so users can type "/" in it).
      if (e.key === '/' && !open) {
        const t = e.target as HTMLElement | null
        const tag = t?.tagName
        const editable = t?.isContentEditable
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !editable) {
          e.preventDefault()
          setOpen(true)
        }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open ])

  useEffect(() => {
    if (open) {
      setActive(0)
      // Focus after mount
      setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [open])

  const commands: Command[] = useMemo(() => [
    { id: 'dashboard', label: 'ড্যাশবোর্ড', desc: 'সারসংক্ষেপ', icon: '◈', action: () => navigate('/app') },
    { id: 'roster', label: 'তালিকা — নতুন শিক্ষার্থী', desc: 'Class Roster', icon: '≡', action: () => navigate('/app/roster') },
    { id: 'report', label: 'ফলাফল কার্ড', desc: 'প্রিন্ট', icon: '✦', action: () => navigate('/app/report-card') },
    { id: 'search', label: 'অনুসন্ধান', desc: 'নাম/রোল/গ্রাম', icon: '⌕', action: () => navigate('/app/search') },
    { id: 'mtr', label: 'MTR ট্র্যাকিং', desc: 'মূল্যায়ন এন্ট্রি', icon: '⬢', action: () => navigate('/app/mtr') },
    { id: 'qr', label: 'QR আইডি', desc: 'ডিজিটাল আইডি', icon: '⬣', action: () => navigate('/app/qr-ids') },
    { id: 'import', label: 'ইমপোর্ট', desc: '.xlsx .csv .json', icon: '⤓', action: () => navigate('/app/import') },
    { id: 'settings', label: 'সেটিংস', desc: 'ক্লাস/বিষয়', icon: '⚙', action: () => navigate('/app/settings') },
  ], [navigate])

  const q = query.trim().normalize('NFC').toLowerCase()
  const filtered = commands.filter((c) => !q || c.label.normalize('NFC').toLowerCase().includes(q) || c.desc.toLowerCase().includes(q))
  const matchedStudents = useMemo(() => {
    if (!q || !students) return []
    return students.filter((s) => s.name.normalize('NFC').toLowerCase().includes(q) || String(s.roll).includes(q)).slice(0, 3)
  }, [q, students])

  const totalItems = filtered.length + matchedStudents.length

  function close() {
    setOpen(false)
    setQuery('')
    setActive(0)
  }

  function runCommand(c: Command) {
    c.action()
    close()
  }

  function openStudent(studentId: string, classId: number) {
    navigate(`/app/report-card?classId=${classId}&studentId=${encodeURIComponent(studentId)}`)
    close()
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => (totalItems ? (a + 1) % totalItems : 0))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => (totalItems ? (a - 1 + totalItems) % totalItems : 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (active < filtered.length) {
        const c = filtered[active]
        if (c) runCommand(c)
      } else {
        const s = matchedStudents[active - filtered.length]
        if (s) openStudent(s.id, s.classId)
      }
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="hidden md:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-gray-100 border border-gray-200 text-xs text-gray-600 hover:bg-white hover:border-gray-300 transition-colors no-print"
        aria-label="কমান্ড প্যালেট খুলুন (Ctrl+K)"
      >
        <span>⌘K</span> সার্চ
      </button>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[20vh] p-4" role="dialog" aria-label="কমান্ড প্যালেট">
      <div className="absolute inset-0 bg-gray-900/20 backdrop-blur-sm" onClick={close} />
      <div className="relative w-full max-w-lg bg-white rounded-[1.5rem] shadow-2xl border border-gray-200 overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100">
          <span className="text-gray-400">⌕</span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActive(0) }}
            onKeyDown={onKeyDown}
            placeholder="কমান্ড বা শিক্ষার্থী খুঁজুন… (/, ⌘K)"
            className="flex-1 bg-transparent outline-none text-sm placeholder:text-gray-400"
            role="combobox"
            aria-expanded="true"
            aria-controls="cmd-list"
          />
          <button onClick={close} className="px-2 py-1 rounded-lg hover:bg-gray-100 text-xs" aria-label="বন্ধ করুন">ESC</button>
        </div>
        <div className="max-h-80 overflow-y-auto p-2" id="cmd-list" role="listbox">
          {filtered.map((c, i) => (
            <button
              key={c.id}
              onClick={() => runCommand(c)}
              onMouseEnter={() => setActive(i)}
              role="option"
              aria-selected={active === i}
              className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 ${active === i ? 'bg-gray-900 text-white' : 'hover:bg-gray-50'}`}
            >
              <span className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm ${active === i ? 'bg-white/15' : 'bg-gray-100'}`}>{c.icon}</span>
              <div>
                <div className={`text-sm font-medium ${active === i ? 'text-white' : 'text-gray-900'}`}>{c.label}</div>
                <div className={`text-xs ${active === i ? 'text-white/70' : 'text-gray-500'}`}>{c.desc}</div>
              </div>
            </button>
          ))}
          {matchedStudents.map((s, j) => {
            const idx = filtered.length + j
            return (
              <button
                key={s.id}
                onClick={() => openStudent(s.id, s.classId)}
                onMouseEnter={() => setActive(idx)}
                role="option"
                aria-selected={active === idx}
                className={`w-full text-left px-3 py-2 text-sm rounded-xl ${active === idx ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-50'}`}
              >
                রোল {s.roll} — {s.name} (ক্লাস {s.classId})
              </button>
            )
          })}
          {totalItems === 0 && <div className="p-8 text-center text-sm text-gray-400">কোনো ফলাফল নেই</div>}
        </div>
        <div className="px-4 py-2.5 bg-gray-50 border-t border-gray-100 text-xs text-gray-500 flex items-center justify-between">
          <span>↑↓ নেভিগেট • Enter সিলেক্ট • ESC বন্ধ</span>
        </div>
      </div>
    </div>
  )
}

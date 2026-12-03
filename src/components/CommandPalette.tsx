import { useEffect, useState, useMemo, useRef, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/schema";
import {
  DashboardIcon,
  RosterIcon,
  ReportCardIcon,
  SearchIcon,
  SkillGapIcon,
  DataEntryIcon,
  ProgressIcon,
  QrIcon,
  ImportIcon,
  SettingsIcon,
  CalendarIcon,
  SparklesIcon,
} from "./Icons";

type Command = {
  id: string;
  label: string;
  desc: string;
  action: () => void;
  icon: ReactNode;
};

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const students = useLiveQuery(() => db.students.toArray());
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const prevFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
        return;
      }
      if (e.key === "Escape" && open) {
        setOpen(false);
        setQuery("");
        return;
      }
      // "/" opens the palette, except while typing in an editable element
      // or when the palette is already open (so users can type "/" in it).
      if (e.key === "/" && !open) {
        const t = e.target as HTMLElement | null;
        const tag = t?.tagName;
        const editable = t?.isContentEditable;
        if (
          tag !== "INPUT" &&
          tag !== "TEXTAREA" &&
          tag !== "SELECT" &&
          !editable
        ) {
          e.preventDefault();
          setOpen(true);
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open]);

  useEffect(() => {
    if (open) {
      prevFocusedRef.current = document.activeElement as HTMLElement | null;
      setActive(0);
      // Focus after mount
      const timer = setTimeout(() => inputRef.current?.focus(), 0);
      return () => {
        clearTimeout(timer);
        prevFocusedRef.current?.focus();
      };
    }
  }, [open]);

  const commands: Command[] = useMemo(
    () => [
      {
        id: "dashboard",
        label: "ড্যাশবোর্ড",
        desc: "অ্যাকাডেমিক ফলাফল ও সারসংক্ষেপ",
        icon: <DashboardIcon size={17} />,
        action: () => navigate("/app"),
      },
      {
        id: "fln-cockpit",
        label: "FLN ককপিট",
        desc: "মৌলিক সাক্ষরতা ও সংখ্যাজ্ঞান পর্যবেক্ষণ",
        icon: <SparklesIcon size={17} />,
        action: () => navigate("/app/fln"),
      },
      {
        id: "roster",
        label: "শ্রেণি তালিকা",
        desc: "Class Roster ও শিক্ষার্থী যোগ",
        icon: <RosterIcon size={17} />,
        action: () => navigate("/app/roster"),
      },
      {
        id: "attendance",
        label: "দৈনিক উপস্থিতি",
        desc: "শ্রেণিভিত্তিক দৈনিক হাজিরা গ্রহণ",
        icon: <CalendarIcon size={17} />,
        action: () => navigate("/app/attendance"),
      },
      {
        id: "skill-gap",
        label: "স্কিল-গ্যাপ হিটম্যাপ",
        desc: "মাইক্রো-দক্ষতা ও রিমিডিয়াল",
        icon: <SkillGapIcon size={17} />,
        action: () => navigate("/app/skill-gap"),
      },
      {
        id: "fln-entry",
        label: "FLN ১০-দক্ষতা রুব্রিক এন্ট্রি",
        desc: "বাংলা, গণিত ও ইংরেজি ১০টি দক্ষতা এন্ট্রি",
        icon: <DataEntryIcon size={17} />,
        action: () => navigate("/app/fln-entry"),
      },
      {
        id: "data-entry",
        label: "ডেটা এন্ট্রি কনসোল",
        desc: "এন্ট্রি অগ্রগতি ককপিট",
        icon: <DataEntryIcon size={17} />,
        action: () => navigate("/app/data-entry"),
      },
      {
        id: "report",
        label: "ফলাফল কার্ড",
        desc: "A4 প্রিন্ট ও WhatsApp নোটিফিকেশন",
        icon: <ReportCardIcon size={17} />,
        action: () => navigate("/app/report-card"),
      },
      {
        id: "search",
        label: "অনুসন্ধান",
        desc: "নাম/রোল/গ্রাম ফিল্টার",
        icon: <SearchIcon size={17} />,
        action: () => navigate("/app/search"),
      },
      {
        id: "mtr",
        label: "FLN ও MTR ট্র্যাকিং",
        desc: "বেইজলাইন, মিডলাইন ও এন্ডলাইন",
        icon: <ProgressIcon size={17} />,
        action: () => navigate("/app/mtr"),
      },
      {
        id: "qr",
        label: "QR আইডি কার্ড",
        desc: "ডিজিটাল আইডি ও হাজিরা",
        icon: <QrIcon size={17} />,
        action: () => navigate("/app/qr-ids"),
      },
      {
        id: "import",
        label: "স্মার্ট ইমপোর্ট/এক্সপোর্ট",
        desc: ".xlsx .csv .json ব্যাকআপ",
        icon: <ImportIcon size={17} />,
        action: () => navigate("/app/import"),
      },
      {
        id: "settings",
        label: "সিস্টেম সেটিংস",
        desc: "ক্লাস, বিষয় ও গ্রেডিং স্কেল",
        icon: <SettingsIcon size={17} />,
        action: () => navigate("/app/settings"),
      },
    ],
    [navigate],
  );

  const q = query.trim().normalize("NFC").toLowerCase();
  const filtered = commands.filter(
    (c) =>
      !q ||
      c.label.normalize("NFC").toLowerCase().includes(q) ||
      c.desc.toLowerCase().includes(q),
  );
  const matchedStudents = useMemo(() => {
    if (!q || !students) return [];
    return students
      .filter(
        (s) =>
          s.name.normalize("NFC").toLowerCase().includes(q) ||
          String(s.roll).includes(q),
      )
      .slice(0, 3);
  }, [q, students]);

  const totalItems = filtered.length + matchedStudents.length;

  function close() {
    setOpen(false);
    setQuery("");
    setActive(0);
  }

  function runCommand(c: Command) {
    c.action();
    close();
  }

  function openStudent(studentId: string, classId: number) {
    navigate(
      `/app/report-card?classId=${classId}&studentId=${encodeURIComponent(studentId)}`,
    );
    close();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (totalItems ? (a + 1) % totalItems : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (totalItems ? (a - 1 + totalItems) % totalItems : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (active < filtered.length) {
        const c = filtered[active];
        if (c) runCommand(c);
      } else {
        const s = matchedStudents[active - filtered.length];
        if (s) openStudent(s.id, s.classId);
      }
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden md:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-gray-100 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 text-xs text-gray-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 hover:border-gray-300 dark:hover:border-slate-600 transition-colors no-print"
        aria-label="কমান্ড প্যালেট খুলুন (Ctrl+K)"
      >
        <span>⌘K</span> সার্চ
      </button>
    );
  }

  const activeCmd = active < filtered.length ? filtered[active] : undefined;
  const activeStudent =
    active >= filtered.length
      ? matchedStudents[active - filtered.length]
      : undefined;
  const activeDescendantId = activeCmd
    ? `cmd-option-${activeCmd.id}`
    : activeStudent
      ? `cmd-student-${activeStudent.id}`
      : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[20vh] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="কমান্ড প্যালেট"
      onKeyDown={(e) => {
        if (e.key === "Tab" && dialogRef.current) {
          const focusables = Array.from(
            dialogRef.current.querySelectorAll<HTMLElement>(
              'input, button:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          );
          if (focusables.length === 0) return;
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last?.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first?.focus();
          }
        }
      }}
    >
      <div
        className="absolute inset-0 bg-gray-900/20 backdrop-blur-sm"
        onClick={close}
      />
      <div
        ref={dialogRef}
        className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-[1.5rem] shadow-2xl border border-gray-200 dark:border-slate-800 overflow-hidden text-gray-900 dark:text-slate-100"
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100 dark:border-slate-800">
          <SearchIcon size={18} className="text-gray-400 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="কমান্ড বা শিক্ষার্থী খুঁজুন… (/, ⌘K)"
            className="flex-1 bg-transparent outline-none text-sm placeholder:text-gray-400 dark:placeholder:text-slate-500 text-gray-900 dark:text-slate-100"
            role="combobox"
            aria-expanded="true"
            aria-controls="cmd-list"
            aria-activedescendant={activeDescendantId}
          />
          <button
            type="button"
            onClick={close}
            className="px-2 py-0.5 rounded-md bg-gray-100 dark:bg-slate-800 hover:bg-gray-200 dark:hover:bg-slate-700 text-overline font-mono font-medium text-gray-500 dark:text-slate-400"
            aria-label="বন্ধ করুন"
          >
            ESC
          </button>
        </div>
        <div
          className="max-h-80 overflow-y-auto p-2"
          id="cmd-list"
          role="listbox"
        >
          {filtered.map((c, i) => (
            <button
              type="button"
              id={`cmd-option-${c.id}`}
              key={c.id}
              onClick={() => runCommand(c)}
              onMouseEnter={() => setActive(i)}
              role="option"
              aria-selected={active === i}
              className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 ${active === i ? "bg-emerald-800 dark:bg-emerald-700 text-white" : "hover:bg-gray-50 dark:hover:bg-slate-800/60"}`}
            >
              <span
                className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm ${active === i ? "bg-white/15" : "bg-gray-100 dark:bg-slate-800"}`}
              >
                {c.icon}
              </span>
              <div>
                <div
                  className={`text-sm font-medium ${active === i ? "text-white" : "text-gray-900 dark:text-slate-100"}`}
                >
                  {c.label}
                </div>
                <div
                  className={`text-xs ${active === i ? "text-white/70" : "text-gray-500 dark:text-slate-400"}`}
                >
                  {c.desc}
                </div>
              </div>
            </button>
          ))}
          {matchedStudents.map((s, j) => {
            const idx = filtered.length + j;
            return (
              <button
                type="button"
                id={`cmd-student-${s.id}`}
                key={s.id}
                onClick={() => openStudent(s.id, s.classId)}
                onMouseEnter={() => setActive(idx)}
                role="option"
                aria-selected={active === idx}
                className={`w-full text-left px-3 py-2 text-sm rounded-xl ${active === idx ? "bg-emerald-800 dark:bg-emerald-700 text-white" : "text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800/60"}`}
              >
                রোল {s.roll} — {s.name} (ক্লাস {s.classId})
              </button>
            );
          })}
          {totalItems === 0 && (
            <div className="p-8 text-center text-sm text-gray-500 dark:text-slate-400">
              কোনো ফলাফল নেই
            </div>
          )}
        </div>
        <div className="px-4 py-2.5 bg-gray-50 dark:bg-slate-800/80 border-t border-gray-100 dark:border-slate-800 text-xs text-gray-500 dark:text-slate-400 flex items-center justify-between">
          <span>↑↓ নেভিগেট • Enter সিলেক্ট • ESC বন্ধ</span>
        </div>
      </div>
    </div>
  );
}

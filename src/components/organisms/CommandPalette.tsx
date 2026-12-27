import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCommandPaletteStudents } from "../../hooks/useCommandPaletteStudents";
import { PALETTE_COMMANDS } from "../../lib/paletteCommands";
import { CommandPaletteDialog } from "./CommandPaletteDialog";

/**
 * Keyboard-accessible Cmd+K / "/" navigation & student quick-search palette organism.
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const navigate = useNavigate();
  const students = useCommandPaletteStudents();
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
      if (e.key === "/" && !open) {
        const t = e.target as HTMLElement | null;
        const tag = t?.tagName;
        if (
          tag !== "INPUT" &&
          tag !== "TEXTAREA" &&
          tag !== "SELECT" &&
          !t?.isContentEditable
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
    if (!open) return;
    prevFocusedRef.current = document.activeElement as HTMLElement | null;
    setActive(0);
    const timer = setTimeout(() => inputRef.current?.focus(), 0);
    return () => {
      clearTimeout(timer);
      prevFocusedRef.current?.focus();
    };
  }, [open]);

  const q = query.trim().normalize("NFC").toLowerCase();
  const filtered = PALETTE_COMMANDS.filter(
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

  const close = () => {
    setOpen(false);
    setQuery("");
    setActive(0);
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden md:inline-flex items-center gap-2 px-3 py-1.5 min-h-[44px] rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700 no-print"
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
    <CommandPaletteDialog
      dialogRef={dialogRef}
      inputRef={inputRef}
      query={query}
      active={active}
      activeDescendantId={activeDescendantId}
      filtered={filtered}
      matchedStudents={matchedStudents}
      totalItems={totalItems}
      onQueryChange={(q) => {
        setQuery(q);
        setActive(0);
      }}
      onActiveChange={setActive}
      onSelectPath={(path) => {
        void navigate(path);
        close();
      }}
      onClose={close}
    />
  );
}

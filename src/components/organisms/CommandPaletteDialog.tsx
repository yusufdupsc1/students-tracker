import { useEscapeKey } from "../../hooks/useEscapeKey";
import type { RefObject } from "react";
import type { PaletteCommand } from "../../lib/paletteCommands";
import type { Student } from "../../types";
import { SearchIcon } from "../atoms";
import { CommandPaletteOption } from "../molecules/CommandPaletteOption";

export interface CommandPaletteDialogProps {
  readonly dialogRef: RefObject<HTMLDivElement>;
  readonly inputRef: RefObject<HTMLInputElement>;
  readonly query: string;
  readonly active: number;
  readonly activeDescendantId: string | undefined;
  readonly filtered: readonly PaletteCommand[];
  readonly matchedStudents: readonly Student[];
  readonly totalItems: number;
  readonly onQueryChange: (q: string) => void;
  readonly onActiveChange: (updater: (prev: number) => number) => void;
  readonly onSelectPath: (path: string) => void;
  readonly onClose: () => void;
}

/**
 * Dialog shell, combobox input, keyboard navigation, and listbox results for CommandPalette.
 */
export function CommandPaletteDialog({
  dialogRef,
  inputRef,
  query,
  active,
  activeDescendantId,
  filtered,
  matchedStudents,
  totalItems,
  onQueryChange,
  onActiveChange,
  onSelectPath,
  onClose,
}: CommandPaletteDialogProps) {
  useEscapeKey(onClose);
  const activeCmd = active < filtered.length ? filtered[active] : undefined;
  const activeStudent =
    active >= filtered.length
      ? matchedStudents[active - filtered.length]
      : undefined;

  return (
    <div
      className="print:hidden fixed inset-0 z-50 flex items-start justify-center pt-[20vh] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="কমান্ড প্যালেট"
      onKeyDown={(e) => {
        if (e.key !== "Tab" || !dialogRef.current) return;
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
      }}
    >
      <div
        className="absolute inset-0 bg-black/25 backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        ref={dialogRef}
        className="relative w-full max-w-lg bg-surface rounded-[1.5rem] shadow-2xl border border-border overflow-hidden text-text-primary"
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border-hairline">
          <SearchIcon size={18} className="text-text-tertiary shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                onActiveChange((a) => (totalItems ? (a + 1) % totalItems : 0));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                onActiveChange((a) =>
                  totalItems ? (a - 1 + totalItems) % totalItems : 0,
                );
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (activeCmd) onSelectPath(activeCmd.path);
                else if (activeStudent) {
                  onSelectPath(
                    `/app/report-card?classId=${activeStudent.classId}&studentId=${encodeURIComponent(activeStudent.id)}`,
                  );
                }
              }
            }}
            placeholder="কমান্ড বা শিক্ষার্থী খুঁজুন… (/, ⌘K)"
            className="flex-1 bg-transparent outline-none text-sm min-h-[44px] placeholder:text-text-tertiary text-text-primary"
            role="combobox"
            aria-expanded="true"
            aria-controls="cmd-list"
            aria-activedescendant={activeDescendantId}
          />
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 min-h-[44px] rounded-md bg-bg-secondary hover:bg-bg-tertiary text-overline font-mono font-medium text-text-secondary"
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
            <CommandPaletteOption
              key={c.id}
              id={`cmd-option-${c.id}`}
              label={c.label}
              desc={c.desc}
              icon={c.icon}
              active={active === i}
              onHover={() => onActiveChange(() => i)}
              onSelect={() => onSelectPath(c.path)}
            />
          ))}
          {matchedStudents.map((s, j) => {
            const idx = filtered.length + j;
            return (
              <CommandPaletteOption
                key={s.id}
                id={`cmd-student-${s.id}`}
                label={`রোল ${s.roll} — ${s.name} (ক্লাস ${s.classId})`}
                active={active === idx}
                onHover={() => onActiveChange(() => idx)}
                onSelect={() =>
                  onSelectPath(
                    `/app/report-card?classId=${s.classId}&studentId=${encodeURIComponent(s.id)}`,
                  )
                }
              />
            );
          })}
          {totalItems === 0 && (
            <div className="p-8 text-center text-sm text-text-secondary">
              কোনো ফলাফল নেই
            </div>
          )}
        </div>
        <div className="px-4 py-2.5 bg-surface-raised border-t border-border-hairline text-xs text-text-secondary flex items-center justify-between">
          <span>↑↓ নেভিগেট • Enter সিলেক্ট • ESC বন্ধ</span>
        </div>
      </div>
    </div>
  );
}

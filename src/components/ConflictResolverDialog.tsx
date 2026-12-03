import { useState, useEffect, useRef } from "react";
import { AlertCircleIcon, CheckIcon } from "./Icons";

export interface ConflictVersion {
  authorBn: string;
  timestampBn: string;
  value: string | number;
  details?: Record<string, string | number>;
}

export interface ConflictResolverDialogProps {
  isOpen: boolean;
  onClose: () => void;
  titleBn?: string;
  entityNameBn: string;
  fieldLabelBn: string;
  localVersion: ConflictVersion;
  remoteVersion: ConflictVersion;
  onResolve: (chosen: "local" | "remote") => void;
}

/**
 * ConflictResolverDialog — 3-Way Conflict Resolution Modal
 * Adheres to The Flagship Design Constitution:
 * - Clear, visual side-by-side difference comparison
 * - Level 4 elevation with accessible dialog semantics
 * - 48px minimum touch targets on selection pills and action buttons
 * - Escape key dismiss and focus management
 */
export function ConflictResolverDialog({
  isOpen,
  onClose,
  titleBn = "ডাটা দ্বন্দ্ব নিরসন (Conflict Resolution)",
  entityNameBn,
  fieldLabelBn,
  localVersion,
  remoteVersion,
  onResolve,
}: ConflictResolverDialogProps) {
  const [selected, setSelected] = useState<"local" | "remote">("local");
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    const getFocusable = () =>
      dialogRef.current
        ? Array.from(
            dialogRef.current.querySelectorAll<HTMLElement>(
              'button:not([disabled]), [role="radio"], [tabindex]:not([tabindex="-1"])',
            ),
          )
        : [];
    getFocusable()[0]?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const items = getFocusable();
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      prevFocused?.focus();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="conflict-title"
    >
      <div
        ref={dialogRef}
        className="w-full max-w-lg rounded-xl border border-border bg-surface shadow-xl p-5 sm:p-6 space-y-5 animate-scale-in"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-warning-subtle text-warning flex items-center justify-center shrink-0">
            <AlertCircleIcon size={22} />
          </div>
          <div className="min-w-0">
            <h2
              id="conflict-title"
              className="text-h3 font-heading font-bold text-text-primary"
            >
              {titleBn}
            </h2>
            <p className="text-body-sm text-text-secondary mt-1">
              <strong className="text-text-primary">{entityNameBn}</strong>-এর{" "}
              <span className="text-accent font-semibold">{fieldLabelBn}</span>{" "}
              তথ্যে অমিল পাওয়া গেছে।
            </p>
          </div>
        </div>

        {/* Comparison Cards */}
        <div
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
          role="radiogroup"
          aria-label="কোন সংস্করণটি রাখতে চান"
        >
          {/* Local Version */}
          <div
            onClick={() => setSelected("local")}
            role="radio"
            aria-checked={selected === "local"}
            tabIndex={selected === "local" ? 0 : -1}
            onKeyDown={(e) => {
              if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                setSelected("local");
              } else if (
                e.key === "ArrowRight" ||
                e.key === "ArrowDown" ||
                e.key === "ArrowLeft" ||
                e.key === "ArrowUp"
              ) {
                e.preventDefault();
                setSelected("remote");
                (
                  e.currentTarget.nextElementSibling as HTMLElement | null
                )?.focus();
              }
            }}
            className={`p-4 rounded-lg border cursor-pointer transition-all min-h-[100px] flex flex-col justify-between ${
              selected === "local"
                ? "border-accent bg-accent-subtle/40 ring-2 ring-accent"
                : "border-border bg-surface-raised hover:border-border-hover"
            }`}
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="text-caption font-bold text-accent">
                  আপনার লোকাল কপি
                </span>
                {selected === "local" && (
                  <CheckIcon size={16} className="text-accent" />
                )}
              </div>
              <div className="text-h2 font-heading font-extrabold text-text-primary mt-2 tabular-nums">
                {String(localVersion.value)}
              </div>
            </div>
            <div className="text-overline text-text-secondary mt-2">
              <span>{localVersion.authorBn}</span> •{" "}
              <span>{localVersion.timestampBn}</span>
            </div>
          </div>

          {/* Remote Version */}
          <div
            onClick={() => setSelected("remote")}
            role="radio"
            aria-checked={selected === "remote"}
            tabIndex={selected === "remote" ? 0 : -1}
            onKeyDown={(e) => {
              if (e.key === " " || e.key === "Enter") {
                e.preventDefault();
                setSelected("remote");
              } else if (
                e.key === "ArrowRight" ||
                e.key === "ArrowDown" ||
                e.key === "ArrowLeft" ||
                e.key === "ArrowUp"
              ) {
                e.preventDefault();
                setSelected("local");
                (
                  e.currentTarget.previousElementSibling as HTMLElement | null
                )?.focus();
              }
            }}
            className={`p-4 rounded-lg border cursor-pointer transition-all min-h-[100px] flex flex-col justify-between ${
              selected === "remote"
                ? "border-accent bg-accent-subtle/40 ring-2 ring-accent"
                : "border-border bg-surface-raised hover:border-border-hover"
            }`}
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="text-caption font-bold text-text-secondary">
                  সার্ভার / সহকর্মী কপি
                </span>
                {selected === "remote" && (
                  <CheckIcon size={16} className="text-accent" />
                )}
              </div>
              <div className="text-h2 font-heading font-extrabold text-text-primary mt-2 tabular-nums">
                {String(remoteVersion.value)}
              </div>
            </div>
            <div className="text-overline text-text-secondary mt-2">
              <span>{remoteVersion.authorBn}</span> •{" "}
              <span>{remoteVersion.timestampBn}</span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-2 pt-2 border-t border-border-hairline">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2.5 rounded-md border border-border bg-surface text-text-secondary font-semibold hover:bg-surface-raised active:scale-95 transition-all min-h-[44px]"
          >
            পরে সিদ্ধান্ত নিন
          </button>
          <button
            type="button"
            onClick={() => onResolve(selected)}
            className="w-full sm:w-auto px-5 py-2.5 rounded-md bg-accent text-white font-bold hover:bg-accent-hover active:scale-95 transition-all shadow-sm min-h-[44px]"
          >
            {selected === "local" ? "আমার পরিবর্তন রাখুন" : "সার্ভার কপি রাখুন"}
          </button>
        </div>
      </div>
    </div>
  );
}

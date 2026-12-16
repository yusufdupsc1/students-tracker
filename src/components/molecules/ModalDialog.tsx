import { useEffect, useRef, type ReactNode } from "react";
import { CloseIcon } from "../atoms/icons/ActionIcons";

export interface ModalDialogProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly labelledBy: string;
  readonly title?: ReactNode | undefined;
  readonly maxWidthClass?: string | undefined;
  readonly closeAriaLabel?: string | undefined;
  readonly role?: "dialog" | "alertdialog" | undefined;
  readonly children: ReactNode;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Shared accessible modal dialog molecule with Escape dismissal, Tab focus trap, and focus restore.
 */
export function ModalDialog({
  isOpen,
  onClose,
  labelledBy,
  title,
  maxWidthClass = "max-w-lg",
  closeAriaLabel = "বন্ধ করুন",
  role = "dialog",
  children,
}: ModalDialogProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const getFocusable = () =>
      containerRef.current
        ? Array.from(
            containerRef.current.querySelectorAll<HTMLElement>(
              FOCUSABLE_SELECTOR,
            ),
          )
        : [];
    (getFocusable()[0] ?? containerRef.current)?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab" && containerRef.current) {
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

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      prevFocused?.focus();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-950/60 backdrop-blur-sm no-print"
      role={role}
      aria-modal="true"
      aria-labelledby={labelledBy}
    >
      <div
        ref={containerRef}
        tabIndex={-1}
        className={`w-full ${maxWidthClass} rounded-2xl border border-border bg-surface shadow-xl p-5 sm:p-6 animate-scale-in max-h-[90dvh] overflow-y-auto focus:outline-none`}
      >
        {title !== undefined && (
          <div className="flex items-center justify-between gap-3 pb-3 mb-4 border-b border-border-hairline">
            {typeof title === "string" ? (
              <h2
                id={labelledBy}
                className="min-w-0 flex-1 text-base font-heading font-bold text-text-primary"
              >
                {title}
              </h2>
            ) : (
              <div className="min-w-0 flex-1">{title}</div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={closeAriaLabel}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-text-secondary hover:text-text-primary hover:bg-bg-secondary transition-colors shrink-0"
            >
              <CloseIcon size={16} />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

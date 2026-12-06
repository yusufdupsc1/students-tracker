import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface UseDialogFocusTrapOptions {
  readonly active: boolean;
  readonly containerRef: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
  readonly initialFocusSelector?: string;
  readonly restoreFocus?: boolean;
}

/**
 * Attaches Escape handling, initial focus, optional Tab focus trapping, and focus restoration for modal dialogs.
 */
export function useDialogFocusTrap({
  active,
  containerRef,
  onClose,
  initialFocusSelector,
  restoreFocus = true,
}: UseDialogFocusTrapOptions): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    const prevFocused = restoreFocus
      ? (document.activeElement as HTMLElement | null)
      : null;

    const getFocusable = () =>
      containerRef.current
        ? Array.from(
            containerRef.current.querySelectorAll<HTMLElement>(
              FOCUSABLE_SELECTOR,
            ),
          )
        : [];

    const firstTarget = initialFocusSelector
      ? containerRef.current?.querySelector<HTMLElement>(initialFocusSelector)
      : getFocusable()[0];
    firstTarget?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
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
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      prevFocused?.focus();
    };
  }, [active, containerRef, initialFocusSelector, restoreFocus]);
}

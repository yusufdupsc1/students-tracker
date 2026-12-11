import type { ToastItem } from "../../contexts/ToastContext";
import { ToastBanner } from "./ToastBanner";

export interface ToastViewportProps {
  readonly toasts: readonly ToastItem[];
  readonly onAction: (toast: ToastItem) => void;
}

/**
 * Accessible stacked toast container molecule.
 */
export function ToastViewport({ toasts, onAction }: ToastViewportProps) {
  return (
    <div
      className="fixed bottom-20 xl:bottom-6 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 items-center pointer-events-none w-full max-w-md px-4 no-print pb-[env(safe-area-inset-bottom,0px)]"
      aria-live="polite"
      aria-atomic="true"
      role="status"
    >
      {toasts.map((t) => (
        <ToastBanner
          key={t.id}
          message={t.message}
          type={t.type}
          actionLabel={t.actionLabel}
          durationMs={t.durationMs}
          onAction={t.onAction ? () => onAction(t) : undefined}
        />
      ))}
    </div>
  );
}

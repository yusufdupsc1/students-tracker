import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { reportError } from "../lib/errorReporter";

export type ToastType = "success" | "error" | "info" | "undo";

export interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
  actionLabel?: string | undefined;
  onAction?: (() => void | Promise<unknown>) | undefined;
  durationMs: number;
  createdAt: number;
}

export interface ToastContextValue {
  show: (
    message: string,
    type?: "success" | "error" | "info",
    onClick?: () => void | Promise<unknown>,
  ) => void;
  showUndo: (
    message: string,
    onUndo: () => void | Promise<unknown>,
    durationMs?: number,
    actionLabel?: string,
  ) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

let idCounter = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

  const removeToast = useCallback((id: number) => {
    const t = timersRef.current.get(id);
    if (t) {
      clearTimeout(t);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    };
  }, []);

  const show = useCallback(
    (
      message: string,
      type: "success" | "error" | "info" = "info",
      onClick?: () => void | Promise<unknown>,
    ) => {
      const id = ++idCounter;
      const durationMs = 4000;
      setToasts((prev) => [
        ...prev,
        {
          id,
          message,
          type,
          onAction: onClick,
          durationMs,
          createdAt: Date.now(),
        },
      ]);
      const t = setTimeout(() => removeToast(id), durationMs);
      timersRef.current.set(id, t);
    },
    [removeToast],
  );

  const showUndo = useCallback(
    (
      message: string,
      onUndo: () => void | Promise<unknown>,
      durationMs = 6000,
      actionLabel = "পূর্বাবস্থায় আনুন",
    ) => {
      const id = ++idCounter;
      setToasts((prev) => [
        ...prev,
        {
          id,
          message,
          type: "undo",
          actionLabel,
          onAction: () => {
            removeToast(id);
            return onUndo();
          },
          durationMs,
          createdAt: Date.now(),
        },
      ]);
      const t = setTimeout(() => removeToast(id), durationMs);
      timersRef.current.set(id, t);
    },
    [removeToast],
  );

  return (
    <ToastContext.Provider value={{ show, showUndo }}>
      {children}
      <div
        className="fixed bottom-20 xl:bottom-6 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 items-center pointer-events-none w-full max-w-md px-4 no-print pb-[env(safe-area-inset-bottom,0px)]"
        aria-live="polite"
        aria-atomic="true"
        role="status"
      >
        {toasts.map((t) => {
          const isUndo = t.type === "undo";
          const isSuccess = t.type === "success";
          const isError = t.type === "error";

          return (
            <div
              key={t.id}
              role="alert"
              className={`relative overflow-hidden pointer-events-auto w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl border shadow-xl backdrop-blur-md transition-all duration-normal animate-slide-up ${
                isUndo
                  ? "bg-surface-raised border-border text-text-primary ring-1 ring-border"
                  : isSuccess
                    ? "bg-success-subtle border-success text-success"
                    : isError
                      ? "bg-danger-subtle border-danger text-danger"
                      : "bg-surface-raised border-border text-text-primary"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {isSuccess && (
                  <span className="w-2 h-2 rounded-full bg-success shrink-0" />
                )}
                {isError && (
                  <span className="w-2 h-2 rounded-full bg-danger shrink-0" />
                )}
                {isUndo && (
                  <span className="w-2 h-2 rounded-full bg-warning animate-pulse shrink-0" />
                )}
                <span className="text-body-sm font-semibold truncate font-heading">
                  {t.message}
                </span>
              </div>

              {t.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    void Promise.resolve(t.onAction?.()).catch(
                      (err: unknown) => {
                        reportError(err, "Toast.onAction");
                      },
                    );
                  }}
                  className="shrink-0 text-caption font-bold px-3 py-1.5 rounded-md bg-accent text-white hover:bg-accent-hover active:scale-95 transition-all min-h-[44px] flex items-center justify-center select-none"
                >
                  {t.actionLabel || "ঠিক আছে"}
                </button>
              )}

              {/* Linear shrinking progress bar for 6s undo */}
              {isUndo && (
                <div
                  className="absolute bottom-0 left-0 right-0 h-1 bg-warning/80 origin-left animate-shrink-line"
                  style={{ animationDuration: `${t.durationMs}ms` }}
                />
              )}
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be inside ToastProvider");
  return ctx;
}

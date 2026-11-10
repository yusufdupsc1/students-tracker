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
import { ToastViewport } from "../components/molecules/ToastViewport";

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

  const handleAction = useCallback((toast: ToastItem) => {
    void Promise.resolve(toast.onAction?.()).catch((err: unknown) => {
      reportError(err, "Toast.onAction");
    });
  }, []);

  return (
    <ToastContext.Provider value={{ show, showUndo }}>
      {children}
      <ToastViewport toasts={toasts} onAction={handleAction} />
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be inside ToastProvider");
  return ctx;
}

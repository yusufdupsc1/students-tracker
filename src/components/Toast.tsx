import {
  createContext,
  useContext,
  useState,
  useCallback,
  type ReactNode,
} from "react";

type Toast = {
  id: number;
  message: string;
  type?: "success" | "error" | "info";
  onClick?: () => void;
};

const ToastContext = createContext<{
  show: (
    msg: string,
    type?: Toast["type"],
    onClick?: () => void,
  ) => void;
} | null>(null);

let idCounter = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const show = useCallback(
    (
      message: string,
      type: Toast["type"] = "info",
      onClick?: () => void,
    ) => {
      const id = ++idCounter;
      setToasts((t) => [...t, { id, message, type, onClick }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
    },
    [],
  );

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      <div
        className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 items-center pointer-events-none"
        aria-live="polite"
        aria-atomic="true"
        role="status"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role="alert"
            onClick={t.onClick}
            className={`px-5 py-3 rounded-2xl text-sm font-medium shadow-xl backdrop-blur border pointer-events-auto animate-slide-up ${
              t.onClick ? "cursor-pointer hover:scale-105 active:scale-95 transition-transform" : ""
            } ${
              t.type === "success"
                ? "bg-emerald-600 text-white border-emerald-700"
                : t.type === "error"
                  ? "bg-red-600 text-white border-red-700"
                  : "bg-gray-900 text-white border-gray-800"
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be inside ToastProvider");
  return ctx;
}

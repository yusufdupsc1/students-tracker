export interface ToastBannerProps {
  readonly message: string;
  readonly type: "success" | "error" | "info" | "undo";
  readonly actionLabel?: string | undefined;
  readonly onAction?: (() => void) | undefined;
  readonly durationMs?: number | undefined;
}

/**
 * Pure presentation toast notification molecule using semantic surface & feedback tokens.
 */
export function ToastBanner({
  message,
  type,
  actionLabel = "ঠিক আছে",
  onAction,
  durationMs = 4000,
}: ToastBannerProps) {
  const isUndo = type === "undo";
  const isSuccess = type === "success";
  const isError = type === "error";

  return (
    <div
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
          {message}
        </span>
      </div>

      {onAction && (
        <button
          type="button"
          onClick={onAction}
          className="shrink-0 text-caption font-bold px-3 py-1.5 rounded-md bg-accent text-white hover:bg-accent-hover active:scale-95 transition-all min-h-[44px] flex items-center justify-center select-none"
        >
          {actionLabel}
        </button>
      )}

      {isUndo && (
        <div
          className="absolute bottom-0 left-0 right-0 h-1 bg-warning/80 origin-left animate-shrink-line"
          style={{ animationDuration: `${durationMs}ms` }}
        />
      )}
    </div>
  );
}

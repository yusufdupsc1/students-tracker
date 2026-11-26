import { useRef, useEffect, useCallback, useMemo } from "react";

export interface DebouncedCallback<A extends unknown[]> {
  (...args: A): void;
  flush: () => void;
  cancel: () => void;
  pending: () => boolean;
}

export interface DebouncedCallbackOptions {
  /** Flush pending invocation when the component unmounts (default: true). */
  flushOnUnmount?: boolean;
  /** Flush pending invocation on `visibilitychange` (hidden) and `pagehide` (default: true). */
  flushOnHide?: boolean;
}

/**
 * Returns a debounced callback with `.flush()`, `.cancel()`, and `.pending()`.
 * By default, any pending call is automatically flushed on unmount, pagehide,
 * and visibilitychange -> hidden so rapid teacher edits are never silently lost.
 */
export function useDebouncedCallback<A extends unknown[]>(
  cb: (...args: A) => void,
  delay = 500,
  options: DebouncedCallbackOptions = {},
): DebouncedCallback<A> {
  const { flushOnUnmount = true, flushOnHide = true } = options;
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pendingArgsRef = useRef<A | null>(null);
  const cbRef = useRef(cb);

  useEffect(() => {
    cbRef.current = cb;
  }, [cb]);

  const cancel = useCallback(() => {
    if (timerRef.current !== undefined) {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
    pendingArgsRef.current = null;
  }, []);

  const flush = useCallback(() => {
    if (timerRef.current !== undefined) {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
    const args = pendingArgsRef.current;
    if (args !== null) {
      pendingArgsRef.current = null;
      cbRef.current(...args);
    }
  }, []);

  useEffect(() => {
    if (!flushOnHide || typeof document === "undefined") return;
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        flush();
      }
    };
    const onPageHide = () => {
      flush();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [flushOnHide, flush]);

  useEffect(() => {
    return () => {
      if (flushOnUnmount) {
        flush();
      } else {
        cancel();
      }
    };
  }, [flushOnUnmount, flush, cancel]);

  return useMemo(() => {
    const fn = ((...args: A) => {
      if (timerRef.current !== undefined) {
        clearTimeout(timerRef.current);
      }
      pendingArgsRef.current = args;
      timerRef.current = setTimeout(() => {
        timerRef.current = undefined;
        const latest = pendingArgsRef.current;
        pendingArgsRef.current = null;
        if (latest !== null) {
          cbRef.current(...latest);
        }
      }, delay);
    }) as DebouncedCallback<A>;

    fn.flush = flush;
    fn.cancel = cancel;
    fn.pending = () => pendingArgsRef.current !== null;
    return fn;
  }, [delay, flush, cancel]);
}

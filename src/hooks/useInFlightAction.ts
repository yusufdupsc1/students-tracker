import { useCallback, useRef, useState } from "react";

export interface InFlightActionState<TArgs extends unknown[], TResult> {
  /** Reactive flag suitable for binding `disabled={inFlight}` on buttons. */
  inFlight: boolean;
  /** Synchronously checks whether an invocation is currently executing. */
  isInFlight: () => boolean;
  /**
   * Executes `fn` while holding a synchronous `ref` lock so rapid double-clicks
   * within a single animation frame cannot trigger duplicate side effects.
   * Returns `undefined` when skipped due to an already in-flight execution.
   */
  run: (...args: TArgs) => Promise<TResult | undefined>;
}

/**
 * Guards async or synchronous UI actions (save, delete, import, print) against
 * rapid double-clicks and concurrent re-submissions.
 */
export function useInFlightAction<TArgs extends unknown[] = [], TResult = void>(
  fn: (...args: TArgs) => Promise<TResult> | TResult,
): InFlightActionState<TArgs, TResult> {
  const lockRef = useRef(false);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const [inFlight, setInFlight] = useState(false);

  const isInFlight = useCallback(() => lockRef.current, []);

  const run = useCallback(
    async (...args: TArgs): Promise<TResult | undefined> => {
      if (lockRef.current) {
        return undefined;
      }
      lockRef.current = true;
      setInFlight(true);
      try {
        return await fnRef.current(...args);
      } finally {
        lockRef.current = false;
        setInFlight(false);
      }
    },
    [],
  );

  return { inFlight, isInFlight, run };
}

/**
 * Guards `window.print()` buttons against accidental double-clicks that open
 * duplicate OS print dialogs. Releases when `afterprint` fires or after a short cooldown.
 */
export function usePrintAction(cooldownMs = 400) {
  return useInFlightAction(
    () =>
      new Promise<void>((resolve) => {
        let settled = false;
        let timerId: number | undefined;
        const finish = () => {
          if (settled) return;
          settled = true;
          if (timerId !== undefined) {
            window.clearTimeout(timerId);
          }
          window.removeEventListener("afterprint", finish);
          resolve();
        };
        window.addEventListener("afterprint", finish, { once: true });
        try {
          window.print();
        } finally {
          timerId = window.setTimeout(finish, cooldownMs);
        }
      }),
  );
}

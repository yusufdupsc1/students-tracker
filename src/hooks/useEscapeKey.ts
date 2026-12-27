import { useEffect } from "react";

/**
 * Invokes `onEscape` whenever the user presses the Escape key while `active` is true.
 * Shared across modal dialogs to guarantee consistent Escape-key dismissal.
 */
export function useEscapeKey(onEscape: () => void, active = true): void {
  useEffect(() => {
    if (!active) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onEscape();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [active, onEscape]);
}

import { useEffect, useState } from "react";

export interface OnlineStatusState {
  readonly isOffline: boolean;
  readonly justReconnected: boolean;
  readonly dismissed: boolean;
  readonly dismiss: () => void;
}

/**
 * Tracks browser online/offline transitions and temporary reconnection badge.
 */
export function useOnlineStatus(): OnlineStatusState {
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false,
  );
  const [justReconnected, setJustReconnected] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const handleOnline = () => {
      setIsOffline(false);
      setDismissed(false);
      setJustReconnected(true);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setJustReconnected(false), 3500);
    };

    const handleOffline = () => {
      setIsOffline(true);
      setJustReconnected(false);
      setDismissed(false);
      if (timer) clearTimeout(timer);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (timer) clearTimeout(timer);
    };
  }, []);

  return {
    isOffline,
    justReconnected,
    dismissed,
    dismiss: () => setDismissed(true),
  };
}

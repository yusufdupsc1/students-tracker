import { useCallback, useState, useSyncExternalStore } from "react";
import { reportError } from "../lib/errorReporter";
import {
  getPwaInstallSnapshot,
  subscribePwaInstall,
  triggerPwaInstall,
} from "../lib/pwaInstall";

const DISMISS_KEY = "pwa-install-dismissed";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function readInitialDismissed(): boolean {
  try {
    const dismissedUntil = localStorage.getItem(DISMISS_KEY);
    return Boolean(dismissedUntil && Number(dismissedUntil) > Date.now());
  } catch (err) {
    reportError(err, "useInstallPrompt.readDismissal");
    return false;
  }
}

export function useInstallPrompt() {
  const snapshot = useSyncExternalStore(
    subscribePwaInstall,
    getPwaInstallSnapshot,
    getPwaInstallSnapshot,
  );
  const [dismissed, setDismissed] = useState<boolean>(readInitialDismissed);

  const install = useCallback(async () => {
    return triggerPwaInstall();
  }, []);

  const dismiss = useCallback(() => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now() + SEVEN_DAYS_MS));
    } catch (err) {
      reportError(err, "useInstallPrompt.saveDismissal");
    }
  }, []);

  const canPrompt = snapshot.deferredPrompt !== null;

  return {
    visible: !snapshot.isStandalone && !dismissed && canPrompt,
    canPrompt,
    isStandalone: snapshot.isStandalone,
    isIos: snapshot.isIos,
    install,
    dismiss,
  };
}

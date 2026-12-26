import { reportError } from "./errorReporter";

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export interface PwaInstallSnapshot {
  readonly deferredPrompt: BeforeInstallPromptEvent | null;
  readonly isStandalone: boolean;
  readonly isIos: boolean;
}

type Listener = () => void;

const listeners = new Set<Listener>();
let initialized = false;
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let isStandalone = false;
let isIos = false;

function computeStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (window.navigator as unknown as { standalone?: boolean }).standalone ===
      true
  );
}

function computeIos(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

let cachedSnapshot: PwaInstallSnapshot = {
  deferredPrompt: null,
  isStandalone: false,
  isIos: false,
};

function emit(): void {
  cachedSnapshot = {
    deferredPrompt,
    isStandalone,
    isIos,
  };
  for (const fn of listeners) {
    fn();
  }
}

/**
 * Registers global beforeinstallprompt & appinstalled listeners at app startup
 * (before lazy routes hydrate) so early browser install events are never missed.
 */
export function initPwaInstallCapture(): void {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  isStandalone = computeStandalone();
  isIos = computeIos();
  cachedSnapshot = { deferredPrompt, isStandalone, isIos };

  window.addEventListener("beforeinstallprompt", (e: Event) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    emit();
  });

  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    isStandalone = true;
    emit();
  });
}

export function subscribePwaInstall(listener: Listener): () => void {
  initPwaInstallCapture();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPwaInstallSnapshot(): PwaInstallSnapshot {
  initPwaInstallCapture();
  return cachedSnapshot;
}

export async function triggerPwaInstall(): Promise<boolean> {
  if (!deferredPrompt) return false;
  try {
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    return choice.outcome === "accepted";
  } catch (err) {
    reportError(err, "pwaInstall.trigger");
    return false;
  } finally {
    deferredPrompt = null;
    emit();
  }
}

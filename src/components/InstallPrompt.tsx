import { useState, useEffect } from "react";
import { AppLogoMark } from "./Icons";
import { reportError } from "../lib/errorReporter";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // Check if already in standalone PWA mode
    const checkStandalone = () => {
      const isStandaloneMode =
        window.matchMedia("(display-mode: standalone)").matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone ===
          true;
      setIsStandalone(isStandaloneMode);
    };

    checkStandalone();

    // Check recent dismissal
    try {
      const dismissedUntil = localStorage.getItem("pwa-install-dismissed");
      if (dismissedUntil && Number(dismissedUntil) > Date.now()) {
        setDismissed(true);
      }
    } catch (err) {
      reportError(err, "InstallPrompt.readDismissal");
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      await deferredPrompt.userChoice;
    } catch (err) {
      reportError(err, "InstallPrompt.handleInstall");
    } finally {
      setDeferredPrompt(null);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      // Dismiss for 7 days
      localStorage.setItem(
        "pwa-install-dismissed",
        String(Date.now() + 7 * 24 * 60 * 60 * 1000),
      );
    } catch (err) {
      reportError(err, "InstallPrompt.saveDismissal");
    }
  };

  if (isStandalone || dismissed || !deferredPrompt) {
    return null;
  }

  return (
    <aside
      aria-label="অ্যাপ ইনস্টলেশন পরামর্শ"
      className="fixed bottom-20 xl:bottom-6 right-4 left-4 xl:left-auto xl:w-96 z-40 p-4 rounded-xl border border-border bg-surface-raised shadow-xl no-print animate-slide-up"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-lg bg-accent text-white flex items-center justify-center shrink-0 shadow-xs">
          <AppLogoMark size={24} />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-body-sm font-heading font-bold text-text-primary">
            হোম স্ক্রিনে যুক্ত করুন
          </h3>
          <p className="text-caption text-text-secondary mt-0.5">
            ইন্টারনেট ছাড়া যেকোনো সময় এক ক্লিকে খুলতে বেজখণ্ড ট্র্যাকার ইনস্টল করুন।
          </p>
          <div className="flex items-center gap-2 mt-3">
            <button
              type="button"
              onClick={() => {
                void handleInstall();
              }}
              className="px-3.5 py-2 rounded-md bg-accent text-white text-caption font-bold hover:bg-accent-hover active:scale-95 transition-all shadow-xs min-h-[44px]"
            >
              ইনস্টল করুন
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="px-3 py-2 rounded-md border border-border bg-surface text-text-secondary text-caption font-semibold hover:bg-surface-raised active:scale-95 transition-all min-h-[44px]"
            >
              পরে
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

import { AppLogoMark } from "../atoms/AppLogoMark";
import { Button } from "../atoms/Button";

export interface InstallPromptCardProps {
  readonly visible: boolean;
  readonly onInstall: () => void;
  readonly onDismiss: () => void;
}

/**
 * PWA installation suggestion banner molecule compositing brand mark and Button atoms.
 */
export function InstallPromptCard({
  visible,
  onInstall,
  onDismiss,
}: InstallPromptCardProps) {
  if (!visible) return null;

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
            <Button variant="primary" size="sm" onClick={onInstall}>
              ইনস্টল করুন
            </Button>
            <Button variant="secondary" size="sm" onClick={onDismiss}>
              পরে
            </Button>
          </div>
        </div>
      </div>
    </aside>
  );
}

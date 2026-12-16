import { useRef } from "react";
import { useDialogFocusTrap } from "../../hooks/useDialogFocusTrap";
import {
  ADMIN_SYSTEM_ITEM,
  BASE_SYSTEM_ITEMS,
  FLN_ANALYTICS_GROUP,
  STUDENT_GROUP,
  type NavItem,
} from "../../lib/layoutNavConfig";
import { CloseIcon } from "../atoms";
import { DarkModeToggle } from "../molecules/DarkModeToggle";
import { PwaInstallButton } from "./PwaInstallButton";
import { MobileNavGroups } from "./MobileNavGroups";

export interface MobileNavDrawerProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly filterNavItems: (items: NavItem[]) => NavItem[];
}

/**
 * Accessible mobile bottom navigation sheet organism with Escape dismissal,
 * 44px Close button, sticky header, print isolation, and Tab focus trap.
 */
export function MobileNavDrawer({
  isOpen,
  onClose,
  filterNavItems,
}: MobileNavDrawerProps) {
  const sheetRef = useRef<HTMLDivElement>(null);

  useDialogFocusTrap({
    active: isOpen,
    containerRef: sheetRef,
    onClose,
  });

  if (!isOpen) return null;

  const groups = [
    {
      id: "mobile-students",
      title: "শিক্ষার্থী ও আইডি",
      items: [
        STUDENT_GROUP.items[1],
        STUDENT_GROUP.items[2],
        STUDENT_GROUP.items[3],
      ].filter((item): item is NavItem => item !== undefined),
    },
    FLN_ANALYTICS_GROUP,
    {
      id: "mobile-system",
      title: "সিস্টেম ও ব্যাকআপ",
      items: [...BASE_SYSTEM_ITEMS, ADMIN_SYSTEM_ITEM],
    },
  ]
    .map((group) => ({ ...group, items: filterNavItems(group.items) }))
    .filter((group) => group.items.length > 0);

  return (
    <>
      <div
        className="print:hidden fixed inset-0 z-30 bg-gray-900/40 backdrop-blur-sm md:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={sheetRef}
        id="mobile-more-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mobile-more-sheet-title"
        className="print:hidden fixed bottom-0 inset-x-0 z-40 rounded-t-[2rem] px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl md:hidden animate-slide-up max-h-[85dvh] overflow-y-auto bg-surface text-text-primary border-t border-border"
      >
        <div className="sticky top-0 z-10 -mx-5 px-5 pt-1 pb-3 mb-2 bg-surface border-b border-border">
          <div className="w-10 h-1 rounded-full mx-auto mb-3 bg-border" />
          <div className="flex items-center justify-between gap-2">
            <h2
              id="mobile-more-sheet-title"
              className="font-heading font-bold text-text-primary text-base"
            >
              আরও টুলস ও সেটিংস
            </h2>
            <div className="flex items-center gap-2">
              <DarkModeToggle />
              <button
                type="button"
                onClick={onClose}
                aria-label="মেনু বন্ধ করুন"
                className="w-11 h-11 rounded-xl border border-border bg-bg-secondary text-text-primary hover:bg-bg-tertiary active:scale-95 transition-all flex items-center justify-center cursor-pointer"
              >
                <CloseIcon className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        <MobileNavGroups groups={groups} onNavigate={onClose} />

        <PwaInstallButton variant="drawer" />

        <button
          type="button"
          onClick={onClose}
          aria-label="মেনু বন্ধ করুন"
          className="mt-4 w-full min-h-[48px] py-3 rounded-2xl font-semibold transition-colors bg-bg-secondary text-text-primary hover:bg-bg-tertiary active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer"
        >
          <span>বন্ধ করুন</span>
        </button>
      </div>
    </>
  );
}

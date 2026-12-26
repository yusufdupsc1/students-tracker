import { useRef } from "react";
import { useDialogFocusTrap } from "../../hooks/useDialogFocusTrap";
import {
  ADMIN_SYSTEM_ITEM,
  BASE_SYSTEM_ITEMS,
  FLN_ANALYTICS_GROUP,
  STUDENT_GROUP,
  type NavItem,
} from "../../lib/layoutNavConfig";
import { DarkModeToggle } from "../molecules/DarkModeToggle";
import { PwaInstallButton } from "./PwaInstallButton";
import { MobileNavGroups } from "./MobileNavGroups";

export interface MobileNavDrawerProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly filterNavItems: (items: NavItem[]) => NavItem[];
}

/**
 * Accessible mobile bottom navigation sheet organism with Escape dismissal & Tab focus trap.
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
      items: [STUDENT_GROUP.items[1], STUDENT_GROUP.items[2]].filter(
        (item): item is NavItem => item !== undefined,
      ),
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
        className="fixed inset-0 z-30 bg-gray-900/30 backdrop-blur-sm md:hidden"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={sheetRef}
        id="mobile-more-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mobile-more-sheet-title"
        className="fixed bottom-0 inset-x-0 z-40 rounded-t-[2rem] p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-2xl md:hidden animate-slide-up max-h-[75vh] overflow-y-auto bg-surface text-text-primary border-t border-border"
      >
        <div className="w-10 h-1 rounded-full mx-auto mb-5 bg-border" />
        <div className="flex items-center justify-between mb-4">
          <h2
            id="mobile-more-sheet-title"
            className="font-heading font-bold text-text-primary text-base"
          >
            আরও টুলস ও সেটিংস
          </h2>
          <div className="flex items-center gap-2">
            <DarkModeToggle />
            <span className="text-xs text-text-tertiary font-mono font-medium">
              ESC
            </span>
          </div>
        </div>

        <MobileNavGroups groups={groups} onNavigate={onClose} />

        <PwaInstallButton variant="drawer" />

        <button
          type="button"
          onClick={onClose}
          aria-label="মেনু বন্ধ করুন"
          className="mt-4 w-full min-h-[48px] py-3 rounded-2xl font-semibold transition-colors bg-bg-secondary text-text-primary hover:bg-bg-tertiary flex items-center justify-center gap-2"
        >
          <span>বন্ধ করুন</span>
          <span className="text-xs bg-surface px-1.5 py-0.5 rounded font-mono font-bold">
            ESC
          </span>
        </button>
      </div>
    </>
  );
}

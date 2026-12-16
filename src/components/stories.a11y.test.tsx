import { type ComponentType } from "react";
import { composeStories } from "@storybook/react";
import { cleanup, render } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it } from "vitest";

import * as AppLogoStories from "./atoms/AppLogo.stories";
import * as BadgeStories from "./atoms/Badge.stories";
import * as ButtonStories from "./atoms/Button.stories";
import * as CardStories from "./atoms/Card.stories";
import * as EmptyIllustrationStories from "./atoms/EmptyIllustration.stories";
import * as FormControlsStories from "./atoms/FormControls.stories";
import * as IconsStories from "./atoms/Icons.stories";
import * as LiveClockStories from "./atoms/LiveClock.stories";
import * as PageLoaderStories from "./atoms/PageLoader.stories";
import * as ThemeToggleButtonStories from "./atoms/ThemeToggleButton.stories";

import * as AttendanceStatusGroupStories from "./molecules/AttendanceStatusGroup.stories";
import * as BottomNavStories from "./molecules/BottomNav.stories";
import * as ClassPhaseProgressRowStories from "./molecules/ClassPhaseProgressRow.stories";
import * as CommandPaletteOptionStories from "./molecules/CommandPaletteOption.stories";
import * as ConflictResolverDialogStories from "./molecules/ConflictResolverDialog.stories";
import * as DarkModeToggleStories from "./molecules/DarkModeToggle.stories";
import * as EmptyStateStories from "./molecules/EmptyState.stories";
import * as ErrorFallbackCardStories from "./molecules/ErrorFallbackCard.stories";
import * as FlnSummaryCardStories from "./molecules/FlnSummaryCard.stories";
import * as InstallPromptCardStories from "./molecules/InstallPromptCard.stories";
import * as ModalDialogStories from "./molecules/ModalDialog.stories";
import * as NumericStepperStories from "./molecules/NumericStepper.stories";
import * as OfflineBannerStories from "./molecules/OfflineBanner.stories";
import * as ReportFlnProgressGridStories from "./molecules/ReportFlnProgressGrid.stories";
import * as ReportGradeLegendStories from "./molecules/ReportGradeLegend.stories";
import * as ReportMarksTableStories from "./molecules/ReportMarksTable.stories";
import * as SignatureFooterStories from "./molecules/SignatureFooter.stories";
import * as ToastBannerStories from "./molecules/ToastBanner.stories";
import * as ToastViewportStories from "./molecules/ToastViewport.stories";
import * as VirtualListStories from "./molecules/VirtualList.stories";

const STORY_MODULES = {
  AppLogo: AppLogoStories,
  Badge: BadgeStories,
  Button: ButtonStories,
  Card: CardStories,
  EmptyIllustration: EmptyIllustrationStories,
  FormControls: FormControlsStories,
  Icons: IconsStories,
  LiveClock: LiveClockStories,
  PageLoader: PageLoaderStories,
  ThemeToggleButton: ThemeToggleButtonStories,
  AttendanceStatusGroup: AttendanceStatusGroupStories,
  BottomNav: BottomNavStories,
  ClassPhaseProgressRow: ClassPhaseProgressRowStories,
  CommandPaletteOption: CommandPaletteOptionStories,
  ConflictResolverDialog: ConflictResolverDialogStories,
  DarkModeToggle: DarkModeToggleStories,
  EmptyState: EmptyStateStories,
  ErrorFallbackCard: ErrorFallbackCardStories,
  FlnSummaryCard: FlnSummaryCardStories,
  InstallPromptCard: InstallPromptCardStories,
  ModalDialog: ModalDialogStories,
  NumericStepper: NumericStepperStories,
  OfflineBanner: OfflineBannerStories,
  ReportFlnProgressGrid: ReportFlnProgressGridStories,
  ReportGradeLegend: ReportGradeLegendStories,
  ReportMarksTable: ReportMarksTableStories,
  SignatureFooter: SignatureFooterStories,
  ToastBanner: ToastBannerStories,
  ToastViewport: ToastViewportStories,
  VirtualList: VirtualListStories,
};

function hasTouchTargetToken(el: Element): boolean {
  const cls = el.getAttribute("class") ?? "";
  return /(min-h-\[(4[4-9]|[5-9]\d|[1-9]\d{2,})px\]|h-(11|12|14)|min-w-\[(4[4-9]|[5-9]\d|[1-9]\d{2,})px\])/.test(
    cls,
  );
}

describe("Storybook Atoms & Molecules — Light/Dark Axe A11y & 44px Touch Targets", () => {
  afterEach(() => {
    cleanup();
    document.documentElement.classList.remove("dark");
  });

  for (const [moduleName, moduleExports] of Object.entries(STORY_MODULES)) {
    const composed = composeStories(
      moduleExports as Parameters<typeof composeStories>[0],
    ) as Record<string, ComponentType>;
    for (const [storyName, Story] of Object.entries(composed)) {
      for (const theme of ["light", "dark"] as const) {
        it(`${moduleName}/${storyName} (${theme}, bn) passes axe-core and >= 44px touch targets`, async () => {
          document.documentElement.classList.toggle("dark", theme === "dark");
          const { container } = render(
            <div lang="bn" className={theme === "dark" ? "dark" : ""}>
              <Story />
            </div>,
          );

          const interactive = container.querySelectorAll(
            'button, input:not([type="checkbox"]):not([type="radio"]), select, [role="radio"]',
          );
          for (const el of Array.from(interactive)) {
            expect(
              hasTouchTargetToken(el),
              `Expected >= 44px touch target class on <${el.tagName.toLowerCase()}> in ${moduleName}/${storyName}`,
            ).toBe(true);
          }

          const results = await axe.run(container, {
            rules: {
              // Color contrast checks require real CSS computed styles unavailable in jsdom;
              // contrast is verified separately by scripts/verify-contrast.mjs & Playwright.
              "color-contrast": { enabled: false },
              region: { enabled: false },
            },
          });
          expect(results.violations).toEqual([]);
        });
      }
    }
  }
});

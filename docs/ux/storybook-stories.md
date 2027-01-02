# Component Storybook Catalog — Flagship Teacher Interactions

**Project**: students-tracker (Bejkhonda Government Primary School)  
**Standard**: Storybook CSF 3.0 (Component Story Format) with Interaction Testing (`@storybook/addon-interactions`, `play` functions).  
**Adheres to**: The Flagship Design Constitution, WCAG 2.2 AAA Standards & Bengali-First Typography.

---

## 1. Mobile Bottom Navigation (`BottomNav.stories.tsx`)

```typescript
import type { Meta, StoryObj } from "@storybook/react";
import { userEvent, within, expect } from "@storybook/test";
import { BottomNav } from "../src/components/BottomNav";

const meta: Meta<typeof BottomNav> = {
  title: "Navigation/BottomNav",
  component: BottomNav,
  parameters: {
    viewport: { defaultViewport: "mobile1" }, // 360x640 Android
    layout: "fullscreen",
  },
};
export default meta;

type Story = StoryObj<typeof BottomNav>;

export const DefaultRosterActive: Story = {
  args: {
    currentPath: "/app/roster",
    outboxCount: 0,
    isOffline: false,
  },
};

export const OfflineWithPendingSync: Story = {
  args: {
    currentPath: "/app/data-entry",
    outboxCount: 4,
    isOffline: true,
  },
};

export const OpenMoreDrawerInteraction: Story = {
  args: {
    currentPath: "/app",
    outboxCount: 0,
    isOffline: false,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const moreBtn = canvas.getByRole("button", { name: /আরও/i });
    await expect(moreBtn).toBeInTheDocument();
    await userEvent.click(moreBtn);
    // Verifies bottom sheet drawer opens with FLN & MTR items
    const flnLink = await canvas.findByText(/FLN ককপিট/i);
    await expect(flnLink).toBeVisible();
  },
};
```

---

## 2. Touch-Optimized Numeric Stepper (`NumericStepper.stories.tsx`)

```typescript
import type { Meta, StoryObj } from "@storybook/react";
import { userEvent, within, expect } from "@storybook/test";
import { NumericStepper } from "../src/components/NumericStepper";

const meta: Meta<typeof NumericStepper> = {
  title: "Inputs/NumericStepper",
  component: NumericStepper,
  parameters: { layout: "centered" },
};
export default meta;

type Story = StoryObj<typeof NumericStepper>;

export const DefaultMark: Story = {
  args: {
    value: 42,
    min: 0,
    max: 50,
    step: 1,
    unitBn: "নম্বর",
    labelBn: "বাংলা ১ম পত্র",
  },
};

export const BoundaryClampedAtMax: Story = {
  args: {
    value: 50,
    min: 0,
    max: 50,
    step: 1,
    unitBn: "নম্বর",
    labelBn: "পূর্ণমান স্পর্শ করেছে",
  },
};

export const IncrementInteraction: Story = {
  args: {
    value: 39,
    min: 0,
    max: 50,
    step: 1,
    onChange: () => {},
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const plusBtn = canvas.getByRole("button", { name: /\+১/i });
    await userEvent.click(plusBtn);
    const input = canvas.getByRole("textbox");
    await expect(input).toHaveValue("৪০"); // Bengali numeral formatted
  },
};
```

---

## 3. Persistent 6s Undo Toast (`UndoToast.stories.tsx`)

```typescript
import type { Meta, StoryObj } from "@storybook/react";
import { userEvent, within, expect } from "@storybook/test";
import { UndoToast } from "../src/components/UndoToast";

const meta: Meta<typeof UndoToast> = {
  title: "Feedback/UndoToast",
  component: UndoToast,
  parameters: { layout: "bottom" },
};
export default meta;

type Story = StoryObj<typeof UndoToast>;

export const MarkDeletionActive: Story = {
  args: {
    messageBn: "রোল ০৫ (সুমাইয়া আক্তার)-এর নম্বর মুছে ফেলা হয়েছে",
    actionLabelBn: "পূর্বাবস্থায় আনুন",
    durationMs: 6000,
    onUndo: () => console.log("Undo triggered"),
  },
};

export const TeacherUndoInteraction: Story = {
  args: {
    messageBn: "৩য় শ্রেণির হাজিরা ড্রাফট বাতিল করা হয়েছে",
    actionLabelBn: "পূর্বাবস্থায় আনুন",
    durationMs: 6000,
    onUndo: () => console.log("Rollback restored"),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const undoBtn = canvas.getByRole("button", { name: /পূর্বাবস্থায় আনুন/i });
    await expect(undoBtn).toBeVisible();
    await userEvent.click(undoBtn);
    const confirmedText = await canvas.findByText(/পুনরুদ্ধার সম্পন্ন/i);
    await expect(confirmedText).toBeInTheDocument();
  },
};
```

---

## 4. Top Offline & Sync Health Banner (`OfflineBanner.stories.tsx`)

```typescript
import type { Meta, StoryObj } from "@storybook/react";
import { OfflineBanner } from "../src/components/OfflineBanner";

const meta: Meta<typeof OfflineBanner> = {
  title: "Feedback/OfflineBanner",
  component: OfflineBanner,
};
export default meta;

type Story = StoryObj<typeof OfflineBanner>;

export const OfflineActive: Story = {
  args: {
    isOffline: true,
    pendingOutboxCount: 5,
    lastSyncTime: "আজ দুপুর ২:১৫",
  },
};

export const BackOnlineSyncing: Story = {
  args: {
    isOffline: false,
    isSyncing: true,
    pendingOutboxCount: 2,
    lastSyncTime: "এইমাত্র",
  },
};

export const SyncedAllClear: Story = {
  args: {
    isOffline: false,
    isSyncing: false,
    pendingOutboxCount: 0,
    lastSyncTime: "এইমাত্র",
  },
};
```

---

## 5. Conflict Resolution Dialog (`ConflictResolverDialog.stories.tsx`)

```typescript
import type { Meta, StoryObj } from "@storybook/react";
import { ConflictResolverDialog } from "../src/components/ConflictResolverDialog";

const meta: Meta<typeof ConflictResolverDialog> = {
  title: "Modals/ConflictResolverDialog",
  component: ConflictResolverDialog,
  parameters: { layout: "fullscreen" },
};
export default meta;

type Story = StoryObj<typeof ConflictResolverDialog>;

export const ThreeWayMarkConflict: Story = {
  args: {
    studentNameBn: "তাহমিনা আক্তার (রোল ১৪)",
    subjectNameBn: "গণিত",
    localValue: "৪৫",
    localTeacherBn: "আপনি (আজ দুপুর ১২:৪০)",
    remoteValue: "৪২",
    remoteTeacherBn: "সহকারী শিক্ষক মো: রফিকুল ইসলাম (আজ দুপুর ১২:৪৫)",
    onResolve: (chosen) => console.log("Resolved with:", chosen),
  },
};
```

# Flagship Design QA Manual Checklist & Defect Protocol

**Version:** 1.3.0  
**Status:** Mandatory Pre-Release Quality Gate  
**Authority:** Design QA & Accessibility Lead (Gatekeeper)  
**Rule:** Zero tolerance for visual defects, contrast failures, clipping, or unhandled offline states. P0 and P1 defects strictly **BLOCK** deployment.

---

## 1. Release Verification Protocol (Pre-Release Checklist)

Every release candidate must pass all nine verification gates detailed below across real physical hardware and simulated accessibility modes.

```
       ┌────────────────────────────────────────────────────────┐
       │             MANUAL RELEASE GATES (M1 - M9)              │
       └────────────────────────────────────────────────────────┘
            │                                              │
            ▼                                              ▼
   [Keyboard Navigation]                         [Screen Readers]
   - Focus ring visibility                       - TalkBack (Android 13+)
   - 0 tab traps, Skip link                      - VoiceOver (iOS 17+)
   - Escape to close dialogs                     - 3 Core Flows verified
            │                                              │
            ▼                                              ▼
   [Reflow & Dynamic Text]                       [Device Matrix]
   - 200% browser zoom                           - Portrait & Landscape
   - 200% OS font scaling                        - Low-end Android (2GB RAM)
   - Zero horizontal overflow                    - iPhone notch safe areas
            │                                              │
            ▼                                              ▼
   [Power & Motion]                              [Offline PWA Visuals]
   - prefers-reduced-motion                      - Airplane mode transitions
   - Shimmer/pulse disabled                      - Queued outbox badges
   - 0 layout jank on low-power                  - Install prompt & splash
```

---

### M1. Keyboard-Only Navigation Pass (Desktop & Tablet)
*Goal: 100% functionality without a pointing device or touch screen.*

- [ ] **Skip Links:** On first `Tab` keystroke on any page, a visible "মূল কন্টেন্টে যান" (Skip to main content) link appears with `var(--color-focus-outline)` ring and takes focus directly to `<main id="main-content">`.
- [ ] **Visible Focus Rings:** Every interactive element (`<button>`, `<a>`, `<input>`, `<select>`, `role="button"`) exhibits a minimum 2px high-contrast outline (`oklch(44% 0.14 152)`) with a 2px offset. No `outline: none` without replacement.
- [ ] **Tab Order & Focus Trap:**
  - Tab order matches visual left-to-right, top-to-bottom reading order.
  - In modal dialogs (`StudentFormModal`, `ConflictResolverDialog`), focus is trapped inside the active modal. Pressing `Shift + Tab` on the first element wraps to the last.
- [ ] **Escape Dismissal:** Pressing `Escape` closes any open dialog, dropdown, or toast without losing previous background scroll position.
- [ ] **Numeric Steppers:** Arrow keys (`ArrowUp`, `ArrowDown`) decrement/increment marks in `NumericStepper` with proper `aria-valuenow` announcements.

---

### M2. Screen Reader Verification (TalkBack on Android & VoiceOver on iOS)
*Goal: Fluid Bengali speech synthesis and accessible semantics.*

Test the **3 Core User Flows**:
1. **Flow A (Authentication & Session):** Login with email/password -> receive live Bengali announcement -> land on Dashboard.
2. **Flow B (Attendance & FLN Rubric Scoring):** Select Class 2 -> Navigate through student roll list -> Use numeric stepper to log rubric score -> Verify optimistic save announcement.
3. **Flow C (Student History & Report Card Generation):** Search student by roll or name -> Open report card preview -> Verify marks summary and achievement badge announcement.

- [ ] **Labels & Announcements:**
  - All form controls have linked `<label>` or `aria-label` in grammatically natural Bengali.
  - Numeric stepper announces: *"নম্বর বাড়ান, বর্তমান মান: ১৫, সর্বোচ্চ: ২৫"*.
  - Live regions (`role="status"`, `aria-live="polite"`) announce sync status without interrupting user speech.
- [ ] **Semantic Structure:** Single `<h1>` per view, logical heading hierarchy (`h1` -> `h2` -> `h3`), tables announced with row/column headers.

---

### M3. 200% Browser Zoom Pass (Desktop & Tablet)
*Goal: Comply with WCAG 1.4.4 (Resize text) and WCAG 1.4.10 (Reflow at 320 CSS px).*

- [ ] **Reflow Behavior:** At 200% zoom on 1280px (simulating 640px viewport) and 400% zoom (simulating 320px viewport), the layout reflows into a single column.
- [ ] **Zero Horizontal Scroll:** No root horizontal scrollbar appears on any of the 10 key application screens.
- [ ] **No Text Truncation / Ellipsis Masking:** Critical data (student roll, marks, subject names, Bengali matras) remains fully legible and wraps naturally.

---

### M4. 200% OS Dynamic Type / Font Size Pass (Android & iOS)
*Goal: Graceful scaling under system accessibility text sizes.*

- [ ] Set OS Font Size to "Maximum / 200%" in Android Accessibility and iOS Display Settings.
- [ ] **Input Heights:** Form inputs and buttons expand vertically using fluid padding (`--density-input-py`) rather than fixed pixel heights.
- [ ] **Bengali Script Integrity:** Matras (মাত্রা), e-kar (ে), oi-kar (ৈ), u-kar (ু), and juktakkhor (যুক্তাক্ষর) do not collide with adjacent lines or get clipped by `overflow: hidden`. Line-height remains $\ge 1.65$.

---

### M5. Mobile Landscape Orientation (360×640 $\rightarrow$ 640×360)
*Goal: Unhindered operation when phones are tilted or clamped horizontally.*

- [ ] **Header / Bottom Nav Shrinkage:** Header collapses or becomes compact; sticky elements do not consume $>35\%$ of vertical viewport.
- [ ] **Modal Scrolling:** Dialogs set `max-h-[85vh]` with internal `overflow-y-auto` so action buttons ("সংরক্ষণ", "বাতিল") remain reachable.
- [ ] **Virtual List Adaptation:** `VirtualList` recalculates visible row indices on orientation change within 100ms.

---

### M6. Power-Saver / Reduced-Motion Animation Check
*Goal: Battery conservation and vestibulopathy prevention.*

- [ ] Toggle `prefers-reduced-motion: reduce` in browser/OS settings.
- [ ] **Zero Pulse / Spin / Shimmer:**
  - Skeleton shimmer animations turn into static subtle backgrounds (`opacity: 0.15`).
  - Loading spinners either freeze or transition instantly without continuous rotation.
  - Dialog popups appear immediately (`opacity: 1`, `transform: none`) without zoom/bounce transitions.
  - Offline sync pulse dot becomes static solid green/amber.

---

### M7. Offline / Online Network State Transitions
*Goal: Fulfill the Offline UX Contract under unstable rural cellular 2G/3G.*

- [ ] **Airplane Mode Entry:** Switch device to Airplane Mode. The `OfflineBanner` slides into view within 500ms stating *"অফলাইন মোড — ডেটা লোকাল ডিভাইসে সংরক্ষিত হচ্ছে"*.
- [ ] **Zero Input Blocking:** User can record attendance and enter rubric marks with 0 latency. Inputs never freeze or disable awaiting network response.
- [ ] **Outbox Counter:** Offline pending mutation counter increments accurately (e.g., *"৩টি পরিবর্তন পেন্ডিং"*).
- [ ] **Reconnection & Sync:** Restore connection. Status updates to *"সিঙ্ক হচ্ছে..."* with animated indicator, then flashes *"সকল ডেটা সফলভাবে সিঙ্ক হয়েছে"* before auto-dismissing after 4s.
- [ ] **Conflict Resolution:** If remote record timestamp is newer, `ConflictResolverDialog` triggers with field-level visual diff allowing user to choose *"আমার তথ্য রাখুন"* vs *"সার্ভার তথ্য গ্রহণ করুন"*.

---

### M8. PWA Install & Standalone Display Mode
*Goal: Native application look-and-feel on home screen launch.*

- [ ] **Install Prompt:** `InstallPrompt` banner displays cleanly on initial visit without obstructing primary action buttons; dismiss persists for 7 days.
- [ ] **Standalone Visuals:** App launched from Home Screen displays no browser chrome (address bar / footer navigation).
- [ ] **Safe Area Insets:** Content respects iOS notch and home-indicator bar via `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`.
- [ ] **Theme Color Matching:** Browser status bar matches `--color-surface` in light mode (`#ffffff`) and dark mode (`#111827`).

---

### M9. Real Low-End Hardware Verification
*Goal: 60fps responsiveness on $70–$100 Android smartphones (Walton Primo, Symphony, Redmi Go, 2GB RAM).*

- [ ] **Input Latency:** Typing in search or tapping marks steppers shows instantaneous visual feedback ($< 50\text{ms}$).
- [ ] **Memory Usage:** Heap memory stays below 60MB during 500-student roster scrolling.
- [ ] **Scroll Performance:** No dropped frames or stuttering when rapidly flicking through virtualized student tables.

---

## 2. Strict Defect Classification & Severity SLA

| Severity | Definition | Merging / Release Policy | SLA for Resolution |
| :--- | :--- | :--- | :--- |
| **P0 (Blocker)** | Contrast ratio $< 4.5:1$ on text, horizontal scroll on mobile, data loss offline, keyboard trap, uncaught exception, unusable at 200% zoom. | **STRICT MERGE BLOCKER.** Halts all production releases immediately. | Immediate ($\le 4\text{ hours}$) |
| **P1 (Critical)** | Touch target $< 44\text{px}$, Bengali font fallback / clipped matras, missing `alt` on informative media, broken focus ring, broken dark mode color. | **STRICT MERGE BLOCKER.** Must be resolved before tag/release. | $\le 24\text{ hours}$ |
| **P2 (Major)** | Non-critical animation glitch, sub-optimal layout spacing, minor microcopy ambiguity, performance budget warning ($< 10\%$ over). | Permitted in release with explicit Lead sign-off; must be scheduled in next sprint. | Next Release Cycle |
| **P3 (Minor)** | Minor visual inconsistency, cosmetic alignment discrepancy, subtle theme transition timing. | Non-blocking. Backlog queue. | Standard Priority |

---

## 3. Standard Defect Report Format

When logging a defect found during manual or automated QA, copy this template verbatim into the release issue tracker:

```markdown
### [DEF-###]: <Concise Bengali/English summary of failure>

- **Severity:** P0 | P1 | P2 | P3
- **Classification:** A11y / Contrast / Overflow / Offline UX / Touch Target / Typography
- **Hardware / OS:** e.g., Symphony Z45 (Android 12 Go), iPhone 13 (iOS 17.4), Desktop Chrome 124
- **Viewport & DPR:** e.g., 360x640 @ 2.0x DPR
- **Theme & Locale:** Light / Dark | bn-BD / en-US
- **Component / Token at Fault:** e.g., `NumericStepper.tsx` / `--color-text-secondary`
- **Expected Behavior:** Specific constitutional requirement (e.g., WCAG AAA 7:1 contrast, 48px touch target).
- **Actual Behavior:** What actually occurred (e.g., measured 3.2:1 contrast ratio, 36px touch height).
- **Reproduction Steps:**
  1. Open route `/app/fln-rubric`
  2. Switch to Dark Mode in Settings
  3. Inspect numeric stepper button "কমান"
- **Screenshot / Evidence:** `[attached link or file]`
- **Blocking Status:** MERGE BLOCKED (for P0/P1) / MERGE PERMITTED (for P2/P3)
```

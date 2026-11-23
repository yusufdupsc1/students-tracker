# UI Audit & Design Token Inventory Report
**Project:** students-tracker (Bejkhonda Government Primary School)  
**Role:** Design System Architect / Design Director  
**Date:** 2026-11-23  
**Status:** Step 1 Completed — Awaiting Architecture Approval Before Token Layer Generation

---

## 1. Executive Summary & Audit Scope
An automated inventory of all UI styling in `src/` was conducted using `scripts/audit-ui-inventory.mjs`. The codebase exhibits substantial visual fragmentation resulting from uncoordinated Tailwind utility usage:
- **61 hardcoded hex colors** and **28 distinct RGB/RGBA values** in CSS and inline rules.
- **237 unique Tailwind color classes**, with rampant duplication across competing neutral palettes (`slate` vs `gray`) and brand greens (`emerald` vs `bd-green` vs `teal`).
- **356 occurrences of `text-xs` (12px)** and **312 occurrences of `text-sm` (14px)**, frequently shrinking Bengali text below the 16px/17px accessible threshold.
- **63 padding classes** and **34 margin classes**, with 121 occurrences of off-rhythm spacing (`py-1.5` = 6px, `py-2.5` = 10px) violating the 8px layout rhythm.
- **10 distinct shadow classes** mixing green ambient tints (`shadow-soft`) with standard gray shadows.

---

## 2. Inconsistency & Duplication Matrix

### A. Color Inconsistencies (Top Duplicates & Near-Duplicates)
| Role | Competing Values in Source | Occurrences | Defect / Inconsistency | Proposed W3C Token |
|---|---|---|---|---|
| **Primary Text** | `text-gray-900`<br>`text-slate-900`<br>`text-[#0f172a]` | 124x<br>18x<br>8x | Visual dissonance across dark text | `color.text.primary`<br>`oklch(18% 0.015 150)` (18.75:1 AAA) |
| **Secondary Text** | `text-slate-700`<br>`text-gray-700`<br>`text-gray-600` | 132x<br>37x<br>48x | Uncontrolled gray vs slate drift | `color.text.secondary`<br>`oklch(40% 0.02 150)` (9.12:1 AAA) |
| **Tertiary / Muted** | `text-gray-500`<br>`text-slate-500`<br>`text-gray-400`<br>`text-slate-400` | 77x<br>16x<br>37x<br>25x | Low contrast drift (some drop below 4.5:1) | `color.text.tertiary`<br>`oklch(56% 0.02 150)` (4.61:1 AA) |
| **Brand Bottle Green** | `text-emerald-800`<br>`text-emerald-700`<br>`text-bd-green-700`<br>`text-bd-green-800`<br>`bg-[#052e16]` | 23x<br>23x<br>22x<br>18x<br>3x | 5 different greens representing Bangladesh Flag | `color.brand.accent`<br>`oklch(44% 0.14 152)` (7.10:1 AAA) |
| **Hairline Borders** | `border-gray-200`<br>`border-gray-100`<br>`border-gray-300`<br>`border-slate-200` | 77x<br>41x<br>26x<br>14x | Inconsistent card and table borders | `color.border.default`<br>`oklch(88% 0.01 150)` |
| **Danger / Flag Red** | `text-rose-600`<br>`text-red-700`<br>`bg-[#f42a41]`<br>`text-bd-red-700` | 31x<br>14x<br>4x<br>8x | Unharmonized warning/error red shades | `color.semantic.danger`<br>`oklch(52% 0.22 28)` (6.03:1 AA) |

---

### B. Typography & Font Size Inconsistencies
| Category | Measured Usage | Defect & Real-World Impact on Bengali Teachers | Proposed Flagship Fluid Token |
|---|---|---|---|
| **Micro / Overline** | 38x `text-micro`, 9x `text-overline`, 14x arbitrary `text-[9px]`/`text-[10px]` | Previously unstandardized arbitrary pixel classes | `typography.scale.micro` (10px)<br>`typography.scale.overline` (11px) |
| **Caption / Labels** | 356x `text-xs` (12px), 312x `text-sm` (14px) | Teachers on small Android screens struggle to read marks | `typography.scale.caption` (12px)<br>`typography.scale.body-sm` (14px) |
| **Body Text** | Only 26x `text-base` (16px) | Severe underuse of accessible 16px body text; conjuncts (ক্ষ, জ্ঞ, ষ্ণ) cramped | `typography.scale.body` (clamp 16px–17px, line-height 1.65) |
| **Headings** | 33x `text-lg`, 11x `text-xl`, 32x `text-2xl`, 21x `text-3xl`, 6x `text-4xl` | Rigid breakpoint jumping instead of smooth fluid scaling | `typography.scale.title` (18px)<br>`h3` (20px)<br>`h2` (24px)<br>`h1` (30px)<br>`display` (36px+) |

---

### C. Spacing Rhythm & Base Unit Violations
- **Base Unit Requirement**: 4px base unit with 8px layout rhythm.
- **Identified Violations**:
  - `py-1.5` (62 occurrences = 6px) — off-grid.
  - `py-2.5` (59 occurrences = 10px) — off-grid.
  - `px-3.5` (18 occurrences = 14px) — off-grid.
- **Proposed Standard**: Standardize strictly to `0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96` px.

---

### D. Border Radius Fragmentation
- Current usage: `rounded-xl` (155x), `rounded-full` (125x), `rounded-2xl` (74x), `rounded-lg` (63x), `rounded-md` (13x), `rounded-3xl` (8x).
- **Inconsistency**: Inconsistent border-radius across dialogs and input fields (some inputs use `rounded-md` = 6px, others use `rounded-xl` = 12px or `rounded-2xl` = 16px).
- **Proposed 5-Tier Radius Hierarchy**:
  - `radius.sm`: 4px (Badges, tags, checkboxes)
  - `radius.md`: 8px (Input fields, buttons, dropdown selects)
  - `radius.lg`: 12px (Cards, modal dialogs, table containers)
  - `radius.xl`: 16px (Cockpit panels, hero containers)
  - `radius.full`: 9999px (Pills, search inputs, avatars)

---

### E. Shadows & Elevation Inconsistencies
- Current usage: 10 different shadow classes (`shadow`, `shadow-sm`, `shadow-xs`, `shadow-soft`, `shadow-md`, `shadow-lg`, `shadow-xl`, `shadow-2xs`, `shadow-2xl`).
- **Defect**: Cards on the dashboard use green-tinted ambient glow (`shadow-soft`: `rgba(6, 78, 59, 0.08)`), while modals and settings cards use standard Tailwind gray drop shadows, causing visual friction.
- **Proposed Elevation System**:
  - `shadow.xs`: 0 1px 2px (subtle card borders)
  - `shadow.sm`: 0 1px 3px (raised cards)
  - `shadow.md`: 0 4px 6px (dropdown menus & popovers)
  - `shadow.lg`: 0 10px 15px (modals & sheets)
  - `shadow.xl`: 0 20px 25px (command palette & alerts)

---

### F. Z-Index Layering Fragmentation
- Current usage: Uncoordinated values (`z-10`, `z-20`, `z-30`, `z-40`, `z-50`, `focus:z-[100]`).
- **Proposed Semantic Stack**:
  1. Base content: `z-0`
  2. Sticky headers / table headers: `z-10`
  3. Dropdowns & popovers: `z-20`
  4. Drawer / Mobile sheet: `z-30`
  5. Modal Dialogs: `z-40`
  6. Toasts & Notifications: `z-50`
  7. Keyboard Skip Link: `z-100`

---

## 3. Visual Audit Screenshots (360, 768, 1280 Viewports)

All screenshots were generated using automated headless Playwright execution against the production build:

| Viewport | Mobile (360×640 @2x) | Tablet (768×1024 @2x) | Desktop (1280×800 @2x) |
|---|---|---|---|
| **Landing Page** | [landing-360-mobile.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/landing-360-mobile.png) | [landing-768-tablet.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/landing-768-tablet.png) | [landing-1280-desktop.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/landing-1280-desktop.png) |
| **FLN Live Cockpit** | [fln-cockpit-360-mobile.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/fln-cockpit-360-mobile.png) | [fln-cockpit-768-tablet.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/fln-cockpit-768-tablet.png) | [fln-cockpit-1280-desktop.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/fln-cockpit-1280-desktop.png) |
| **Dashboard** | [dashboard-360-mobile.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/dashboard-360-mobile.png) | [dashboard-768-tablet.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/dashboard-768-tablet.png) | [dashboard-1280-desktop.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/dashboard-1280-desktop.png) |
| **Data Entry Console** | [data-entry-360-mobile.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/data-entry-360-mobile.png) | [data-entry-768-tablet.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/data-entry-768-tablet.png) | [data-entry-1280-desktop.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/data-entry-1280-desktop.png) |
| **Report Card** | [report-card-360-mobile.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/report-card-360-mobile.png) | [report-card-768-tablet.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/report-card-768-tablet.png) | [report-card-1280-desktop.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/report-card-1280-desktop.png) |
| **Token Showcase** | [tokens-showcase-360-mobile.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/tokens-showcase-360-mobile.png) | [tokens-showcase-768-tablet.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/tokens-showcase-768-tablet.png) | [tokens-showcase-1280-desktop.png](file:///home/neo/Music/students-tracker/docs/design/screenshots/tokens-showcase-1280-desktop.png) |

---

## 4. Proposed W3C Token Layer Architecture (Step 2 Preview)

We propose organizing the token layer in `tokens/` under standard W3C Design Tokens Community Group (DTCG) specification:

```
tokens/
├── color/
│   ├── base.json          # Primitive OKLCH lightness/chroma ramps
│   ├── light.json         # Semantic token aliases (surface, text, border, accent)
│   ├── dark.json          # Elevation model dark mode overrides
│   └── high-contrast.json # Sunlight outdoor classroom overrides
├── typography/
│   ├── font-family.json   # Hind Siliguri + metric fallback
│   ├── fluid-scale.json   # clamp() ratios (1.200 mobile → 1.250 desktop)
│   └── line-height.json   # 1.5 Latin / 1.65 Bangla conjunct safety
├── spacing/
│   └── grid.json          # 4px base scale (0 to 96px)
├── shape/
│   ├── radius.json        # 4, 8, 12, 16, 24, full
│   └── elevation.json     # 5-tier shadow and luminance stack
└── motion/
    ├── duration.json      # 90, 150, 220, 320ms
    └── easing.json        # standard, emphasized, decelerate, accelerate
```

### Build & Generation Target Pipeline:
`tokens/*.json` → Tooling Generator (`scripts/build-tokens.mjs` / Style Dictionary) →
1. `src/styles/tokens.css` (CSS Custom Properties)
2. `tailwind.config.js` (Tailwind Theme Token Mappings)
3. `src/types/tokens.d.ts` (Strict TypeScript Design Token Types)

---

## 5. Token Proposal Showcase Page
An interactive Storybook-style token showcase has been deployed in the app at route `/tokens`:
- **Live Visualizer**: Interactive toggle between Light Mode and Dark Mode.
- **Color Swatches**: OKLCH coordinate values and measured WCAG 2.2 contrast ratios.
- **Bengali Typography Stress Test**: Real-time rendering of complex Bengali conjuncts (ক্ষ, জ্ঞ, ষ্ণ, ঙ্ক, ঙ্গ, ঞ্চ, ঞ্জ, ব্দ, হ্ম) and tabular numerals (`০১২৩৪৫৬৭৮৯`).
- **Spacing & Radius Demonstrator**: Visual 4px grid rhythm and 6-tier radius hierarchy.

---

> [!IMPORTANT]
> **GATE STOP — AWAITING USER APPROVAL**  
> In accordance with the prompt's instruction ("STOP after step 1 for my approval of the token proposal"), work has paused.  
> Review the token proposal, typography scale, and audit findings above. Once you confirm approval, we will proceed immediately to Step 2 (generating `tokens/*.json` in W3C format, CSS variables, and TypeScript types).

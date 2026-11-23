# Flagship Design System Specifications: Density, Elevation, Radius & Borders

**Document Version**: 1.0.0  
**Status**: APPROVED & LOCKED  
**Adheres to**: The Flagship Design Constitution & WCAG 2.2 AAA Standards  

---

## 1. Density System & Touch Target Ergonomics

Designed specifically for primary school teachers in rural and sub-district Bangladesh holding 5-inch to 6.5-inch Android smartphones (360px–412px viewports) in one hand, often entering hundreds of student marks per session under bright outdoor sunlight.

### 1.1 Density Modes

| Metric / Dimension | Comfortable Mode (Default) | Compact Mode (`[data-density="compact"]`) | Ergonomic Boundary Condition |
|:---|:---:|:---:|:---|
| **Input Padding (Y / X)** | `12px / 16px` | `8px / 12px` | Visual height shrinks; touch box remains padded |
| **Button Padding (Y / X)** | `10px / 16px` | `6px / 12px` | Desktop compact; mobile preserved |
| **Table Cell Padding** | `12px / 12px` | `6px / 8px` | Fits 8+ columns on tablet without horizontal scroll |
| **Minimum Touch Target** | `44px × 44px` | **`44px × 44px` (Enforced)** | **Strict WCAG 2.2 AA / AAA Rule: Never shrinks below 44px on mobile** |
| **Ideal Touch Target** | `48px × 48px` | `44px × 44px` | Thumb-zone reachability on mobile |
| **Inter-Target Gap** | `8px` | `8px` | Prevents mis-taps between adjacent students or marks |

### 1.2 Mobile Touch Target Protection Contract
Even when Compact density is active, all mobile interactive elements (`button`, `a[role="button"]`, `input`, `select`) enforce:
```css
@media (max-width: 600px) {
  button,
  a[role="button"],
  input:not([type="checkbox"]):not([type="radio"]),
  select,
  [role="button"] {
    min-height: max(var(--density-touch-min), 44px);
  }
}
```
This guarantees zero mis-taps when entering student marks on the move.

---

## 2. Elevation & Depth System

Depth in `students-tracker` communicates hierarchy and interaction state without gratuitous visual ornamentation.

### 2.1 Elevation Levels (Light vs Dark Mode)

| Level | Role / Semantic Use Case | Light Mode Token & Shadow | Dark Mode Surface & Shadow |
|:---:|:---|:---|:---|
| **Level 0** | Base Canvas / Background | `--elevation-0: none`<br>Surface: `oklch(100% 0 0)` | `--elevation-0: none`<br>Surface: `oklch(13% 0.012 150)` |
| **Level 1** | Resting Cards, Data Tables | `--shadow-xs: 0 1px 2px 0 oklch(15% 0.01 150 / 0.05)`<br>Surface: `oklch(98.5% 0.005 150)` | `--shadow-xs: 0 1px 2px 0 oklch(0% 0 0 / 0.35)`<br>Surface: `oklch(17% 0.014 150)` |
| **Level 2** | Raised Elements, Card Hover, Dropdowns | `--shadow-md: 0 4px 6px -1px oklch(15% 0.01 150 / 0.08)` | `--shadow-md: 0 4px 6px -1px oklch(0% 0 0 / 0.50)`<br>Surface: `oklch(22% 0.016 150)` |
| **Level 3** | Sticky Header, Bottom Navigation, Drawers | `--shadow-lg: 0 10px 15px -3px oklch(15% 0.01 150 / 0.10)` | `--shadow-lg: 0 10px 15px -3px oklch(0% 0 0 / 0.60)`<br>Surface: `oklch(25% 0.017 150)` |
| **Level 4** | Dialog Modals, Student Detail Sheet | `--shadow-xl: 0 20px 25px -5px oklch(15% 0.01 150 / 0.12)` | `--shadow-xl: 0 20px 25px -5px oklch(0% 0 0 / 0.70)`<br>Surface: `oklch(28% 0.018 150)` |
| **Level 5** | Floating Toasts, Conflict Alerts | `0 25px 30px -5px oklch(15% 0.01 150 / 0.20)` | `0 25px 30px -5px oklch(0% 0 0 / 0.85)`<br>Surface: `oklch(32% 0.020 150)` |

### 2.2 First-Class Dark Mode Elevation Model
In dark mode, shadows alone do not convey depth on dark OLED screens. Following the Constitution:
> *"Dark mode is first-class (not inverted): own elevation model (lighter surfaces = higher), desaturated accents, tested contrast."*

Surfaces systematically lighten in OKLCH Lightness ($L = 13\% \to 17\% \to 22\% \to 25\% \to 28\% \to 32\%$) as elevation rises, simulating proximity to the user and ambient light.

---

## 3. Shape & Radius Scale

A disciplined 7-step scale ensuring geometric unity across small tags and full-screen sheets.

| Token | Value | Primary UI Usage |
|:---|:---:|:---|
| `--radius-none` | `0px` | Data table cells, full-bleed screen dividers |
| `--radius-sm` | `4px` | Sub-task badges, indicator chips, tooltips |
| `--radius-md` | `8px` | Secondary buttons, spreadsheet grid inputs, alert callouts |
| `--radius-lg` | `12px` | Standard cards, primary CTAs, dropdown menus, filter bars |
| `--radius-xl` | `16px` | Modal dialogs, bottom sheets, floating action containers |
| `--radius-2xl` | `24px` | Hero cards, student profile headers, report preview containers |
| `--radius-full` | `9999px` | Avatars, status pills, circular navigation icon buttons |

---

## 4. Border & Structural Hairline System

To maintain visual structure without clutter:

- **Hairline Border** (`1px solid var(--color-border-hairline)`):
  `oklch(92% 0.006 150)` (Light) / `oklch(24% 0.015 150)` (Dark). Used for interior card dividers and table cell separators.
- **Structural Border** (`1px solid var(--color-border)`):
  `oklch(88% 0.010 150)` (Light) / `oklch(28% 0.018 150)` (Dark). Used for card bounding boxes, input frames, and navigation bars.
- **Interactive Hover Border** (`1px solid var(--color-border-hover)`):
  `oklch(75% 0.020 150)` (Light) / `oklch(38% 0.020 150)` (Dark).
- **Focus Ring** (`2px solid var(--color-focus-outline)` with `outline-offset: 2px`):
  High-visibility brand accent ring (`oklch(44% 0.14 152)` in Light / `oklch(62% 0.13 152)` in Dark) guaranteeing WCAG 2.2 AA non-text contrast >= 3:1.
- **Sunlight Mode (High Contrast)**:
  Borders automatically step up contrast via `@media (prefers-contrast: more)` to `oklch(35% 0.02 150)` in Light and `oklch(85% 0.01 150)` in Dark.

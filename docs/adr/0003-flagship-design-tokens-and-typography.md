# ADR 0003: Flagship Design Tokens, OKLCH Color Model & Bengali Typography Foundation

## Status
Accepted

## Date
2026-11-23

## Context
`students-tracker` is an offline-first Progressive Web App designed specifically for primary school teachers and headteachers in Bangladesh (starting with Bejkhonda Government Primary School, Classes 1–5). The application operates under challenging real-world constraints:
1. **Low-end Android hardware** (often 2GB–3GB RAM, entry-level CPUs) where heavy JavaScript or unoptimized layout reflows cause UI stutter.
2. **Outdoor / high-glare environments** (rural classrooms with bright sunlight, open windows) demanding high contrast and clear visual hierarchy.
3. **Bilingual pedagogical content** (বাংলা + English) where Bengali script features complex conjuncts (যুক্তবর্ণ), ascenders (মাত্রা/উর্ধ্বমাত্রা), and descenders (হ্রস্ব-উ কার/দীর্ঘ-ঊ কার) that frequently suffer from clipping or visual crowding if line heights and vertical metrics are misconfigured.
4. **Offline PWA requirement** where font assets and styling must load reliably from cache without cumulative layout shift (CLS < 0.05).

## Decision

### 1. Single Bengali Font Selection: Hind Siliguri
We evaluated `Hind Siliguri` against `Noto Sans Bengali` across 14 UI screens and report card print layouts.
- **Decision**: Standardize on **Hind Siliguri** as the primary Bengali typeface.
- **Justification**:
  1. *Glyph legibility at 16px–17px*: Hind Siliguri's open counters and humanist Bengali stroke modulation yield significantly sharper legibility on low-DPI Android screens (≤360px viewport).
  2. *Conjunct safety*: Conjunct glyphs (ক্ষ, জ্ঞ, ষ্ণ, ঙ্ক) have carefully balanced vertical proportions that prevent clipping when rendered within table cells.
  3. *Self-hosted subset*: The repository already hosts 5 distinct weights (`HindSiliguri-Light`, `Regular`, `Medium`, `SemiBold`, `Bold`) totaling only ~440KB in modern WOFF2 format.
  4. *Metric-matched fallback*: We define a CSS fallback with `@font-face` metric overrides (`ascent-override: 95%`, `descent-override: 25%`, `size-adjust: 100%`) to eliminate layout shift during font loading.

### 2. OKLCH Color Space & Semantic Token Architecture
- All core palettes are authored in `OKLCH` (perceptually uniform lightness and chroma) and exported as CSS custom properties on `:root` and `.dark`.
- Components are strictly prohibited from consuming raw hex or primitive palette steps. All styling references semantic role tokens:
  - Surfaces: `--color-surface`, `--color-surface-raised`, `--color-surface-sunlight`
  - Borders: `--color-border`, `--color-border-hairline`
  - Typography: `--color-text-primary` (AAA 7:1+), `--color-text-secondary` (AA 4.5:1+), `--color-text-tertiary` (AA 4.5:1+)
  - Accents: `--color-accent` (National Bottle Green), `--color-danger` (National Crimson Red), `--color-warning` (Warm Amber), `--color-success` (Vibrant Emerald)
  - Focus Ring: `--color-focus-ring` (2px offset, >= 3:1 contrast against both light and dark surfaces)
- Dark mode utilizes an elevation luminance model (higher elevation = lighter surface) rather than naive color inversion.

### 3. Fluid Typography & Spacing Rhythm
- **4px Base Unit Grid**: Spacing scale fixed to `0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96` px with an 8px layout rhythm.
- **Fluid clamp() Type Scale**: From mobile (320px viewport) to desktop (1280px+), typography scales smoothly via CSS `clamp()`:
  - Base body: 16px (Latin) / 17px (Bangla) min; line-height 1.5 (Latin) / 1.65 (Bangla).
  - Tabular numerals (`font-variant-numeric: tabular-nums`) applied globally to tables, roll numbers, and marks.
- **Touch Ergonomics**: Minimum touch targets set to `44x44px` (ideal `48x48px`) with `8px` minimum interactive gap.

### 4. Zero Hardcoded Visual Values Policy
- Every visual dimension (colors, fonts, radii, shadows, motion, spacing) must originate from a design token.
- An automated token linter (`scripts/lint-tokens.mjs`) is added to CI to prevent hardcoded hex values or arbitrary visual values from entering the codebase.

## Consequences
- **Positive**:
  - Consistent Linear/Apple-grade polish across all 14 screens and modal dialogs.
  - Zero Cumulative Layout Shift (CLS) on font load.
  - Guaranteed accessibility compliance (WCAG 2.2 AA / AAA for text contrast).
  - High sunlight readability in rural classrooms.
- **Negative / Trade-offs**:
  - Requires developers to use semantic utility tokens rather than ad-hoc inline styles or arbitrary Tailwind values.

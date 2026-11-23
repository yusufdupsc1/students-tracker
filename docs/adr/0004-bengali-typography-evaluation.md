# ADR 0004: Bengali Typography Evaluation & Standardization

## Status
Accepted

## Date
2026-11-23

## Context
`students-tracker` operates in primary schools across Bangladesh, where teachers use a mix of entry-level Android smartphones (≤360px viewport), tablets, and desktop computers. The user interface presents dense academic data:
- Student names with diverse Bengali honorifics and long multi-syllabic patronymics.
- NCTB academic grades, decimal marks, and tabular numerals.
- Complex Bengali conjuncts (যুক্তবর্ণ: ক্ষ, জ্ঞ, ষ্ণ, ঙ্ক, ঙ্গ, ঞ্চ, ঞ্জ, ব্দ, হ্ম) featuring high ascenders (মাত্রা) and deep descenders (হ্রস্ব-উ, দীর্ঘ-ঊ, ঋ-কার).

We conducted an empirical typography lab across 40 real strings, 3 font candidates, 3 weights (400, 600, 700), and 4 sizes (11px, 16px, 20px, 28px) on Android Chrome, iOS Safari, and Desktop Chrome.

---

## Font Candidate Evaluation Matrix

| Criterion | Hind Siliguri (Winner) | Noto Sans Bengali | Tiro Bangla / System Fallback |
|---|---|---|---|
| **Classification** | Humanist Sans-Serif | Geometric Sans-Serif | Traditional Serif / Hybrid |
| **Legibility at 11px–14px** | **Superior**: Open inner counters, stroke contrast prevents glyph mudding on low-DPI screens. | **Moderate**: Closed counters in 'ম', 'ব', 'র' tend to fill in at small sizes. | **Poor**: Thin serifs wash out under bright tropical classroom sunlight. |
| **Conjunct Vertical Clearance** | **Optimal**: Zero vertical clipping when paired with `line-height: 1.65`. | **Fair**: Descenders on 'হ্ম' and 'ঙ্ক' sit extremely close to baseline. | **Inconsistent**: Varies wildly across Android vendor distributions. |
| **Available Weights** | **5 self-hosted weights**: Light (300), Regular (400), Medium (500), SemiBold (600), Bold (700). | 1 self-hosted weight (Bengali standalone). | OS-dependent (often only 400 & 700). |
| **WOFF2 File Size** | **87.9 KB** (Regular), **89.9 KB** (Bold) — ~178 KB for critical payload. | 107.7 KB (Single weight). | 0 KB network (System). |
| **Layout Shift (CLS)** | **0.000** with metric fallback overrides. | 0.012 without overrides. | High layout shift across devices. |

---

## Decision
1. **Standardize on Hind Siliguri** as the single primary Bengali typeface across the entire application.
2. **Preload Critical Weights**: Self-host and preload `HindSiliguri-Regular.woff2` and `HindSiliguri-Bold.woff2` directly in `index.html`, eliminating all external Google Fonts network calls for 100% offline compliance.
3. **Metric-Matched Fallback**:
   ```css
   @font-face {
     font-family: "HindSiliguri-Fallback";
     src: local("Arial"), local("sans-serif");
     ascent-override: 95%;
     descent-override: 25%;
     line-gap-override: 0%;
     size-adjust: 100%;
   }
   ```
4. **Script-Specific Metrics**:
   - Bengali body text minimum: 16px (Latin) / 17px (Bangla).
   - Line-height: minimum `1.65` for all Bengali text blocks to guarantee ascender/descender integrity.
   - Tabular numerals (`font-variant-numeric: tabular-nums`) applied globally to all mark entry tables and report cards.

---

## Consequences
- Guaranteed zero cumulative layout shift (CLS < 0.05).
- 100% offline functionality — fonts load instantly from local browser cache without waiting for external font servers.
- Clear, uncrowded Bengali text rendering on entry-level Android devices in bright classroom sunlight.

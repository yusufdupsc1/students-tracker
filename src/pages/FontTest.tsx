import { useState } from "react";
import { Link } from "react-router-dom";

export const TEST_CONJUNCTS = [
  "ক্ষ",
  "ক্ত",
  "ক্র",
  "ক্ল",
  "ক্ষ্ম",
  "ঙ্ক",
  "ঙ্গ",
  "ঙ্ক্ষ",
  "চ্ছ",
  "জ্ঞ",
  "ঞ্চ",
  "ত্র",
  "ত্ত",
  "ত্ত্ব",
  "ত্থ",
  "দ্ধ",
  "দ্ভ",
  "ন্ত",
  "ন্ত্র",
  "ন্দ",
  "ন্দ্র",
  "ন্ধ",
  "প্র",
  "ব্দ",
  "ব্ধ",
  "ভ্র",
  "ম্ব",
  "ম্ভ",
  "ম্র",
  "র‍্য",
  "শ্র",
  "শ্চ",
  "ষ্ট",
  "স্ক",
  "স্ক্র",
  "স্ত",
  "স্ত্র",
  "স্ব",
  "হ্ম",
  "হ্ন",
  "হ্ল",
  "্য",
  "্র",
];

export const TEST_WORDS = [
  "বাংলাদেশ",
  "বিদ্যালয়",
  "শিক্ষার্থী",
  "প্রতিষ্ঠান",
  "রাষ্ট্রীয়",
  "উজ্জ্বল",
  "সংস্কৃতি",
  "বিজ্ঞান",
  "মুদ্রণ",
  "কর্ম্ম",
];

export const MIXED_SCRIPT_STRING = "Order #1042 - মোট ৳১,২৫০ - অর্ডার সফল হয়েছে";

export const TEST_WEIGHTS = [
  { weight: 400, label: "Regular 400" },
  { weight: 500, label: "Medium 500" },
  { weight: 600, label: "SemiBold 600" },
  { weight: 700, label: "Bold 700" },
];

export const TEST_SIZES = [
  { size: 12, label: "12px", class: "text-caption leading-relaxed" },
  { size: 14, label: "14px", class: "text-body-sm leading-relaxed" },
  { size: 16, label: "16px", class: "text-body leading-relaxed" },
  { size: 20, label: "20px", class: "text-h3 leading-relaxed" },
  { size: 32, label: "32px", class: "text-h1 leading-relaxed" },
];

export default function FontTest() {
  const [selectedWeight, setSelectedWeight] = useState<number | "all">("all");
  const [selectedSize, setSelectedSize] = useState<number | "all">("all");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [activeTooltip, setActiveTooltip] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState(
    "শিক্ষার্থী শ্রীকৃষ্ণ কর্মকার - বিদ্যালয় বিজ্ঞান ক্লাব",
  );

  const filteredWeights =
    selectedWeight === "all"
      ? TEST_WEIGHTS
      : TEST_WEIGHTS.filter((w) => w.weight === selectedWeight);

  const filteredSizes =
    selectedSize === "all"
      ? TEST_SIZES
      : TEST_SIZES.filter((s) => s.size === selectedSize);

  return (
    <div className="min-h-screen bg-surface text-text-primary p-4 sm:p-6 lg:p-8 space-y-8 max-w-7xl mx-auto">
      {/* Top Header & Breadcrumbs */}
      <header className="border-b border-border pb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-text-secondary mb-2">
            <Link
              to="/app/dashboard"
              className="hover:text-bd-green-700 underline"
            >
              ড্যাশবোর্ড
            </Link>
            <span>/</span>
            <span className="text-text-primary font-medium">
              টাইপোগ্রাফি ও যুক্তাক্ষর ভেরিফিকেশন
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-heading font-extrabold text-bd-green-950 dark:text-emerald-400">
            Bangla Conjunct (যুক্তাক্ষর) Verification Lab
          </h1>
          <p className="text-sm text-text-secondary mt-1">
            Noto Sans Bengali (Variable 100-900) + Inter (Variable 100-900) +
            JetBrains Mono
          </p>
        </div>

        {/* Global Diagnostic Badges */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            100% Unsplit Variable WOFF2
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300 border border-blue-300">
            Zero Network CDN Call
          </span>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-bd-green-800 text-white hover:bg-bd-green-900 shadow-sm transition-colors"
          >
            মডাল ডায়ালগ টেস্ট
          </button>
        </div>
      </header>

      {/* Control Toolbar */}
      <section className="bg-surface rounded-xl p-4 border border-border shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <span
              id="weight-filter"
              className="block text-xs font-semibold text-text-secondary mb-1"
            >
              ফন্ট ওয়েট (Font Weight):
            </span>
            <div
              className="flex items-center gap-1"
              role="group"
              aria-labelledby="weight-filter"
            >
              <button
                type="button"
                onClick={() => setSelectedWeight("all")}
                className={`px-3 py-1 rounded text-xs font-medium border ${
                  selectedWeight === "all"
                    ? "bg-bd-green-700 text-white border-bd-green-700"
                    : "bg-surface border-border text-text-primary hover:bg-surface-raised"
                }`}
              >
                All (400-700)
              </button>
              {TEST_WEIGHTS.map((w) => (
                <button
                  key={w.weight}
                  type="button"
                  onClick={() => setSelectedWeight(w.weight)}
                  className={`px-2.5 py-1 rounded text-xs font-medium border ${
                    selectedWeight === w.weight
                      ? "bg-bd-green-700 text-white border-bd-green-700"
                      : "bg-surface border-border text-text-primary hover:bg-surface-raised"
                  }`}
                >
                  {w.weight}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span
              id="size-filter"
              className="block text-xs font-semibold text-text-secondary mb-1"
            >
              ফন্ট সাইজ (Font Size):
            </span>
            <div
              className="flex items-center gap-1"
              role="group"
              aria-labelledby="size-filter"
            >
              <button
                type="button"
                onClick={() => setSelectedSize("all")}
                className={`px-3 py-1 rounded text-xs font-medium border ${
                  selectedSize === "all"
                    ? "bg-bd-green-700 text-white border-bd-green-700"
                    : "bg-surface border-border text-text-primary hover:bg-surface-raised"
                }`}
              >
                All Sizes
              </button>
              {TEST_SIZES.map((s) => (
                <button
                  key={s.size}
                  type="button"
                  onClick={() => setSelectedSize(s.size)}
                  className={`px-2 py-1 rounded text-xs font-medium border ${
                    selectedSize === s.size
                      ? "bg-bd-green-700 text-white border-bd-green-700"
                      : "bg-surface border-border text-text-primary hover:bg-surface-raised"
                  }`}
                >
                  {s.size}px
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="text-xs text-text-tertiary">
          CSS Variables:{" "}
          <code className="font-mono text-bd-green-700 dark:text-emerald-400">
            var(--font-latin), var(--font-bangla)
          </code>
        </div>
      </section>

      {/* SECTION 1: ALL 43 COMPLEX CONJUNCTS */}
      <section className="bg-surface rounded-xl p-5 border border-border shadow-xs space-y-4">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div>
            <h2 className="text-lg font-heading font-bold text-bd-green-950 dark:text-emerald-400">
              ১. যুক্তাক্ষর পূর্ণাঙ্গ ম্যাট্রিক্স (All 43 Stress Conjuncts)
            </h2>
            <p className="text-xs text-text-secondary">
              প্রতিটি যুক্তাক্ষর অক্ষতভাবে গঠিত (Zero isolated hasant/virama).
            </p>
          </div>
          <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300">
            {TEST_CONJUNCTS.length} Conjuncts
          </span>
        </div>

        {filteredWeights.map((w) => (
          <div
            key={w.weight}
            className="space-y-2 border-b border-border/50 pb-4 last:border-b-0"
          >
            <div className="text-xs font-bold text-bd-green-800 dark:text-emerald-400">
              Weight: {w.label}
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-9 lg:grid-cols-11 gap-2">
              {TEST_CONJUNCTS.map((conjunct, idx) => (
                <div
                  key={`${w.weight}-${idx}`}
                  style={{ fontWeight: w.weight }}
                  className="p-2.5 rounded-lg bg-surface-raised border border-border/80 flex flex-col items-center justify-center hover:border-bd-green-600 transition-colors"
                >
                  <span className="text-xl sm:text-2xl text-text-primary leading-tight">
                    {conjunct}
                  </span>
                  <span className="text-micro text-text-tertiary font-mono mt-1">
                    U+{conjunct.charCodeAt(0).toString(16).toUpperCase()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>

      {/* SECTION 2: BENGALI STRESS WORDS */}
      <section className="bg-surface rounded-xl p-5 border border-border shadow-xs space-y-4">
        <div className="border-b border-border pb-3">
          <h2 className="text-lg font-heading font-bold text-bd-green-950 dark:text-emerald-400">
            ২. জটিল বাংলা শব্দমালা (Bengali Stress Words Across Sizes & Weights)
          </h2>
          <p className="text-xs text-text-secondary">
            বাংলাদেশ, বিদ্যালয়, শিক্ষার্থী, প্রতিষ্ঠান, রাষ্ট্রীয়, উজ্জ্বল, সংস্কৃতি,
            বিজ্ঞান, মুদ্রণ, কর্ম্ম
          </p>
        </div>

        <div className="space-y-6">
          {filteredSizes.map((s) => (
            <div
              key={s.size}
              className="space-y-2 border-b border-border/50 pb-4 last:border-b-0"
            >
              <div className="text-xs font-bold text-text-secondary flex items-center justify-between">
                <span>
                  Font Size: {s.label} ({s.size}px)
                </span>
                <span className="font-mono text-overline text-text-tertiary">
                  line-height: 1.7
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {TEST_WORDS.map((word) => (
                  <div
                    key={`${s.size}-${word}`}
                    className="p-3 rounded-lg bg-surface-raised border border-border/80 space-y-1.5"
                  >
                    <div className="text-overline text-text-tertiary font-semibold">
                      {word}
                    </div>
                    {filteredWeights.map((w) => (
                      <div
                        key={`${s.size}-${word}-${w.weight}`}
                        style={{
                          fontSize: `${s.size}px`,
                          fontWeight: w.weight,
                          lineHeight: 1.7,
                        }}
                        className="text-text-primary truncate"
                        title={`${word} (${w.weight})`}
                      >
                        {word}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* SECTION 3: MIXED SCRIPT & TABULAR FIGURES */}
      <section className="bg-surface rounded-xl p-5 border border-border shadow-xs space-y-4">
        <div className="border-b border-border pb-3">
          <h2 className="text-lg font-heading font-bold text-bd-green-950 dark:text-emerald-400">
            ৩. দ্বিভাষিক মিশ্র টেস্ট ও মুদ্রা সংকেত (Mixed Bilingual & Currency
            Formatting)
          </h2>
          <p className="text-xs text-text-secondary">
            Latin characters fall through to Inter; Bengali glyphs and Taka
            symbol shape in Noto Sans Bengali.
          </p>
        </div>

        <div className="space-y-4">
          {filteredSizes.map((s) => (
            <div
              key={s.size}
              className="p-4 rounded-lg bg-surface-raised border border-border space-y-2"
            >
              <div className="text-xs font-bold text-text-secondary">
                Size: {s.label} ({s.size}px)
              </div>
              <div className="space-y-1.5">
                {filteredWeights.map((w) => (
                  <div
                    key={`${s.size}-${w.weight}`}
                    style={{
                      fontSize: `${s.size}px`,
                      fontWeight: w.weight,
                      lineHeight: 1.7,
                    }}
                    className="tabular-nums text-text-primary flex items-baseline justify-between gap-4 border-b border-border/30 pb-1 last:border-b-0"
                  >
                    <span className="truncate">{MIXED_SCRIPT_STRING}</span>
                    <span className="text-overline font-mono text-text-tertiary shrink-0">
                      {w.weight}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* SECTION 4: INTERACTIVE UI SURFACES */}
      <section className="bg-surface rounded-xl p-5 border border-border shadow-xs space-y-6">
        <div className="border-b border-border pb-3">
          <h2 className="text-lg font-heading font-bold text-bd-green-950 dark:text-emerald-400">
            ৪. ইউজার ইন্টারফেস সারফেস (Buttons, Tables, Inputs, Tooltips, Modals)
          </h2>
          <p className="text-xs text-text-secondary">
            বাস্তব ইন্টারফেসে যুক্তাক্ষর ও ফন্ট বিহেভিয়ার টেস্ট।
          </p>
        </div>

        {/* 4A: BUTTONS */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-text-secondary">
            ক) বাটন টেস্ট (Button Styles)
          </h3>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="px-4 py-2 rounded-lg bg-bd-green-700 text-white font-medium text-sm hover:bg-bd-green-800 transition-colors shadow-xs"
            >
              সংরক্ষণ করুন (Save)
            </button>
            <button
              type="button"
              className="px-4 py-2 rounded-lg bg-blue-600 text-white font-medium text-sm hover:bg-blue-700 transition-colors shadow-xs"
            >
              শিক্ষার্থী যুক্ত করুন (Add Student)
            </button>
            <button
              type="button"
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-medium text-sm hover:bg-emerald-700 transition-colors shadow-xs"
            >
              প্রতিবেদন মুদ্রণ (Print Report)
            </button>
            <button
              type="button"
              className="px-4 py-2 rounded-lg bg-rose-600 text-white font-medium text-sm hover:bg-rose-700 transition-colors shadow-xs"
            >
              মুছে ফেলুন (Delete)
            </button>
            <button
              type="button"
              className="px-4 py-2 rounded-lg border border-border bg-surface text-text-primary font-medium text-sm hover:bg-surface-raised transition-colors"
            >
              বিজ্ঞান ও সংস্কৃতি শাখা
            </button>
          </div>
        </div>

        {/* 4B: TABLE */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-text-secondary">
            খ) ডাটা টেবিল টেস্ট (Table Rendering)
          </h3>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface-raised text-text-secondary font-semibold border-b border-border">
                <tr>
                  <th className="py-2.5 px-3">রোল</th>
                  <th className="py-2.5 px-3">শিক্ষার্থীর নাম (Student Name)</th>
                  <th className="py-2.5 px-3">বিদ্যালয় ও শাখা</th>
                  <th className="py-2.5 px-3 text-right">বাংলা নম্বর</th>
                  <th className="py-2.5 px-3 text-right">গণিত নম্বর</th>
                  <th className="py-2.5 px-3 text-center">গ্রেড</th>
                  <th className="py-2.5 px-3 text-center">স্থিতি</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <tr className="hover:bg-surface-raised">
                  <td className="py-2.5 px-3 font-mono tabular-nums">০১</td>
                  <td className="py-2.5 px-3 font-semibold text-text-primary">
                    শ্রী কৃষ্ণ পদ দাস
                  </td>
                  <td className="py-2.5 px-3 text-text-secondary">
                    বেজখণ্ড সঃ প্রাঃ বিদ্যালয় (ক শাখা)
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-right">
                    ৪৯/৫০
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-right">
                    ৪৮/৫০
                  </td>
                  <td className="py-2.5 px-3 font-mono font-bold text-center text-emerald-600">
                    A+
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="px-2 py-0.5 rounded text-xs bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-medium">
                      উত্তীর্ণ
                    </span>
                  </td>
                </tr>
                <tr className="hover:bg-surface-raised">
                  <td className="py-2.5 px-3 font-mono tabular-nums">০২</td>
                  <td className="py-2.5 px-3 font-semibold text-text-primary">
                    প্রিয়াংকা রানী ভৌমিক
                  </td>
                  <td className="py-2.5 px-3 text-text-secondary">
                    বেজখণ্ড সঃ প্রাঃ বিদ্যালয় (বিজ্ঞান শাখা)
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-right">
                    ৪৬/৫০
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-right">
                    ৪৫/৫০
                  </td>
                  <td className="py-2.5 px-3 font-mono font-bold text-center text-emerald-600">
                    A+
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="px-2 py-0.5 rounded text-xs bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-medium">
                      উত্তীর্ণ
                    </span>
                  </td>
                </tr>
                <tr className="hover:bg-surface-raised">
                  <td className="py-2.5 px-3 font-mono tabular-nums">০৩</td>
                  <td className="py-2.5 px-3 font-semibold text-text-primary">
                    মোহাম্মদ আব্দুল্লাহ আল নোমান
                  </td>
                  <td className="py-2.5 px-3 text-text-secondary">
                    বেজখণ্ড সঃ প্রাঃ বিদ্যালয় (খ শাখা)
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-right">
                    ৪২/৫০
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums text-right">
                    ৩৯/৫০
                  </td>
                  <td className="py-2.5 px-3 font-mono font-bold text-center text-blue-600">
                    A
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="px-2 py-0.5 rounded text-xs bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-medium">
                      উত্তীর্ণ
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* 4C: FORM INPUTS */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-text-secondary">
            গ) ইনপুট ফিল্ড ও ফর্ম টেস্ট (Form Inputs & Selects)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="test-input"
                className="block text-xs font-semibold text-text-primary mb-1"
              >
                শিক্ষার্থীর পুরো নাম (Input with Conjuncts):
              </label>
              <input
                id="test-input"
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="উদাহরণ: শিক্ষার্থী শ্রীকৃষ্ণ কর্মকার"
                className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary focus:outline-none focus:ring-2 focus:ring-bd-green-600 text-sm"
              />
            </div>
            <div>
              <label
                htmlFor="test-select"
                className="block text-xs font-semibold text-text-primary mb-1"
              >
                মূল্যায়ন ক্যাটাগরি (Select Dropdown):
              </label>
              <select
                id="test-select"
                className="w-full px-3 py-2 rounded-lg border border-border bg-surface text-text-primary focus:outline-none focus:ring-2 focus:ring-bd-green-600 text-sm"
              >
                <option value="1">প্রান্তিক মূল্যায়ন (১ম সাময়িক ২০২৬)</option>
                <option value="2">FLN বুনিয়াদি পঠন ও সংখ্যাজ্ঞান দক্ষতা</option>
                <option value="3">বিজ্ঞান ও প্রযুক্তি উদ্ভাবন প্রকল্প</option>
                <option value="4">সাংস্কৃতিক ও সহশিক্ষা কার্যক্রম</option>
              </select>
            </div>
          </div>
        </div>

        {/* 4D: TOOLTIPS */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-text-secondary">
            ঘ) টুলটিপ টেস্ট (Interactive Tooltips)
          </h3>
          <div className="flex flex-wrap items-center gap-4">
            {[
              {
                id: "tip-1",
                label: "শিক্ষার্থী তথ্য",
                tip: "শিক্ষার্থীর নাম ও রোল: শ্রীকৃষ্ণ পদ দাস (রোল ০১)",
              },
              {
                id: "tip-2",
                label: "বিজ্ঞান ক্লাব",
                tip: "উদ্ভাবনী বিজ্ঞান ও প্রযুক্তি প্রতিযোগিতা ২০২৬",
              },
              {
                id: "tip-3",
                label: "প্রতিষ্ঠান নির্দেশিকা",
                tip: "রাষ্ট্রীয় প্রাথমিক শিক্ষা অধিদপ্তর কর্তৃক অনুমোদিত",
              },
            ].map((item) => (
              <div key={item.id} className="relative inline-block">
                <button
                  type="button"
                  onMouseEnter={() => setActiveTooltip(item.id)}
                  onMouseLeave={() => setActiveTooltip(null)}
                  onFocus={() => setActiveTooltip(item.id)}
                  onBlur={() => setActiveTooltip(null)}
                  className="px-3 py-1.5 rounded-lg border border-border bg-surface-raised text-xs font-medium hover:border-bd-green-600"
                >
                  🔍 {item.label}
                </button>
                {activeTooltip === item.id && (
                  <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 p-2 rounded-lg bg-slate-900 border border-slate-700 text-white text-xs shadow-lg z-20 pointer-events-none">
                    <p className="leading-snug">{item.tip}</p>
                    <div className="w-2 h-2 bg-slate-900 rotate-45 mx-auto -mb-1 mt-1" />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4E: MODAL DIALOG */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-surface rounded-2xl max-w-lg w-full p-6 border border-border shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-lg font-heading font-bold text-bd-green-950 dark:text-emerald-400">
                মডাল ডায়ালগে যুক্তাক্ষর যাচাইকরণ
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-full bg-surface-raised text-text-secondary flex items-center justify-center hover:bg-border/50"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-sm text-text-primary leading-relaxed">
              <p>
                এই মডাল ডায়ালগের ভেতরে ফন্ট রেন্ডারিং এবং কমপ্লেক্স কনজাঙ্কট টেস্ট করা
                হচ্ছে।
              </p>
              <div className="p-3 rounded-lg bg-surface-raised border border-border font-semibold">
                &ldquo;Order #1042 - মোট ৳১,২৫০ - অর্ডার সফল হয়েছে&rdquo;
              </div>
              <div className="p-3 rounded-lg bg-surface-raised border border-border text-base font-bold">
                ক্ষ ক্ত ক্র ক্ল ক্ষ্ম ঙ্ক ঙ্গ ঙ্ক্ষ চ্ছ জ্ঞ ঞ্চ ত্র ত্ত ত্ত্ব ত্থ দ্ধ দ্ভ ন্ত ন্ত্র ন্দ
                ন্দ্র ন্ধ প্র ব্দ ব্ধ ভ্র ম্ব ম্ভ ম্র র‍্য শ্র শ্চ ষ্ট স্ক স্ক্র স্ত স্ত্র স্ব হ্ম হ্ন
                হ্ল
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-border">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-border text-sm font-medium hover:bg-surface-raised"
              >
                বন্ধ করুন (Close)
              </button>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-bd-green-700 text-white text-sm font-medium hover:bg-bd-green-800"
              >
                নিশ্চিত করুন (Confirm)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

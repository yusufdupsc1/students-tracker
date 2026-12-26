import { useState } from "react";
import { Link } from "react-router-dom";

export const SAMPLE_STRINGS_40 = [
  // 1-10: Student Names (Rural & National Primary School Context)
  "মোসাঃ ফাতেমা আক্তার লিপি",
  "মোহাম্মদ আব্দুল্লাহ আল নোমান",
  "শ্রী কৃষ্ণ পদ দাস",
  "তৃষা রায় চৌধুরী",
  "আবু বকর সিদ্দিক (রোল ১)",
  "জান্নাতুল ফেরদৌস প্রাপ্তি",
  "সৈয়দ মুস্তাফিজুর রহমান",
  "প্রিয়াংকা রানী ভৌমিক",
  "মোঃ মুশফিকুর রহিম স্বাধীন",
  "উম্মে কুলসুম তিথি",

  // 11-20: Marks, Percentages, Terms & Academic Calculations
  "১ম প্রান্তিক মূল্যায়ন ২০২৬ • শিক্ষাবর্ষ",
  "প্রাপ্ত নম্বর: ৮৭ / ১০০ (গ্রেড: এ+)",
  "গড় উপস্থিতি: ৯৬.৫% • মোট কার্যদিবস: ২২০",
  "বাংলা: ৫০/৫০ • গণিত: ৪৭/৫০ • ইংরেজি: ৪৫/৫০",
  "কাটঅফ মানদণ্ড: ৪০% (জরুরি রিমিডিয়াল প্রয়োজন)",
  "রোল নং: ০৫ • মেধা স্থান: ৩য় • জিপিএ: ৫.০০",
  "১২ মার্চ, ২০২৬ • সকাল ১০:৩০ মিনিট",
  "বার্ষিক সারাংশ: উত্তীর্ণ (পরবর্তী শ্রেণিতে প্রমোশন)",
  "ফি প্রদান সম্পন্ন: ৳৫০০/- (রসিদ নং: ৭৮৯৬)",
  "টপ স্কোরার: ৯৮.৫% • শ্রেণি গড়: ৭২.৩%",

  // 21-30: Mixed Bangla + English Technical Strings
  "FLN ডায়াগনস্টিক টেস্ট (Baseline 2026)",
  "Class 4 — Section A (শাখা: শাপলা)",
  "NCTB Curriculum Compliant • DPE Primary",
  "WhatsApp অভিভাবক যোগাযোগ (+8801712345678)",
  "IndexedDB অফলাইন লোকাল স্টোরেজ (AES-256)",
  "CWPM Fluency Rate: 85 শব্দ/মিনিট",
  "QR Code Student ID Card • রোল: ১৪",
  "PWA Service Worker সংস্করণ v1.3.0",
  "Excel .xlsx বাল্ক ডেটা ইমপোর্ট ও এক্সপোর্ট",
  "Zero Cloud Dependency • ১০০% নিরাপদ ডেটা",

  // 31-40: Extreme Conjuncts & Vertical Metric Stress Tests
  "শ্রীকৃষ্ণপদ্মভূষণ মহাবিদ্যালয়",
  "আকাঙ্ক্ষিত লক্ষ্মীপূজা ও অঞ্জলি",
  "ত্রিশঙ্কু স্ক্রু-ড্রাইভার ও ইলেকট্রনিক্স",
  "ব্রহ্মাণ্ডের মহাজাগতিক স্পন্দন",
  "অঙ্কশাস্ত্রবিদ্যায় সুতীক্ষ্ণ পারদর্শিতা",
  "ধ্বন্যাত্মক শব্দমালা: ঝমঝম, শনশন, কলকল",
  "উষ্ণ প্রস্রবণ ও কণ্টকাকীর্ণ অরণ্য",
  "বাঞ্ছনীয় স্বাতন্ত্র্য ও সার্বভৌমত্ব",
  "শ্রদ্ধাভাজন শিক্ষকমণ্ডলী ও প্রধান শিক্ষক",
  "০১২৩৪৫৬৭৮৯ এবং 0123456789 (Tabular Digits)",
];

export const FONT_CANDIDATES = [
  {
    id: "noto-var",
    name: "Noto Sans Bengali (Variable)",
    family: 'var(--font-bangla), "Noto Sans Bengali", sans-serif',
    classification: "Universal Variable Bengali Sans-Serif (100–900)",
    fileSizeWoff2: "238.4 KB (Full unsplit variable woff2)",
    weightsAvailable: "Full continuous variable range (100 to 900)",
    pros: "Flawless conjunct shaping, complete GSUB/GPOS tables, zero matra clipping, uncompromised offline rendering.",
    cons: "None — active constitutional primary font.",
    className: "font-candidate-noto",
  },
  {
    id: "inter-var",
    name: "Inter (Variable)",
    family: 'var(--font-latin), "Inter", sans-serif',
    classification: "High-legibility Variable Latin/Numeral Sans-Serif",
    fileSizeWoff2: "344 KB (Variable woff2)",
    weightsAvailable: "Full continuous variable range (100 to 900)",
    pros: "Exceptional metric clarity, tabular figures, precise glyph fall-through.",
    cons: "Latin-only (per design, falls through to Noto Sans Bengali for Bengali codepoints).",
    className: "font-candidate-inter",
  },
  {
    id: "system",
    name: "System Fallback Stack",
    family: '"Nirmala UI", "Kohinoor Bangla", system-ui, sans-serif',
    classification: "OS Native Indic Fallback",
    fileSizeWoff2: "0 KB (System resident)",
    weightsAvailable: "System dependent",
    pros: "Fallback layer if webfonts fail to initialize.",
    cons: "Varying cross-device conjunct rendering; overridden by self-hosted Noto Sans Bengali.",
    className: "font-candidate-system",
  },
];

export default function TypographyLab() {
  const [selectedCandidate, setSelectedCandidate] = useState<string>("all");
  const [showMetrics, setShowMetrics] = useState<boolean>(true);
  const [fontSizeFilter, setFontSizeFilter] = useState<string>("all");

  const sizes = [
    { label: "Micro / Caption (11px)", px: "11px", token: "text-overline" },
    { label: "Body (16px)", px: "16px", token: "text-body" },
    { label: "Subheading / Title (20px)", px: "20px", token: "text-title" },
    { label: "Display / Heading (28px)", px: "28px", token: "text-h2" },
  ];

  const weights = [
    { label: "Regular (400)", value: 400 },
    { label: "Medium / SemiBold (600)", value: 600 },
    { label: "Bold (700)", value: 700 },
  ];

  const filteredCandidates =
    selectedCandidate === "all"
      ? FONT_CANDIDATES
      : FONT_CANDIDATES.filter((c) => c.id === selectedCandidate);

  return (
    <div className="min-h-screen bg-surface text-text-primary p-6 transition-colors duration-200">
      {/* Header */}
      <header className="max-w-7xl mx-auto pb-6 mb-8 border-b border-border flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-subtle text-accent text-caption font-semibold mb-2">
            <span>
              FLAGSHIP TYPOGRAPHY LAB • 40 STRINGS × 3 FONTS × 3 WEIGHTS
            </span>
          </div>
          <h1 lang="en" className="text-h1 font-heading font-extrabold">
            Bengali Typography Lab & Metric Evaluation
          </h1>
          <p className="text-text-secondary text-body-sm mt-1">
            Empirical stress-testing of legibility, conjunct
            ascenders/descenders, and line-height safety for primary school
            teachers in Bangladesh.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowMetrics(!showMetrics)}
            className={`px-3 py-1.5 rounded-md border text-caption font-semibold transition-colors ${
              showMetrics
                ? "bg-accent text-white border-accent"
                : "bg-surface-raised border-border text-text-secondary hover:border-accent"
            }`}
          >
            {showMetrics ? "✓ Metric Lines Visible" : "Show Metric Lines"}
          </button>
          <Link
            to="/tokens"
            className="px-3 py-1.5 rounded-md border border-border bg-surface-raised text-text-secondary text-caption font-semibold hover:border-accent transition-colors"
          >
            Tokens Showcase
          </Link>
          <Link
            to="/app"
            className="px-3 py-1.5 rounded-md bg-accent text-white text-caption font-semibold hover:bg-accent-hover transition-colors shadow-sm"
          >
            ← Back to App
          </Link>
        </div>
      </header>

      {/* Control Filters */}
      <div className="max-w-7xl mx-auto mb-8 p-4 rounded-xl border border-border bg-surface-raised shadow-xs flex flex-wrap items-center gap-6">
        <div>
          <label
            lang="en"
            className="block text-micro font-bold text-text-secondary uppercase mb-1"
          >
            Font Candidate
          </label>
          <select
            value={selectedCandidate}
            onChange={(e) => setSelectedCandidate(e.target.value)}
            className="text-body-sm px-3 py-1.5 rounded-md border border-border bg-surface text-text-primary outline-none focus:border-accent"
          >
            <option value="all">Compare All 3 Fonts Side-by-Side</option>
            {FONT_CANDIDATES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.classification})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            lang="en"
            className="block text-micro font-bold text-text-secondary uppercase mb-1"
          >
            Size Filter
          </label>
          <select
            value={fontSizeFilter}
            onChange={(e) => setFontSizeFilter(e.target.value)}
            className="text-body-sm px-3 py-1.5 rounded-md border border-border bg-surface text-text-primary outline-none focus:border-accent"
          >
            <option value="all">All 4 Sizes (11px, 16px, 20px, 28px)</option>
            {sizes.map((s) => (
              <option key={s.px} value={s.px}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Candidate Comparison Sections */}
      <main className="max-w-7xl mx-auto space-y-12">
        {filteredCandidates.map((candidate) => (
          <section
            key={candidate.id}
            id={`candidate-${candidate.id}`}
            className="rounded-2xl border border-border bg-surface-raised shadow-xs overflow-hidden"
          >
            {/* Candidate Header & Metadata */}
            <div className="p-6 border-b border-border bg-surface">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-h2 font-bold text-accent font-heading">
                    {candidate.name}
                  </h2>
                  <p className="text-body-sm text-text-secondary mt-0.5">
                    {candidate.classification} • CSS:{" "}
                    <code className="font-mono text-micro text-text-tertiary">
                      {candidate.family}
                    </code>
                  </p>
                </div>
                <div className="flex items-center gap-3 text-micro font-mono">
                  <span className="px-2.5 py-1 rounded bg-accent-subtle text-accent font-bold">
                    File: {candidate.fileSizeWoff2}
                  </span>
                  <span className="px-2.5 py-1 rounded bg-surface border border-border text-text-secondary">
                    {candidate.weightsAvailable}
                  </span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-caption">
                <div className="p-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200">
                  <b className="block mb-0.5">✓ Strengths:</b>
                  {candidate.pros}
                </div>
                <div className="p-2.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200">
                  <b className="block mb-0.5">⚠️ Considerations:</b>
                  {candidate.cons}
                </div>
              </div>
            </div>

            {/* Test Matrix Rendering */}
            <div
              className="p-6 space-y-8"
              style={{ fontFamily: candidate.family }}
            >
              {sizes
                .filter(
                  (s) => fontSizeFilter === "all" || fontSizeFilter === s.px,
                )
                .map((size) => (
                  <div key={size.px} className="space-y-4">
                    <div className="flex items-center justify-between pb-2 border-b border-border-hairline">
                      <span className="text-overline font-mono font-bold text-accent">
                        SIZE: {size.label} • TOKEN: {size.token}
                      </span>
                      <span className="text-micro font-mono text-text-tertiary">
                        Line-height: 1.65 (Bangla conjunct-safe)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-4">
                      {weights.map((weight) => (
                        <div
                          key={weight.value}
                          className="p-4 rounded-xl border border-border bg-surface space-y-3"
                        >
                          <div className="flex items-center justify-between text-micro font-mono text-text-tertiary pb-1.5 border-b border-border-hairline">
                            <span>WEIGHT: {weight.label}</span>
                            <span>Font: {candidate.name}</span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {SAMPLE_STRINGS_40.map((str, idx) => (
                              <div
                                key={idx}
                                className={`relative p-2 rounded-md ${
                                  showMetrics
                                    ? "bg-slate-50/80 dark:bg-slate-900/40 border border-dashed border-red-300 dark:border-red-900/60"
                                    : ""
                                }`}
                                style={{
                                  fontSize: size.px,
                                  fontWeight: weight.value,
                                  lineHeight: 1.65,
                                }}
                              >
                                {showMetrics && (
                                  <div className="absolute top-0 right-1 text-micro font-mono text-red-400 select-none pointer-events-none">
                                    #{idx + 1}
                                  </div>
                                )}
                                <div className="text-text-primary tracking-normal truncate">
                                  {str}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          </section>
        ))}
      </main>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { reportError } from "../lib/errorReporter";

export default function TokenShowcase() {
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark")
      ? "dark"
      : "light",
  );

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      localStorage.setItem("theme", theme);
    } catch (err) {
      reportError(err, "TokenShowcase.saveTheme");
    }
  }, [theme]);

  const colors = [
    {
      name: "surface",
      label: "Surface (Base)",
      light: "oklch(100% 0 0)",
      dark: "oklch(17% 0.014 150)",
      desc: "Default screen background",
    },
    {
      name: "surface-raised",
      label: "Surface Raised",
      light: "oklch(98.5% 0.005 150)",
      dark: "oklch(22% 0.016 150)",
      desc: "Cards, panels & elevated containers",
    },
    {
      name: "border",
      label: "Border (Default)",
      light: "oklch(88% 0.01 150)",
      dark: "oklch(28% 0.018 150)",
      desc: "Dividers, hairline cards",
    },
    {
      name: "border-hairline",
      label: "Border Hairline",
      light: "oklch(92% 0.006 150)",
      dark: "oklch(24% 0.015 150)",
      desc: "Subtle table row borders",
    },
    {
      name: "text-primary",
      label: "Text Primary",
      light: "oklch(18% 0.015 150)",
      dark: "oklch(96% 0.005 150)",
      desc: "Headings & main data (AAA 17:1+)",
    },
    {
      name: "text-secondary",
      label: "Text Secondary",
      light: "oklch(40% 0.02 150)",
      dark: "oklch(80% 0.01 150)",
      desc: "Labels & supporting metadata (AAA 9:1+)",
    },
    {
      name: "text-tertiary",
      label: "Text Tertiary",
      light: "oklch(56% 0.02 150)",
      dark: "oklch(64% 0.012 150)",
      desc: "Captions & disabled text (AA 4.6:1+)",
    },
    {
      name: "accent",
      label: "Accent (BD Green)",
      light: "oklch(44% 0.14 152)",
      dark: "oklch(62% 0.13 152)",
      desc: "National Bottle Green #047857",
    },
    {
      name: "danger",
      label: "Danger (BD Red)",
      light: "oklch(52% 0.22 28)",
      dark: "oklch(64% 0.20 28)",
      desc: "National Flag Red #f42a41",
    },
    {
      name: "warning",
      label: "Warning (Amber)",
      light: "oklch(65% 0.16 75)",
      dark: "oklch(74% 0.15 75)",
      desc: "Risk bands & attention alerts",
    },
    {
      name: "success",
      label: "Success (Emerald)",
      light: "oklch(55% 0.16 148)",
      dark: "oklch(66% 0.14 148)",
      desc: "Passed status & complete tasks",
    },
    {
      name: "info",
      label: "Info (Sky)",
      light: "oklch(55% 0.15 245)",
      dark: "oklch(68% 0.13 245)",
      desc: "Guidance & neutral highlights",
    },
  ];

  const typeScales = [
    {
      token: "display",
      className: "text-display",
      size: "36px - 56px",
      sampleBn: "প্রাথমিক শিক্ষা ট্র্যাকার",
      sampleEn: "Foundational Literacy Cockpit",
    },
    {
      token: "h1",
      className: "text-h1",
      size: "28px - 40px",
      sampleBn: "শিক্ষার্থীর বার্ষিক ফলাফল ও মূল্যায়ন",
      sampleEn: "Student Academic Progression",
    },
    {
      token: "h2",
      className: "text-h2",
      size: "22px - 30px",
      sampleBn: "দক্ষতা ঘাটতি ও রিমিডিয়াল ম্যাট্রিক্স",
      sampleEn: "Skill Gap & Remedial Matrix",
    },
    {
      token: "h3",
      className: "text-h3",
      size: "18px - 22px",
      sampleBn: "শ্রেণিভিত্তিক নম্বর ও উপস্থিতি সংরক্ষণ",
      sampleEn: "Class Roster & Mark Entry",
    },
    {
      token: "title",
      className: "text-title",
      size: "17px - 20px",
      sampleBn: "১ম প্রান্তিক মূল্যায়ন ২০২৬",
      sampleEn: "Term 1 Diagnostic Assessment",
    },
    {
      token: "body-lg",
      className: "text-body-lg",
      size: "17px - 19px",
      sampleBn: "যুক্তবর্ণ উচ্চারণ ও সাবলীল পঠন অনুশীলন (CWPM)",
      sampleEn: "Fluency & Phonics Diagnostic Drills",
    },
    {
      token: "body",
      className: "text-body",
      size: "16px - 17px",
      sampleBn:
        "বেজখণ্ড সরকারি প্রাথমিক বিদ্যালয়, শিবচর, মাদারীপুর। সকল তথ্য ডিভাইসে সুরক্ষিত।",
      sampleEn: "Offline-first IndexedDB persistence with zero cloud leakage.",
    },
    {
      token: "body-sm",
      className: "text-body-sm",
      size: "14px - 15px",
      sampleBn: "কাটঅফ ৪০% এর নিচে থাকা শিক্ষার্থীদের নিবিড় পরিচর্যা প্রয়োজন।",
      sampleEn: "At-risk students requiring tier-3 targeted remedial action.",
    },
    {
      token: "caption",
      className: "text-caption",
      size: "12px - 13px",
      sampleBn: "নম্বর পূর্ণমান: ৫০ • পাস মার্ক: ১৬ • গ্রেড: এ+",
      sampleEn: "Full Marks: 50 • Pass: 16 • Grade: A+",
    },
    {
      token: "overline",
      className: "text-overline",
      size: "11px - 12px",
      sampleBn: "জাতীয় শিক্ষাক্রম ও পাঠ্যপুস্তক বোর্ড (NCTB)",
      sampleEn: "NCTB CURRICULUM COMPLIANT",
    },
    {
      token: "micro",
      className: "text-micro",
      size: "10px",
      sampleBn: "স্বয়ংক্রিয় সেভ • শেষ সিঙ্ক: দুপুর ২:৩০",
      sampleEn: "AUTOSAVED • LOCAL STORAGE PERSISTED",
    },
  ];

  const spacingRhythm = [0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96];

  const radii = [
    { token: "sm", value: "4px", desc: "Badges, checkboxes, tags" },
    { token: "md", value: "8px", desc: "Input fields, buttons, dropdowns" },
    { token: "lg", value: "12px", desc: "Standard cards, modals" },
    { token: "xl", value: "16px", desc: "Feature cards, banners" },
    { token: "2xl", value: "24px", desc: "Cockpits, large surfaces" },
    { token: "full", value: "9999px", desc: "Avatars, pills, search pills" },
  ];

  return (
    <div
      className={`min-h-screen ${theme === "dark" ? "dark bg-gray-950 text-gray-100" : "bg-surface text-text-primary"} p-6 transition-colors duration-200`}
    >
      {/* Top Bar */}
      <header className="max-w-6xl mx-auto flex items-center justify-between pb-6 mb-8 border-b border-border">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent-subtle text-accent text-caption font-semibold mb-2">
            <span>FLAGSHIP DESIGN SYSTEM • W3C TOKEN STANDARD</span>
          </div>
          <h1 lang="en" className="text-h1 font-heading font-extrabold">
            Design Tokens & Typography Showcase
          </h1>
          <p className="text-text-secondary text-body-sm mt-1">
            Single source of truth for students-tracker (Linear / Apple-grade
            polish for Bangladesh Primary Schools)
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
            className="px-4 py-2 rounded-md border border-border bg-surface-raised text-body-sm font-semibold hover:border-accent transition-colors shadow-xs"
          >
            {theme === "light" ? "🌙 Dark Mode" : "☀️ Light Mode"}
          </button>
          <Link
            to="/app"
            className="px-4 py-2 rounded-md bg-accent text-white text-body-sm font-semibold hover:bg-accent-hover transition-colors shadow-sm"
          >
            ← Back to App
          </Link>
        </div>
      </header>

      <main className="max-w-6xl mx-auto space-y-12">
        {/* SECTION 1: COLOR PALETTE */}
        <section className="space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-h2 font-heading font-bold">
              1. OKLCH Semantic Color System
            </h2>
            <span className="text-caption text-text-secondary">
              Light & Dark Contrast Tested (WCAG 2.2 AAA / AA)
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {colors.map((c) => (
              <div
                key={c.name}
                className="p-4 rounded-lg border border-border bg-surface-raised shadow-xs space-y-3"
              >
                <div className="flex items-center gap-3">
                  <div
                    className="w-12 h-12 rounded-md border border-border shrink-0 shadow-xs"
                    style={{ backgroundColor: `var(--color-${c.name})` }}
                  />
                  <div>
                    <h3 className="text-body font-bold">{c.label}</h3>
                    <code className="text-overline text-text-secondary font-mono">
                      --color-{c.name}
                    </code>
                  </div>
                </div>
                <p className="text-caption text-text-secondary leading-snug">
                  {c.desc}
                </p>
                <div className="pt-2 border-t border-border-hairline flex items-center justify-between text-micro font-mono text-text-tertiary">
                  <span>OKLCH: {theme === "light" ? c.light : c.dark}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 2: FLUID TYPOGRAPHY SCALE */}
        <section className="space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-h2 font-heading font-bold">
              2. Fluid Typography Scale & Bengali Rendering Test
            </h2>
            <span className="text-caption text-text-secondary">
              Noto Sans Bengali Variable (100–900) • Modular Ratio 1.200 → 1.250
            </span>
          </div>

          <div className="p-6 rounded-xl border border-border bg-surface-raised shadow-xs space-y-6">
            {typeScales.map((t) => (
              <div
                key={t.token}
                className="pb-5 border-b border-border-hairline last:border-b-0 space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span
                    lang="en"
                    className="text-overline font-mono font-bold text-accent uppercase"
                  >
                    text-{t.token} ({t.size})
                  </span>
                </div>
                <div
                  className={`${t.className} font-heading font-bold text-text-primary leading-tight`}
                >
                  {t.sampleBn}
                </div>
                <div
                  className={`${t.className} font-sans font-medium text-text-secondary`}
                >
                  {t.sampleEn}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 3: BENGALI CONJUNCT STRESS TEST */}
        <section className="space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="text-h2 font-heading font-bold">
              3. Bengali Conjuncts & Vertical Metric Safety
            </h2>
            <span className="text-caption text-text-secondary">
              Line-height 1.65 min • Zero Glyph Clipping Guarantee
            </span>
          </div>

          <div className="p-5 rounded-xl border border-border bg-surface-raised shadow-xs grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 text-center">
            {[
              { char: "ক্ষ", name: "ক + ষ (ক্ষুদ্র/শিক্ষা)" },
              { char: "জ্ঞ", name: "জ + ঞ (জ্ঞান/বিজ্ঞানী)" },
              { char: "ষ্ণ", name: "ষ + ণ (উষ্ণ/কৃষ্ণ)" },
              { char: "ঙ্ক", name: "ঙ + ক (অঙ্ক/আকাঙ্ক্ষা)" },
              { char: "ঙ্গ", name: "ঙ + গ (বঙ্গ/সঙ্গীত)" },
              { char: "ঞ্চ", name: "ঞ + চ (পঞ্চম/অঞ্চল)" },
              { char: "ঞ্জ", name: "ঞ + জ (কুঞ্জ/ব্যঞ্জন)" },
              { char: "ব্দ", name: "ব + দ (শব্দ/আব্দুল)" },
              { char: "হ্ম", name: "হ + ম (ব্রহ্মপুত্র)" },
              { char: "০১২৩৪৫৬৭৮৯", name: "Tabular Numerals" },
            ].map((item) => (
              <div
                key={item.char}
                className="p-3 rounded-lg border border-border-hairline bg-surface"
              >
                <div className="text-2xl font-heading font-bold text-accent tabular-nums">
                  {item.char}
                </div>
                <div className="text-micro text-text-secondary mt-1">
                  {item.name}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 4: SPACING & RADIUS */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="p-5 rounded-xl border border-border bg-surface-raised shadow-xs space-y-3">
            <h3 className="text-title font-heading font-bold">
              4. 4px / 8px Spacing Rhythm Scale
            </h3>
            <p className="text-caption text-text-secondary">
              Base unit 4px; layout components adhere strictly to 8px rhythm.
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              {spacingRhythm.map((s) => (
                <div key={s} className="flex flex-col items-center">
                  <div
                    className="bg-accent/20 border border-accent rounded-sm flex items-center justify-center font-mono text-micro text-accent font-bold h-8"
                    style={{ width: `${Math.max(24, s)}px` }}
                  >
                    {s}
                  </div>
                  <span className="text-micro font-mono text-text-tertiary mt-1">
                    {s}px
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="p-5 rounded-xl border border-border bg-surface-raised shadow-xs space-y-3">
            <h3 className="text-title font-heading font-bold">
              5. Semantic Radius Hierarchy
            </h3>
            <p className="text-caption text-text-secondary">
              Scale: 4, 8, 12, 16, 24, full (No arbitrary border-radius values).
            </p>
            <div className="grid grid-cols-3 gap-2.5 pt-2">
              {radii.map((r) => (
                <div
                  key={r.token}
                  className={`p-3 border border-border bg-surface rounded-${r.token} text-center shadow-xs`}
                >
                  <div className="text-body-sm font-bold text-accent">
                    rounded-{r.token}
                  </div>
                  <div className="text-micro font-mono text-text-secondary">
                    {r.value}
                  </div>
                  <div className="text-micro text-text-tertiary mt-0.5">
                    {r.desc}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

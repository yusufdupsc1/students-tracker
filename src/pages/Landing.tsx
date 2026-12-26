import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { DarkModeToggle } from "../components/molecules/DarkModeToggle";
import {
  AppLogo,
  AppLogoMark,
  ArrowRightIcon,
  CheckCircleIcon,
  DashboardIcon,
  DataEntryIcon,
  ImportIcon,
  PrinterIcon,
  ProgressIcon,
  QrIcon,
  ReportCardIcon,
  ShieldCheckIcon,
  SkillGapIcon,
  SyncLiveIcon,
  ZapIcon,
} from "../components/atoms";

const FEATURES = [
  {
    title: "ড্যাশবোর্ড ও ক্লাস্টার অ্যানালিটিক্স",
    desc: "সম্পূর্ণ স্কুলের এক নজরে সারসংক্ষেপ — গড়, পাস রেট, A+ গণনা ও বিষয়ভিত্তিক বিশ্লেষণ।",
    badge: "লাইভ বিশ্লেষণ",
    icon: (
      <DashboardIcon
        size={22}
        className="text-bd-green-800 dark:text-emerald-300"
      />
    ),
  },
  {
    title: "স্কিল-গ্যাপ হিটম্যাপ ও ইন্টারভেনশন",
    desc: "বাংলা ও গণিত মাইক্রো-দক্ষতার লাইভ হিটম্যাপ — ঝুঁকিপূর্ণ শিক্ষার্থী চিহ্নিতকরণ ও রিমিডিয়াল অ্যাকশন।",
    badge: "অ্যাকশন ইনসাইট",
    icon: (
      <SkillGapIcon size={22} className="text-bd-red-600 dark:text-rose-400" />
    ),
  },
  {
    title: "ডেটা এন্ট্রি কনসোল ও ককপিট",
    desc: "১ম-৫ম শ্রেণির একাডেমিক ও FLN মূল্যায়নের এন্ট্রি অগ্রগতি ট্র্যাকিং — এক ক্লিকে সরাসরি ফর্মে প্রবেশ।",
    badge: "দ্রুত এন্ট্রি",
    icon: (
      <DataEntryIcon
        size={22}
        className="text-bd-green-700 dark:text-emerald-400"
      />
    ),
  },
  {
    title: "বার্ষিক সমন্বিত ফলাফল কার্ড",
    desc: "৩ প্রান্তিকের সমন্বিত মেধা ও GPA — A4 রয়্যাল ফরম্যাটে প্রিন্ট-রেডি সার্টিফিকেট ও অভিভাবক বার্তা।",
    badge: "সরকারি A4",
    icon: (
      <ReportCardIcon
        size={22}
        className="text-amber-700 dark:text-amber-300"
      />
    ),
  },
  {
    title: "FLN ও MTR ট্র্যাকিং",
    desc: "জাতীয় প্রাথমিক নির্দেশিকা অনুযায়ী বেইজলাইন, মিডলাইন ও এন্ডলাইন মূল্যায়নের অগ্রগতি ও সরকারি ফর্ম।",
    badge: "জাতীয় কাঠামো",
    icon: (
      <ProgressIcon
        size={22}
        className="text-bd-green-700 dark:text-emerald-300"
      />
    ),
  },
  {
    title: "QR আইডি ও ডিজিটাল হাজিরা",
    desc: "প্রতিটি শিক্ষার্থীর কিউআর কোড — দ্রুত স্ক্যান, ডিজিটাল আইডি কার্ড ও নিরাপদ অভিভাবক যোগাযোগ।",
    badge: "অটো-সেভ",
    icon: <QrIcon size={22} className="text-bd-red-600 dark:text-rose-400" />,
  },
  {
    title: "স্মার্ট মাল্টি-ফরম্যাট ইমপোর্ট",
    desc: "Excel (.xlsx), CSV, JSON থেকে সরাসরি ডেটা আমদানি — ভ্যালিডেশন প্রিভিউ সহ, ১ম–৫ম শ্রেণি।",
    badge: "বাল্ক টুল",
    icon: (
      <ImportIcon
        size={22}
        className="text-bd-green-800 dark:text-emerald-300"
      />
    ),
  },
  {
    title: "১০০% অফলাইন PWA আর্কিটেকচার",
    desc: "কোনো ইন্টারনেটের প্রয়োজন নেই — সমস্ত ডেটা লোকাল ব্রাউজার IndexedDB তে সুরক্ষিত, অনলাইনে এলে ব্যাকগ্রাউন্ডে তাৎক্ষণিক লাইভ সিঙ্ক।",
    badge: "অফলাইন + লাইভ সিঙ্ক",
    icon: (
      <CheckCircleIcon
        size={22}
        className="text-bd-green-700 dark:text-emerald-300"
      />
    ),
  },
];

const STATS = [
  { value: "৫টি", label: "শ্রেণি সাপোর্ট", sub: "১ম – ৫ম শ্রেণি" },
  { value: "১০০%", label: "অফলাইন PWA", sub: "তাৎক্ষণিক সিঙ্ক" },
  { value: "০৳", label: "সম্পূর্ণ ফ্রি", sub: "ওপেন সোর্স" },
  { value: "∞", label: "শিক্ষার্থী", sub: "সীমাহীন রেকর্ড" },
];

const PREVIEW_CLASSES = [
  { name: "প্রথম শ্রেণি", present: "৯৮%", count: "৪২/৪৩" },
  { name: "তৃতীয় শ্রেণি", present: "৯৫%", count: "৩৮/৪০" },
  { name: "পঞ্চম শ্রেণি", present: "৯৭%", count: "৩৫/৩৬" },
];

const LOGIN_PORTALS = [
  {
    to: "/login",
    title: "সাধারণ লগইন (সকল ব্যবহারকারী)",
    subtitle: "শিক্ষক, প্রধান শিক্ষক ও বিদ্যালয় অ্যাডমিন",
    badge: "সকল স্কুল",
    tone: "emerald",
  },
  {
    to: "/login?returnTo=/app/admin",
    title: "বিদ্যালয় অ্যাডমিন প্যানেল",
    subtitle: "নিজ বিদ্যালয়ের শিক্ষক, শিক্ষার্থী ও সেটিংস ব্যবস্থাপনা",
    badge: "নিজ বিদ্যালয়",
    tone: "sky",
  },
  {
    to: "/login?returnTo=/app/master-admin",
    title: "সেন্ট্রাল অ্যাডমিন প্যানেল",
    subtitle: "অ্যাপের অধীন সকল বিদ্যালয়, অ্যাক্সেস ও সিস্টেম নিয়ন্ত্রণ",
    badge: "সকল বিদ্যালয়",
    tone: "amber",
  },
] as const;

type FooterDocKey = "privacy" | "terms" | "help";

const FOOTER_DOCS: Record<
  FooterDocKey,
  { readonly title: string; readonly points: readonly string[] }
> = {
  privacy: {
    title: "গোপনীয়তা ও ডেটা সুরক্ষা নীতি",
    points: [
      "প্রতিটি বিদ্যালয়ের শিক্ষার্থী, হাজিরা ও ফলাফলের ডেটা সম্পূর্ণ আলাদা স্কুল-স্কোপে (Row-Level Security) সংরক্ষিত থাকে।",
      "অফলাইন ব্যবহারের জন্য ডেটা কেবল আপনার ডিভাইসের ব্রাউজারে নিরাপদভাবে সংরক্ষিত হয় এবং অনুমোদিত লগইন ছাড়া অন্য কেউ দেখতে পারে না।",
      "ব্যক্তিগত পাসওয়ার্ড কখনো প্লেইনটেক্সটে সংরক্ষণ করা হয় না।",
    ],
  },
  terms: {
    title: "ব্যবহারের শর্তাবলি",
    points: [
      "এই পোর্টালটি সরকারি প্রাথমিক বিদ্যালয়ের একাডেমিক ব্যবস্থাপনা, দৈনিক হাজিরা, FLN/MTR ও ফলাফল প্রস্তুতির জন্য নির্মিত।",
      "প্রতিটি বিদ্যালয়ের প্রধান শিক্ষক বা অনুমোদিত অ্যাডমিন নিজ বিদ্যালয়ের শিক্ষক অ্যাকাউন্ট অনুমোদন ও ডেটা যাচাইয়ের দায়িত্ব পালন করবেন।",
      "সিস্টেম অ্যাডমিন প্রয়োজনে অনিয়মিত বা স্থগিত বিদ্যালয়ের অ্যাক্সেস নিয়ন্ত্রণ করতে পারবেন।",
    ],
  },
  help: {
    title: "সহায়তা ও দ্রুত নির্দেশিকা",
    points: [
      "নতুন বিদ্যালয় চালু করতে 'শুরু করুন → নতুন বিদ্যালয় চালু করুন' ট্যাব ব্যবহার করুন; সাথে সাথেই আপনার ইউনিক স্কুল কোড তৈরি হবে।",
      "সহকারী শিক্ষক হিসেবে যোগ দিতে প্রধান শিক্ষকের কাছ থেকে স্কুল কোড নিয়ে 'বিদ্যমান বিদ্যালয়ে যোগ দিন' ট্যাবে নিবন্ধন করুন।",
      "পাসওয়ার্ড ভুলে গেলে বা অ্যাক্সেস অনুমোদনের জন্য নিজ বিদ্যালয়ের অ্যাডমিন অথবা সেন্ট্রাল অ্যাডমিনের সাথে যোগাযোগ করুন।",
    ],
  },
};

export default function Landing() {
  const [loginMenuOpen, setLoginMenuOpen] = useState(false);
  const [footerDoc, setFooterDoc] = useState<FooterDocKey | null>(null);

  useEffect(() => {
    if (!footerDoc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFooterDoc(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [footerDoc]);
  const loginMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!loginMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        loginMenuRef.current &&
        !loginMenuRef.current.contains(e.target as Node)
      ) {
        setLoginMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLoginMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [loginMenuOpen]);

  return (
    <div className="min-h-full w-full max-w-full overflow-x-clip bg-surface dark:bg-slate-950 text-text-primary">
      {/* Sticky Top Navigation Bar */}
      <div className="sticky top-0 z-40 bg-bd-green-950/95 backdrop-blur-md border-b border-white/10 text-white">
        <div className="max-w-6xl mx-auto px-4 lg:px-6">
          {/* Top Navigation Bar — Clean Single-Row Enterprise Controls */}
          <nav
            aria-label="প্রধান নেভিগেশন"
            className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-3 md:py-3.5"
          >
            <AppLogo
              size={42}
              theme="light"
              title="সরকারি প্রাথমিক শিক্ষা"
              subtitle="BD-GPS ডিজিটাল পোর্টাল"
              className="min-w-0 max-w-full"
            />
            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
              <DarkModeToggle variant="hero" />

              {/* Unified Role-Aware Portal Login Menu */}
              <div ref={loginMenuRef} className="sm:relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={loginMenuOpen}
                  onClick={() => setLoginMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-heading font-semibold text-white bg-white/10 hover:bg-white/15 border border-white/25 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>পোর্টাল লগইন</span>
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    className={`shrink-0 transition-transform duration-200 ${loginMenuOpen ? "rotate-180" : ""}`}
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>

                {loginMenuOpen && (
                  <div
                    role="menu"
                    aria-label="লগইন পোর্টাল নির্বাচন"
                    className="absolute left-0 right-0 sm:left-auto sm:right-0 top-full mt-2.5 sm:w-[22rem] rounded-2xl border border-bd-green-200/80 dark:border-emerald-400/25 bg-white dark:bg-bd-green-950 text-slate-900 dark:text-white shadow-2xl ring-1 ring-black/5 dark:ring-emerald-300/10 p-2.5 z-50"
                  >
                    <div className="flex items-center justify-between px-2.5 pb-2 mb-2 border-b border-bd-green-100 dark:border-emerald-800/60">
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-bd-green-600 dark:bg-emerald-400 shrink-0" />
                        <span className="text-micro font-heading font-bold uppercase tracking-wider text-bd-green-800 dark:text-emerald-200">
                          লগইন পোর্টাল নির্বাচন করুন
                        </span>
                      </div>
                      <span className="text-micro font-semibold text-slate-500 dark:text-emerald-300/70">
                        BD-GPS
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {LOGIN_PORTALS.map((item) => {
                        const iconBoxClass =
                          item.tone === "amber"
                            ? "bg-amber-500/15 dark:bg-amber-400/15 text-amber-700 dark:text-amber-300 border-amber-400/30"
                            : item.tone === "sky"
                              ? "bg-sky-500/15 dark:bg-sky-400/15 text-sky-700 dark:text-sky-300 border-sky-400/30"
                              : "bg-emerald-500/15 dark:bg-emerald-400/15 text-bd-green-700 dark:text-emerald-300 border-emerald-400/30";
                        const badgeClass =
                          item.tone === "amber"
                            ? "bg-amber-100 dark:bg-amber-900/70 text-amber-800 dark:text-amber-200 border-amber-200/80 dark:border-amber-700/60"
                            : item.tone === "sky"
                              ? "bg-sky-100 dark:bg-sky-900/70 text-sky-800 dark:text-sky-200 border-sky-200/80 dark:border-sky-700/60"
                              : "bg-emerald-100 dark:bg-emerald-900/70 text-bd-green-800 dark:text-emerald-200 border-emerald-200/80 dark:border-emerald-700/60";
                        return (
                          <Link
                            key={item.to}
                            to={item.to}
                            role="menuitem"
                            onClick={() => setLoginMenuOpen(false)}
                            className="group flex items-start gap-3 rounded-xl border border-slate-200/70 dark:border-emerald-800/50 bg-slate-50/80 dark:bg-white/[0.04] hover:border-bd-green-300 dark:hover:border-emerald-500/50 hover:bg-bd-green-50/90 dark:hover:bg-emerald-900/50 px-3 py-2.5 transition-all duration-150"
                          >
                            <div
                              className={`mt-0.5 w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${iconBoxClass}`}
                            >
                              {item.tone === "amber" ? (
                                <ZapIcon size={17} />
                              ) : item.tone === "sky" ? (
                                <ShieldCheckIcon size={17} />
                              ) : (
                                <DashboardIcon size={17} />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-heading font-bold text-slate-900 dark:text-white leading-snug">
                                  {item.title}
                                </span>
                                <span
                                  className={`shrink-0 rounded-full border px-2 py-0.5 text-micro font-bold ${badgeClass}`}
                                >
                                  {item.badge}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 mt-0.5">
                                <p className="text-xs text-slate-600 dark:text-emerald-100/75 leading-relaxed">
                                  {item.subtitle}
                                </p>
                                <ArrowRightIcon
                                  size={14}
                                  className="shrink-0 text-slate-400 dark:text-emerald-300/60 group-hover:text-bd-green-700 dark:group-hover:text-emerald-200 group-hover:translate-x-0.5 transition-all"
                                />
                              </div>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <Link
                to="/signup"
                className="inline-flex items-center justify-center min-h-[40px] px-4 sm:px-5 py-2 rounded-full bg-white text-bd-green-900 dark:text-bd-green-900 text-xs sm:text-sm font-heading font-bold hover:bg-bd-green-50 transition-all shadow-lg whitespace-nowrap"
              >
                শুরু করুন
              </Link>
            </div>
          </nav>
        </div>
      </div>

      {/* Hero — Flagship Bangladesh Bottle-Green & Crimson Sun Editorial Layout */}
      <header className="relative bg-bd-green-950 text-white">
        {/* Deep National Bottle-Green Gradient + Subtle Crimson Rising Sun Glow */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute inset-0 bg-gradient-to-br from-bd-green-900 via-bd-green-950 to-emerald-950" />
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div className="absolute -top-24 -right-20 w-96 h-96 rounded-full bg-bd-red-600/20 blur-3xl" />
          <div className="absolute top-1/3 right-1/4 w-72 h-72 rounded-full bg-bd-red-500/15 blur-3xl" />
          <div className="absolute -bottom-32 -left-24 w-96 h-96 rounded-full bg-bd-green-500/20 blur-3xl" />
        </div>
        {/* Subtle institutional dot pattern */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-5"
          style={{
            backgroundImage:
              "radial-gradient(rgba(255,255,255,0.6) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        />

        <div className="relative max-w-6xl mx-auto px-4 lg:px-6">
          {/* Asymmetric Editorial Hero */}
          <div className="py-10 sm:py-14 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left — Authoritative Hind Siliguri Headline & Actions */}
            <div className="lg:col-span-7 text-center lg:text-left">
              <div className="inline-flex max-w-full flex-wrap items-center justify-center lg:justify-start gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur border border-white/15 text-white/95 text-xs sm:text-sm font-medium mb-6">
                <span className="w-2.5 h-2.5 shrink-0 rounded-full bg-bd-red-500 ring-4 ring-bd-red-500/25" />
                <span>
                  গণপ্রজাতন্ত্রী বাংলাদেশ সরকার • সরকারি প্রাথমিক শিক্ষা পোর্টাল
                </span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-heading font-bold text-white leading-tight mb-5">
                সরকারি প্রাথমিক বিদ্যালয়ের
                <span className="block mt-1 bg-gradient-to-r from-emerald-200 via-white to-amber-200 bg-clip-text text-transparent">
                  স্মার্ট ডিজিটাল ব্যবস্থাপনা
                </span>
              </h1>

              <p className="text-base sm:text-lg text-white/80 mb-8 max-w-2xl mx-auto lg:mx-0 leading-relaxed">
                ১ম থেকে ৫ম শ্রেণির দৈনিক হাজিরা, নম্বর এন্ট্রি, FLN, MTR ও সরকারি A4
                ফলাফল কার্ড — সব এক জায়গায়।
                <span className="text-white font-semibold">
                  {" "}
                  অফলাইনে নির্বিঘ্ন কাজ ও অনলাইনে তাৎক্ষণিক লাইভ সিঙ্ক।
                </span>
              </p>

              <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3.5">
                <Link
                  to="/signup"
                  className="inline-flex max-w-full w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-white text-bd-green-900 dark:text-bd-green-900 px-7 py-3.5 text-sm sm:text-base font-heading font-bold shadow-xl hover:bg-bd-green-50 hover:-translate-y-0.5 transition-all"
                >
                  <span>বিনামূল্যে শুরু করুন</span>
                  <ArrowRightIcon size={16} className="shrink-0" />
                </Link>
                <a
                  href="#features"
                  className="inline-flex max-w-full w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-white/10 text-white border border-white/20 px-6 py-3.5 text-sm sm:text-base font-heading font-semibold hover:bg-white/15 transition-colors"
                >
                  <span>ফিচারসমূহ দেখুন</span>
                </a>
              </div>

              {/* Compact Institutional Metrics */}
              <div className="mt-10 grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                {STATS.map((s) => (
                  <div
                    key={s.label}
                    className="rounded-2xl bg-white/10 backdrop-blur border border-white/15 px-3 py-3.5 text-center lg:text-left"
                  >
                    <div className="text-xl sm:text-2xl font-heading font-bold text-white">
                      {s.value}
                    </div>
                    <div className="text-xs sm:text-sm font-semibold text-emerald-100 mt-0.5">
                      {s.label}
                    </div>
                    <div className="text-xs text-white/65">{s.sub}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right — Tactile Live School Telemetry Card */}
            <div className="lg:col-span-5">
              <div className="relative rounded-3xl bg-white/10 backdrop-blur-md border border-white/20 p-5 sm:p-6 shadow-2xl">
                {/* Preview Card Header */}
                <div className="flex items-center justify-between gap-3 pb-4 border-b border-white/15">
                  <div className="flex items-center gap-3 min-w-0">
                    <AppLogoMark size={38} glow={false} />
                    <div className="min-w-0">
                      <p className="font-heading font-bold text-sm sm:text-base text-white truncate">
                        সরকারি প্রাথমিক বিদ্যালয় (নমুনা)
                      </p>
                      <p className="text-xs text-emerald-200/90 truncate">
                        সরকারি প্রাথমিক শিক্ষা • ১ম–৫ম শ্রেণি
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-400/20 border border-emerald-300/30 text-xs font-semibold text-emerald-100 shrink-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    লাইভ সিঙ্ক
                  </span>
                </div>

                {/* Daily Attendance Progress Block */}
                <div className="mt-4 rounded-2xl bg-bd-green-950/60 border border-white/10 p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-medium text-white/80">
                      আজকের সমন্বিত উপস্থিতি
                    </span>
                    <span className="text-lg font-heading font-bold text-emerald-200 tabular-nums">
                      ৯৬.৬%
                    </span>
                  </div>
                  <div className="mt-2.5 h-2 w-full rounded-full bg-white/15 overflow-hidden">
                    <div className="h-full w-11/12 rounded-full bg-gradient-to-r from-emerald-400 to-bd-green-300" />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-white/70">
                    <span>উপস্থিত: ১১৫ জন</span>
                    <span>অটো-সেভ সক্রিয়</span>
                  </div>
                </div>

                {/* Mini Class Telemetry List */}
                <div className="mt-3.5 space-y-2">
                  {PREVIEW_CLASSES.map((cls) => (
                    <div
                      key={cls.name}
                      className="flex items-center justify-between rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5 text-xs sm:text-sm"
                    >
                      <span className="font-medium text-white/95">
                        {cls.name}
                      </span>
                      <div className="flex items-center gap-2.5 tabular-nums">
                        <span className="text-white/70">{cls.count}</span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 font-semibold text-xs">
                          {cls.present}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Preview Footer Strip */}
                <div className="mt-4 pt-3.5 border-t border-white/15 flex items-center justify-between gap-2 text-xs text-white/75">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheckIcon
                      size={14}
                      className="text-emerald-300 shrink-0"
                    />
                    <span>IndexedDB নিরাপদ ব্যাকআপ</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-amber-200 font-medium">
                    <ZapIcon size={14} className="shrink-0" />
                    <span>তাৎক্ষণিক আপডেট</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Institutional Trust & Architecture Ribbon */}
      <div className="border-b border-border bg-surface-raised dark:bg-slate-900/80">
        <div className="max-w-6xl mx-auto px-4 lg:px-6 py-4 flex flex-wrap items-center justify-center gap-4 lg:gap-7 text-xs sm:text-sm text-text-secondary dark:text-slate-300">
          <span className="inline-flex items-center gap-2 font-medium">
            <span className="w-2 h-2 shrink-0 bg-bd-green-600 rounded-full animate-pulse" />
            <span>অফলাইন-ফার্স্ট PWA</span>
          </span>
          <span className="hidden md:block w-px h-4 bg-border" />
          <span className="inline-flex items-center gap-1.5 font-medium">
            <SyncLiveIcon
              size={16}
              className="text-bd-red-600 dark:text-rose-400 shrink-0"
            />
            <span>ডিভাইস জুড়ে লাইভ সিঙ্ক</span>
          </span>
          <span className="hidden md:block w-px h-4 bg-border" />
          <span className="inline-flex items-center gap-1.5 font-medium">
            <ShieldCheckIcon
              size={16}
              className="text-bd-green-700 dark:text-emerald-400 shrink-0"
            />
            <span>সব ডেটা আপনার ব্রাউজারে সুরক্ষিত</span>
          </span>
          <span className="hidden md:block w-px h-4 bg-border" />
          <span className="inline-flex items-center gap-1.5 font-medium">
            <PrinterIcon
              size={16}
              className="text-bd-green-800 dark:text-emerald-300 shrink-0"
            />
            <span>সরকারি A4 প্রিন্ট রেডি</span>
          </span>
        </div>
      </div>

      {/* Flagship Bento Features Section */}
      <section
        id="features"
        className="py-14 lg:py-24 bg-white dark:bg-slate-900 border-b border-border-hairline dark:border-slate-800"
      >
        <div className="max-w-6xl mx-auto px-4 lg:px-6">
          <div className="max-w-2xl mx-auto text-center mb-10 lg:mb-14">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-bd-green-50 dark:bg-emerald-950/50 border border-bd-green-200 dark:border-emerald-800/60 text-bd-green-800 dark:text-emerald-300 text-xs font-heading font-semibold mb-3">
              <span className="w-1.5 h-1.5 rounded-full bg-bd-red-500" />
              সম্পূর্ণ প্রাথমিক বিদ্যালয় স্যুট
            </span>
            <h2 className="text-2xl sm:text-3xl xl:text-4xl font-heading font-bold text-gray-900 dark:text-slate-100 mb-3">
              সবকিছু এক জায়গায়, নির্ভুল ও দ্রুত
            </h2>
            <p className="text-sm sm:text-base text-gray-600 dark:text-slate-300">
              সরকারি প্রাথমিক শিক্ষকদের দৈনন্দিন কাজের জন্য বিশেষভাবে ডিজাইন করা
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {FEATURES.map((f, i) => (
              <div
                key={f.title}
                className={`group relative overflow-hidden rounded-3xl border p-6 transition-all duration-normal hover:shadow-xl hover:-translate-y-1 ${
                  i === 0
                    ? "md:col-span-2 bg-gradient-to-br from-bd-green-50 to-emerald-50/60 dark:from-emerald-950/50 dark:to-teal-950/30 border-bd-green-200 dark:border-emerald-800/50"
                    : i === 3
                      ? "md:col-span-2 bg-gradient-to-br from-amber-50/90 to-orange-50/40 dark:from-amber-950/30 dark:to-orange-950/20 border-amber-200/80 dark:border-amber-800/40"
                      : i === 7
                        ? "lg:col-span-3 bg-gradient-to-r from-bd-green-50 via-emerald-50/60 to-bd-red-50/40 dark:from-emerald-950/40 dark:via-slate-900 dark:to-rose-950/20 border-bd-green-200 dark:border-emerald-800/50"
                        : "border-gray-200/80 dark:border-slate-800 bg-white dark:bg-slate-800/60 hover:border-bd-green-300 dark:hover:border-emerald-700/60"
                }`}
              >
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div className="w-11 h-11 rounded-2xl bg-white dark:bg-slate-800 border border-gray-200/80 dark:border-slate-700 shadow-sm flex items-center justify-center group-hover:scale-105 transition-transform">
                    {f.icon}
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-white/80 dark:bg-slate-900/70 border border-gray-200/80 dark:border-slate-700 text-xs font-heading font-semibold text-bd-green-800 dark:text-emerald-300">
                    {f.badge}
                  </span>
                </div>
                <h3 className="text-lg font-heading font-bold text-gray-900 dark:text-slate-100 mb-2">
                  {f.title}
                </h3>
                <p className="text-sm text-gray-600 dark:text-slate-300 leading-relaxed">
                  {f.desc}
                </p>
              </div>
            ))}
          </div>

          {/* Multi-Format Data Strip */}
          <div className="mt-8 rounded-3xl bg-bd-green-950 dark:bg-slate-800 text-white p-6 md:p-8 flex flex-col md:flex-row items-center justify-between gap-6 text-center md:text-left border border-bd-green-800/60 dark:border-slate-700 relative overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-12 w-40 h-40 rounded-full bg-bd-red-500/20 blur-2xl"
            />
            <div className="relative">
              <h3 className="font-heading font-bold text-lg sm:text-xl text-white">
                .xlsx • .csv • .json — সব ফরম্যাটে ডেটা আদান-প্রদান
              </h3>
              <p className="text-sm text-emerald-100/80 mt-1">
                যেকোনো ফাইল থেকে এক ক্লিকে ইমপোর্ট, নিরাপদ ব্যাকআপ এক্সপোর্ট — হাতে
                লেখাও যোগ করা যায়
              </p>
            </div>
            <div className="relative flex flex-wrap justify-center gap-2">
              <span className="px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs sm:text-sm font-semibold">
                Excel (.xlsx)
              </span>
              <span className="px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs sm:text-sm font-semibold">
                CSV
              </span>
              <span className="px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs sm:text-sm font-semibold">
                JSON
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 3-Step Institutional Onboarding */}
      <section className="py-14 lg:py-20 bg-surface-raised dark:bg-slate-950">
        <div className="max-w-6xl mx-auto px-4 lg:px-6">
          <div className="text-center max-w-xl mx-auto mb-10">
            <h2 className="text-2xl sm:text-3xl font-heading font-bold text-gray-900 dark:text-slate-100">
              মাত্র ৩ ধাপে বিদ্যালয় ডিজিটাল করুন
            </h2>
          </div>
          <div className="grid md:grid-cols-3 gap-5 sm:gap-6">
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800 p-6 text-center shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-bd-green-800 text-white font-heading text-lg font-bold flex items-center justify-center mx-auto mb-4 shadow-md">
                ০১
              </div>
              <h3 className="font-heading font-bold text-lg text-gray-900 dark:text-slate-100">
                সাইন আপ করুন
              </h3>
              <p className="text-sm text-gray-600 dark:text-slate-400 mt-2">
                বিদ্যালয়ের নাম ও ইমেইল দিয়ে তাৎক্ষণিক অ্যাডমিন অ্যাকাউন্ট তৈরি করুন
              </p>
            </div>
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800 p-6 text-center shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-bd-red-600 text-white font-heading text-lg font-bold flex items-center justify-center mx-auto mb-4 shadow-md">
                ০২
              </div>
              <h3 className="font-heading font-bold text-lg text-gray-900 dark:text-slate-100">
                শিক্ষার্থী যোগ করুন
              </h3>
              <p className="text-sm text-gray-600 dark:text-slate-400 mt-2">
                হাতে লিখুন বা Excel/CSV থেকে পুরো শ্রেণির তালিকা একসাথে ইমপোর্ট করুন
              </p>
            </div>
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-gray-200/80 dark:border-slate-800 p-6 text-center shadow-sm">
              <div className="w-12 h-12 rounded-2xl bg-bd-green-800 text-white font-heading text-lg font-bold flex items-center justify-center mx-auto mb-4 shadow-md">
                ০৩
              </div>
              <h3 className="font-heading font-bold text-lg text-gray-900 dark:text-slate-100">
                ফলাফল প্রিন্ট করুন
              </h3>
              <p className="text-sm text-gray-600 dark:text-slate-400 mt-2">
                এক ক্লিকে সরকারি A4 প্রিন্ট-রেডি ফলাফল কার্ড ও MTR — অফলাইনেও
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Flagship Institutional CTA */}
      <section className="py-12 lg:py-20 bg-white dark:bg-slate-950">
        <div className="max-w-5xl mx-auto px-4 lg:px-6">
          <div className="rounded-3xl bg-gradient-to-br from-bd-green-900 via-bd-green-800 to-emerald-900 p-7 sm:p-10 xl:p-14 text-center text-white relative overflow-hidden shadow-2xl">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 -right-20 w-72 h-72 bg-bd-red-500/25 rounded-full blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 bg-emerald-400/20 rounded-full blur-3xl"
            />
            <div className="relative flex flex-col items-center">
              <AppLogoMark size={54} className="mb-4" />
              <h2 className="text-2xl sm:text-3xl xl:text-4xl font-heading font-bold mb-3">
                আজই শুরু করুন
              </h2>
              <p className="text-sm sm:text-base text-white/85 mb-8 max-w-xl mx-auto leading-relaxed">
                বাংলাদেশের সকল সরকারি প্রাথমিক বিদ্যালয়ের আধুনিক ও ডিজিটাল
                ব্যবস্থাপনার জন্য নির্মিত
              </p>
              <Link
                to="/signup"
                className="inline-flex max-w-full items-center justify-center gap-2 rounded-full bg-white text-bd-green-900 dark:text-bd-green-900 px-6 py-3.5 sm:px-8 sm:py-4 text-sm sm:text-base font-heading font-bold shadow-xl hover:bg-bd-green-50 hover:-translate-y-0.5 transition-all text-center"
              >
                <span>বিনামূল্যে অ্যাকাউন্ট তৈরি করুন</span>
                <ArrowRightIcon size={16} className="shrink-0" />
              </Link>
              <p className="mt-4 text-xs sm:text-sm text-white/70">
                দ্রুত সেটআপ • অফলাইনে সুরক্ষিত ও অনলাইনে অটো-সিঙ্ক
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Institutional Footer */}
      <footer className="border-t border-border py-8 bg-surface-raised dark:bg-slate-950">
        <div className="max-w-6xl mx-auto px-4 lg:px-6 flex flex-col lg:flex-row items-center justify-between gap-4 text-sm text-text-secondary dark:text-slate-400 text-center lg:text-left">
          <div className="flex items-center gap-2.5">
            <AppLogoMark size={26} glow={false} />
            <p className="font-medium">
              © {new Date().getFullYear()} সরকারি প্রাথমিক শিক্ষা পোর্টাল (BD-GPS)
              • ওপেন সোর্স PWA
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4 lg:gap-5">
            <Link
              to="/verify"
              className="text-bd-green-800 dark:text-emerald-300 hover:underline font-semibold transition-colors"
            >
              সনদ যাচাই
            </Link>
            <button
              type="button"
              onClick={() => setFooterDoc("privacy")}
              className="hover:text-bd-green-800 dark:hover:text-emerald-300 font-medium transition-colors cursor-pointer"
            >
              গোপনীয়তা নীতি
            </button>
            <button
              type="button"
              onClick={() => setFooterDoc("terms")}
              className="hover:text-bd-green-800 dark:hover:text-emerald-300 font-medium transition-colors cursor-pointer"
            >
              শর্তাবলি
            </button>
            <button
              type="button"
              onClick={() => setFooterDoc("help")}
              className="hover:text-bd-green-800 dark:hover:text-emerald-300 font-medium transition-colors cursor-pointer"
            >
              সহায়তা
            </button>
            <span className="inline-flex items-center gap-2">
              <span className="w-2 h-2 shrink-0 bg-bd-green-600 rounded-full" />
              <span>অফলাইন ও লাইভ সিঙ্ক</span>
            </span>
            <a
              href="https://github.com/yusufdupsc1/students-tracker"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium hover:text-bd-green-800 dark:hover:text-emerald-300 transition-colors"
            >
              GitHub
            </a>
          </div>
        </div>
      </footer>

      {footerDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="footer-doc-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onClick={() => setFooterDoc(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h2
                id="footer-doc-title"
                className="text-lg font-heading font-bold text-slate-900 dark:text-white"
              >
                {FOOTER_DOCS[footerDoc].title}
              </h2>
              <button
                type="button"
                aria-label="বন্ধ করুন"
                onClick={() => setFooterDoc(null)}
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-lg font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
              >
                ×
              </button>
            </div>
            <ul className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300 leading-relaxed list-disc pl-5">
              {FOOTER_DOCS[footerDoc].points.map((pt) => (
                <li key={pt}>{pt}</li>
              ))}
            </ul>
            <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setFooterDoc(null)}
                className="px-4 py-2 rounded-xl bg-bd-green-700 hover:bg-bd-green-800 text-white text-xs font-heading font-bold transition-colors cursor-pointer"
              >
                বুঝেছি
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

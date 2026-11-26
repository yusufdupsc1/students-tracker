import { Link } from "react-router-dom";
import {
  AppLogo,
  DashboardIcon,
  ReportCardIcon,
  SkillGapIcon,
  DataEntryIcon,
  ProgressIcon,
  QrIcon,
  ImportIcon,
  ShieldCheckIcon,
  ZapIcon,
  PrinterIcon,
  CheckCircleIcon,
} from "../components/Icons";

const FEATURES = [
  {
    title: "ড্যাশবোর্ড ও ক্লাস্টার অ্যানালিটিক্স",
    desc: "সম্পূর্ণ স্কুলের এক নজরে সারসংক্ষেপ — গড়, পাস রেট, A+ গণনা ও বিষয়ভিত্তিক বিশ্লেষণ।",
    icon: (
      <DashboardIcon
        size={22}
        className="text-emerald-700 dark:text-emerald-400"
      />
    ),
  },
  {
    title: "স্কিল-গ্যাপ হিটম্যাপ ও ইন্টারভেনশন",
    desc: "বাংলা ও গণিত মাইক্রো-দক্ষতার লাইভ হিটম্যাপ — ঝুঁকিপূর্ণ শিক্ষার্থী চিহ্নিতকরণ ও রিমিডিয়াল অ্যাকশন।",
    icon: (
      <SkillGapIcon size={22} className="text-amber-700 dark:text-amber-400" />
    ),
  },
  {
    title: "ডেটা এন্ট্রি কনসোল ও ককপিট",
    desc: "১ম-৫ম শ্রেণির একাডেমিক ও FLN মূল্যায়নের এন্ট্রি অগ্রগতি ট্র্যাকিং — এক ক্লিকে সরাসরি ফর্মে জাম্প।",
    icon: (
      <DataEntryIcon
        size={22}
        className="text-purple-700 dark:text-purple-400"
      />
    ),
  },
  {
    title: "বার্ষিক সমন্বিত ফলাফল কার্ড",
    desc: "৩ প্রান্তিকের সমন্বিত মেধা ও GPA — A4 রয়্যাল ফরম্যাটে প্রিন্ট-রেডি সার্টিফিকেট ও অভিভাবক বার্তা।",
    icon: (
      <ReportCardIcon size={22} className="text-blue-700 dark:text-blue-400" />
    ),
  },
  {
    title: "FLN ও MTR ট্র্যাকিং",
    desc: "জাতীয় প্রাথমিক নির্দেশিকা অনুযায়ী বেইজলাইন, মিডলাইন ও এন্ডলাইন মূল্যায়নের অগ্রগতি ও সরকারি ফর্ম।",
    icon: (
      <ProgressIcon size={22} className="text-teal-700 dark:text-teal-400" />
    ),
  },
  {
    title: "QR আইডি ও ডিজিটাল হাজিরা",
    desc: "প্রতিটি শিক্ষার্থীর কিউআর কোড — দ্রুত স্ক্যান, ডিজিটাল আইডি কার্ড ও নিরাপদ অভিভাবক যোগাযোগ।",
    icon: <QrIcon size={22} className="text-indigo-700 dark:text-indigo-400" />,
  },
  {
    title: "স্মার্ট মাল্টি-ফরম্যাট ইমপোর্ট",
    desc: "Excel (.xlsx), CSV, JSON থেকে সরাসরি ডেটা আমদানি — ভ্যালিডেশন প্রিভিউ সহ, সব ক্লাস ১-৫।",
    icon: <ImportIcon size={22} className="text-rose-700 dark:text-rose-400" />,
  },
  {
    title: "১০০% অফলাইন PWA আর্কিটেকচার",
    desc: "কোনো ইন্টারনেটের প্রয়োজন নেই — সমস্ত ডেটা লোকাল ব্রাউজার IndexedDB তে সম্পূর্ণ সুরক্ষিত।",
    icon: (
      <CheckCircleIcon
        size={22}
        className="text-emerald-700 dark:text-emerald-400"
      />
    ),
  },
];

const STATS = [
  { value: "৫", label: "ক্লাস সাপোর্ট", sub: "১ম - ৫ম শ্রেণি" },
  { value: "১০০%", label: "অফলাইন", sub: "PWA" },
  { value: "০৳", label: "খরচ", sub: "ওপেন সোর্স" },
  { value: "∞", label: "শিক্ষার্থী", sub: "আনলিমিটেড" },
];

export default function Landing() {
  return (
    <div className="min-h-full w-full max-w-full overflow-x-hidden bg-white dark:bg-slate-950">
      {/* Hero — refined, professional, trending mesh gradient */}
      <header className="relative overflow-hidden bg-emerald-950">
        {/* Mesh gradient — trending 2024-2025 */}
        <div className="absolute inset-0 bg-gradient-to-br from-bd-green-900 via-emerald-950 to-emerald-900" />
        <div className="pointer-events-none absolute inset-0 opacity-30">
          <div className="absolute -top-24 -right-24 w-[600px] h-[600px] bg-emerald-600 rounded-full blur-[120px] opacity-20" />
          <div className="absolute -bottom-32 -left-32 w-[700px] h-[700px] bg-teal-600 rounded-full blur-[130px] opacity-15" />
        </div>
        {/* Subtle grid */}
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.04]"
          style={{
            backgroundImage: `linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)`,
            backgroundSize: "32px 32px",
          }}
        />

        <div className="relative max-w-6xl mx-auto px-4 lg:px-6">
          {/* Top bar */}
          <nav className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 xl:gap-4 py-4 xl:py-6">
            <AppLogo size={42} theme="light" className="min-w-0 max-w-full" />
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to="/login"
                className="px-3 py-2 xl:px-5 xl:py-2.5 text-xs sm:text-sm font-medium text-white/90 hover:text-white transition-colors whitespace-nowrap"
              >
                লগইন
              </Link>
              <Link
                to="/login?role=admin"
                className="px-3 py-2 xl:px-4 xl:py-2.5 text-xs sm:text-sm font-medium text-white/90 hover:text-white transition-colors border border-white/30 rounded-lg whitespace-nowrap"
              >
                অ্যাডমিন লগইন
              </Link>
              <Link
                to="/signup"
                className="px-4 py-2 xl:px-6 xl:py-2.5 rounded-full bg-white text-bd-green-900 dark:text-bd-green-900 text-xs sm:text-sm font-semibold hover:bg-white/95 transition-colors shadow-lg whitespace-nowrap"
              >
                শুরু করুন
              </Link>
            </div>
          </nav>

          {/* Hero content */}
          <div className="py-10 sm:py-14 xl:py-24 text-center">
            <div className="inline-flex max-w-full flex-wrap items-center justify-center gap-2 px-3 sm:px-4 py-1.5 sm:py-2 rounded-full bg-white/10 backdrop-blur border border-white/15 text-white/90 text-xs sm:text-sm mb-6 sm:mb-8">
              <span className="w-2 h-2 shrink-0 rounded-full bg-emerald-400 animate-pulse" />
              <span>১০০% অফলাইন • কোনো সার্ভার লাগে না • PWA</span>
            </div>

            <h1 className="text-4xl lg:text-5xl xl:text-6xl font-heading font-bold text-white mb-6 leading-[1.05]">
              স্কুলের রেজাল্ট
              <br />
              <span className="bg-gradient-to-r from-emerald-200 to-teal-200 bg-clip-text text-transparent">
                এখন ডিজিটাল
              </span>
            </h1>

            <p className="text-base sm:text-lg xl:text-xl text-white/75 mb-8 sm:mb-10 max-w-2xl mx-auto leading-relaxed">
              সরকারি প্রাথমিক বিদ্যালয় (১ম - ৫ম শ্রেণি) — হাজিরা, নম্বর, ফলাফল কার্ড,
              MTR — সব এক জায়গায়।
              <span className="text-white font-medium"> ইন্টারনেট ছাড়াই।</span>
            </p>

            <div className="flex flex-col lg:flex-row justify-center gap-4">
              <Link
                to="/signup"
                className="inline-flex max-w-full items-center justify-center gap-2 rounded-full bg-white text-bd-green-900 dark:text-bd-green-900 px-6 py-3.5 sm:px-8 sm:py-4 text-sm sm:text-base font-semibold shadow-xl shadow-black/10 hover:shadow-2xl hover:shadow-black/15 hover:-translate-y-0.5 transition-all"
              >
                <span>বিনামূল্যে শুরু করুন</span>
                <svg
                  className="w-4 h-4 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9 5l7 7-7 7"
                  />
                </svg>
              </Link>
            </div>

            <p className="mt-6 text-sm text-white/60">
              কোনো ক্রেডিট কার্ড লাগে না • ওপেন সোর্স • আজীবন ফ্রি
            </p>

            {/* Admin access notice */}
            <div className="mt-10 rounded-2xl bg-white/10 backdrop-blur border border-white/15 p-4 sm:p-5 max-w-md mx-auto">
              <h3 className="text-sm font-semibold text-emerald-100 mb-2 flex items-center gap-2">
                <ShieldCheckIcon size={14} className="text-emerald-400 shrink-0" />
                <span>অ্যাডমিন লগইন ও নিরাপত্তা</span>
              </h3>
              <div className="text-xs text-white/80 space-y-2">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="text-white/60">ইউজারনেম:</span>
                  <span className="font-mono font-bold text-white">admin</span>
                </div>
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="text-white/60">পাসওয়ার্ড:</span>
                  <span className="font-mono text-white/70">
                    •••••••• (সিস্টিম মাস্টার কী)
                  </span>
                </div>
              </div>
              <p className="text-micro text-white/50 mt-2">
                অ্যাডমিন ড্যাশবোর্ডে যেতে অ্যাডমিন লগইন বাটনে ক্লিক করুন
              </p>
            </div>

            {/* Stats bar — bento style */}
            <div className="mt-12 sm:mt-16 grid grid-cols-2 lg:grid-cols-4 gap-3 max-w-3xl mx-auto">
              {STATS.map((s) => (
                <div
                  key={s.label}
                  className="rounded-2xl bg-white/10 backdrop-blur border border-white/15 p-4 text-center"
                >
                  <div className="text-2xl font-heading font-bold text-white">
                    {s.value}
                  </div>
                  <div className="text-sm font-medium text-white/90">
                    {s.label}
                  </div>
                  <div className="text-xs text-white/60">{s.sub}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </header>

      {/* Social proof */}
      <div className="border-y border-gray-100 dark:border-slate-800 bg-gray-50/50 dark:bg-slate-950/50">
        <div className="max-w-6xl mx-auto px-4 lg:px-6 py-4 flex flex-wrap items-center justify-center gap-4 lg:gap-6 text-sm text-gray-600 dark:text-slate-300">
          <span className="flex items-center gap-2 font-medium">
            <span className="w-2 h-2 shrink-0 bg-emerald-500 rounded-full animate-pulse" />
            অফলাইন PWA
          </span>
          <span className="hidden lg:block w-px h-4 bg-gray-200 dark:bg-slate-700" />
          <span className="inline-flex items-center gap-1.5 font-medium">
            <ShieldCheckIcon
              size={16}
              className="text-emerald-600 dark:text-emerald-400 shrink-0"
            />
            <span>সব ডেটা আপনার ব্রাউজারে</span>
          </span>
          <span className="hidden lg:block w-px h-4 bg-gray-200 dark:bg-slate-700" />
          <span className="inline-flex items-center gap-1.5 font-medium">
            <ZapIcon size={16} className="text-amber-500 dark:text-amber-400 shrink-0" />
            <span>১ সেকেন্ডে ইনস্ট্যান্ট লোড</span>
          </span>
          <span className="hidden lg:block w-px h-4 bg-gray-200 dark:bg-slate-700" />
          <span className="inline-flex items-center gap-1.5 font-medium">
            <PrinterIcon
              size={16}
              className="text-bd-green-800 dark:text-bd-green-400 shrink-0"
            />
            <span>সরকারি A4 প্রিন্ট রেডি</span>
          </span>
        </div>
      </div>

      {/* Features — bento grid trending */}
      <section className="py-12 lg:py-24 bg-white dark:bg-slate-900 border-t border-b border-gray-100 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-4 lg:px-6">
          <div className="max-w-2xl mx-auto text-center mb-10 lg:mb-12">
            <h2 className="text-2xl sm:text-3xl xl:text-4xl font-heading font-bold text-gray-900 dark:text-slate-100 mb-4">
              সবকিছু এক জায়গায়
            </h2>
            <p className="text-gray-600 dark:text-slate-300">
              শিক্ষকদের জন্য ডিজাইন করা — জটিল নয়, দ্রুত, নির্ভরযোগ্য
            </p>
          </div>

          <div className="grid xl:grid-cols-3 gap-4">
            {FEATURES.map((f, i) => (
              <div
                key={f.title}
                className={`group relative overflow-hidden rounded-3xl border p-6 transition-all hover:shadow-xl hover:shadow-gray-900/5 dark:hover:shadow-black/30 hover:-translate-y-1 ${i === 0
                    ? "xl:col-span-2 bg-gradient-to-br from-bd-green-50 to-emerald-50/50 dark:from-emerald-950/40 dark:to-teal-950/30 border-emerald-100 dark:border-emerald-800/40"
                    : i === 3
                      ? "xl:col-span-2 bg-gradient-to-br from-amber-50 to-orange-50/50 dark:from-amber-950/30 dark:to-orange-950/20 border-amber-100 dark:border-amber-800/40"
                      : "border-gray-100 dark:border-slate-800 bg-white dark:bg-slate-800/60 dark:hover:border-slate-700"
                  }`}
              >
                <div className="w-10 h-10 rounded-2xl bg-white dark:bg-slate-800 border border-gray-100 dark:border-slate-700 shadow-sm flex items-center justify-center text-lg mb-4 group-hover:scale-110 transition-transform">
                  {f.icon}
                </div>
                <h3 className="text-lg font-heading font-semibold text-gray-900 dark:text-slate-100 mb-2">
                  {f.title}
                </h3>
                <p className="text-sm text-gray-600 dark:text-slate-300 leading-relaxed">
                  {f.desc}
                </p>
              </div>
            ))}
          </div>

          {/* Feature highlight bar */}
          <div className="mt-8 rounded-3xl bg-gray-900 dark:bg-slate-800 text-white p-6 xl:p-8 flex flex-col xl:flex-row items-center justify-between gap-6 text-center xl:text-left">
            <div>
              <h3 className="font-heading font-semibold text-lg">
                .xlsx • .csv • .json — সব ফরম্যাট
              </h3>
              <p className="text-sm text-gray-400 dark:text-slate-400 mt-1">
                যেকোনো ফাইল থেকে ইমপোর্ট, যেকোনো জায়গায় এক্সপোর্ট — হাতে লেখাও যোগ
                করা যায়
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <span className="px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-sm">
                Excel
              </span>
              <span className="px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-sm">
                CSV
              </span>
              <span className="px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-sm">
                JSON
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-12 lg:py-16 bg-gray-50 dark:bg-slate-950">
        <div className="max-w-6xl mx-auto px-4 lg:px-6">
          <div className="grid xl:grid-cols-3 gap-8">
            <div className="text-center">
              <div className="w-12 h-12 rounded-2xl bg-bd-green-600 text-white flex items-center justify-center font-bold mx-auto mb-4">
                ১
              </div>
              <h3 className="font-semibold text-gray-900 dark:text-slate-100">
                সাইন আপ করুন
              </h3>
              <p className="text-sm text-gray-600 dark:text-slate-400 mt-2">
                ইমেইল ও পাসওয়ার্ড — কোনো ভেরিফিকেশন ছাড়াই
              </p>
            </div>
            <div className="text-center">
              <div className="w-12 h-12 rounded-2xl bg-bd-green-600 text-white flex items-center justify-center font-bold mx-auto mb-4">
                ২
              </div>
              <h3 className="font-semibold text-gray-900 dark:text-slate-100">
                শিক্ষার্থী যোগ করুন
              </h3>
              <p className="text-sm text-gray-600 dark:text-slate-400 mt-2">
                হাতে লিখুন বা Excel/CSV থেকে ইমপোর্ট করুন
              </p>
            </div>
            <div className="text-center">
              <div className="w-12 h-12 rounded-2xl bg-bd-green-600 text-white flex items-center justify-center font-bold mx-auto mb-4">
                ৩
              </div>
              <h3 className="font-semibold text-gray-900 dark:text-slate-100">
                ফলাফল প্রিন্ট করুন
              </h3>
              <p className="text-sm text-gray-600 dark:text-slate-400 mt-2">
                এক ক্লিকে প্রিন্ট-রেডি কার্ড — অফলাইনেও
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-12 lg:py-20">
        <div className="max-w-4xl mx-auto px-4 lg:px-6">
          <div className="rounded-[2rem] bg-gradient-to-br from-bd-green-800 to-emerald-800 p-6 sm:p-8 xl:p-12 text-center text-white relative overflow-hidden">
            <div className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 bg-white/10 rounded-full blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 bg-emerald-400/20 rounded-full blur-3xl" />
            <div className="relative">
              <h2 className="text-2xl sm:text-3xl xl:text-4xl font-heading font-bold mb-4">
                আজই শুরু করুন
              </h2>
              <p className="text-white/80 mb-8 max-w-xl mx-auto">
                বেজখণ্ড সহ ১০+ স্কুল ইতিমধ্যে ব্যবহার করছে — আপনি পরবর্তী
              </p>
              <Link
                to="/signup"
                className="inline-flex max-w-full items-center justify-center gap-2 rounded-full bg-white text-bd-green-900 dark:text-bd-green-900 px-5 py-3.5 sm:px-8 sm:py-4 text-sm sm:text-base font-semibold shadow-xl hover:shadow-2xl hover:-translate-y-0.5 transition-all text-center"
              >
                <span>বিনামূল্যে অ্যাকাউন্ট তৈরি করুন</span>
                <svg
                  className="w-4 h-4 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9 5l7 7-7 7"
                  />
                </svg>
              </Link>
              <p className="mt-4 text-sm text-white/60">
                ৫ সেকেন্ডে সেটআপ • ডেটা কখনো বাইরে যায় না
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer — minimal, professional */}
      <footer className="border-t border-gray-100 dark:border-slate-800 py-8 bg-white dark:bg-slate-950">
        <div className="max-w-6xl mx-auto px-4 lg:px-6 flex flex-col lg:flex-row items-center justify-between gap-4 text-sm text-gray-500 dark:text-slate-400 text-center lg:text-left">
          <p>
            © {new Date().getFullYear()} BD-gps — ওপেন সোর্স • MIT •
            অফলাইন PWA
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4 lg:gap-6">
            <span className="flex items-center gap-2">
              <span className="w-2 h-2 shrink-0 bg-emerald-500 rounded-full" />
              সব ডেটা লোকাল
            </span>
            <a
              href="https://github.com/yusufdupsc1/students-tracker"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-gray-900 dark:hover:text-slate-200 transition-colors"
            >
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

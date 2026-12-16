import { CheckIcon, StarIcon } from "../atoms";

/**
 * Official NCTB 2026 Guideline (Pages 11, 13, 15):
 * Co-scholastic 100% formative subjects & Personal/Social Qualities (ক: উত্তম, খ: সন্তোষজনক, গ: উন্নতি প্রয়োজন).
 */
const CO_SCHOLASTIC_TITLES = [
  "শিল্পকলা (শতভাগ ধারাবাহিক)",
  "শারীরিক ও মানসিক স্বাস্থ্য শিক্ষা",
  "কর্ম ও জীবনমুখী শিক্ষা",
] as const;

const PERSONAL_SOCIAL_ROWS = [
  { title: "সক্রিয়তা (পাঠ্যপুস্তক ও দলগত কাজ)", level: "ক (উত্তম)" },
  { title: "শৃঙ্খলা (নিয়মিত উপস্থিতি ও পরিচ্ছন্নতা)", level: "ক (উত্তম)" },
  { title: "আচরণ (সম্মান, স্নেহ ও সহযোগিতা)", level: "ক (উত্তম)" },
] as const;

/**
 * NCTB 2026 Co-scholastic and Personal & Social Qualities grid for ReportCard Page 1.
 */
export function ReportCoScholasticGrid() {
  return (
    <div className="rc-coscholastic-grid mt-2.5 grid grid-cols-1 lg:grid-cols-2 gap-2 text-xs sm:text-sm print:grid-cols-2">
      <div className="border border-bd-green-800/35 rounded-lg p-2 bg-white">
        <div className="rc-coscholastic-title font-heading font-extrabold text-bd-green-950 flex items-center gap-1 pb-1 border-b border-bd-green-100 text-xs sm:text-sm">
          <StarIcon size={13} className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>সহ-শিক্ষাক্রমিক ও শতভাগ ধারাবাহিক</span>
        </div>
        <div className="rc-coscholastic-rows mt-1.5 space-y-1">
          {CO_SCHOLASTIC_TITLES.map((title) => (
            <div
              key={title}
              className="flex justify-between items-center gap-2 text-slate-800 text-xs font-semibold"
            >
              <span>{title}</span>
              <span className="rc-coscholastic-chip px-2 py-0.5 rounded bg-emerald-50 text-bd-green-900 font-bold border border-bd-green-200 text-xs whitespace-nowrap">
                সন্তোষজনক
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="border border-bd-green-800/35 rounded-lg p-2 bg-white">
        <div className="rc-coscholastic-title font-heading font-extrabold text-bd-green-950 flex items-center gap-1 pb-1 border-b border-bd-green-100 text-xs sm:text-sm">
          <CheckIcon
            size={13}
            className="w-3.5 h-3.5 text-bd-green-700 shrink-0"
          />
          <span>ব্যক্তিগত ও সামাজিক গুণাবলি (ক / খ / গ)</span>
        </div>
        <div className="rc-coscholastic-rows mt-1.5 space-y-1">
          {PERSONAL_SOCIAL_ROWS.map((row) => (
            <div
              key={row.title}
              className="flex justify-between items-center gap-2 text-slate-800 text-xs font-semibold"
            >
              <span>{row.title}</span>
              <span className="rc-coscholastic-chip px-2 py-0.5 rounded bg-emerald-50 text-bd-green-900 font-bold border border-bd-green-200 text-xs whitespace-nowrap">
                {row.level}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

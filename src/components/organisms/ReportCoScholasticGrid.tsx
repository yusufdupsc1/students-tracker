import { CheckIcon, StarIcon } from "../atoms";

const CO_SCHOLASTIC_TITLES = [
  "কর্ম ও জীবনমুখী শিক্ষা",
  "চারু ও কারুকলা",
  "শারীরিক ও স্বাস্থ্য শিক্ষা",
] as const;

const DISCIPLINE_ROWS = [
  { title: "নিয়মানুবর্তিতা", val: "উত্তম" },
  { title: "আন্তরিকতা ও শিষ্টাচার", val: "উত্তম" },
  { title: "আচরণ ও মূল্যবোধ", val: "চমৎকার" },
] as const;

/**
 * Co-scholastic activities and discipline/values assessment grid for ReportCard Page 1.
 */
export function ReportCoScholasticGrid() {
  return (
    <div className="rc-coscholastic-grid mt-2.5 grid grid-cols-1 lg:grid-cols-2 gap-2 text-xs sm:text-sm print:grid-cols-2">
      <div className="border border-bd-green-200 rounded-xl p-2 bg-white">
        <div className="rc-coscholastic-title font-heading font-extrabold text-bd-green-950 flex items-center gap-1 pb-1 border-b border-bd-green-100 text-xs sm:text-sm">
          <StarIcon size={13} className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>CO-SCHOLASTIC AREA / সহ-শিক্ষাক্রমিক</span>
        </div>
        <div className="rc-coscholastic-rows mt-1.5 space-y-1">
          {CO_SCHOLASTIC_TITLES.map((title) => (
            <div
              key={title}
              className="flex justify-between items-center text-slate-800 text-xs sm:text-sm font-semibold"
            >
              <span>{title}</span>
              <span className="rc-coscholastic-chip px-2 py-0.5 rounded bg-bd-green-50 text-bd-green-900 font-bold border border-bd-green-200 text-xs">
                সন্তোষজনক
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="border border-bd-green-200 rounded-xl p-2 bg-white">
        <div className="rc-coscholastic-title font-heading font-extrabold text-bd-green-950 flex items-center gap-1 pb-1 border-b border-bd-green-100 text-xs sm:text-sm">
          <CheckIcon
            size={13}
            className="w-3.5 h-3.5 text-bd-green-700 shrink-0"
          />
          <span>DISCIPLINE &amp; VALUES / শৃঙ্খলা ও মূল্যবোধ</span>
        </div>
        <div className="rc-coscholastic-rows mt-1.5 space-y-1">
          {DISCIPLINE_ROWS.map((row) => (
            <div
              key={row.title}
              className="flex justify-between items-center text-slate-800 text-xs sm:text-sm font-semibold"
            >
              <span>{row.title}</span>
              <span className="rc-coscholastic-chip px-2 py-0.5 rounded bg-bd-green-50 text-bd-green-900 font-bold border border-bd-green-200 text-xs">
                {row.val}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

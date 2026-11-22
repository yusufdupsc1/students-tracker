import { Link } from "react-router-dom";
import {
  DashboardIcon,
  RosterIcon,
  ReportCardIcon,
  SearchIcon,
  AppLogoMark,
} from "../components/Icons";

export default function NotFound() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center p-4">
      <div className="max-w-md w-full text-center bg-white rounded-[2rem] border border-gray-100 shadow-xl shadow-gray-900/5 p-8 sm:p-10">
        <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center mx-auto mb-5 shadow-xs">
          <AppLogoMark size={36} />
        </div>

        <span className="inline-flex items-center px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold mb-3">
          ৪০৪ • পেজ নট ফাউন্ড
        </span>

        <h1 className="text-2xl font-heading font-bold text-gray-900 tracking-tight">
          পৃষ্ঠাটি পাওয়া যায়নি
        </h1>
        <p className="text-sm text-gray-500 mt-2 leading-relaxed">
          অনুরোধকৃত লিঙ্কটি ভুল বা বিদ্যমান নেই। কোনো ডেটা হারায়নি—নিচের যেকোনো
          সেকশনে ফিরে যেতে পারেন:
        </p>

        <div className="mt-6 space-y-2 text-left">
          <Link
            to="/app"
            className="flex items-center gap-3 p-3 rounded-xl bg-gray-900 text-white font-medium hover:bg-black transition-colors"
          >
            <span className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center">
              <DashboardIcon size={16} />
            </span>
            <div className="flex-1 text-sm">ড্যাশবোর্ডে ফিরুন</div>
            <span className="text-white/60">→</span>
          </Link>

          <Link
            to="/app/roster"
            className="flex items-center gap-3 p-3 rounded-xl bg-gray-50 hover:bg-gray-100 text-gray-800 font-medium transition-colors border border-gray-100"
          >
            <span className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-gray-700 shadow-xs">
              <RosterIcon size={16} />
            </span>
            <div className="flex-1 text-sm">শ্রেণি তালিকা (Roster)</div>
            <span className="text-gray-400">→</span>
          </Link>

          <Link
            to="/app/report-card"
            className="flex items-center gap-3 p-3 rounded-xl bg-gray-50 hover:bg-gray-100 text-gray-800 font-medium transition-colors border border-gray-100"
          >
            <span className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-gray-700 shadow-xs">
              <ReportCardIcon size={16} />
            </span>
            <div className="flex-1 text-sm">ফলাফল কার্ড (Report Card)</div>
            <span className="text-gray-400">→</span>
          </Link>

          <Link
            to="/app/search"
            className="flex items-center gap-3 p-3 rounded-xl bg-gray-50 hover:bg-gray-100 text-gray-800 font-medium transition-colors border border-gray-100"
          >
            <span className="w-8 h-8 rounded-lg bg-white flex items-center justify-center text-gray-700 shadow-xs">
              <SearchIcon size={16} />
            </span>
            <div className="flex-1 text-sm">শিক্ষার্থী অনুসন্ধান</div>
            <span className="text-gray-400">→</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

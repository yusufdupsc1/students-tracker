import { useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";

const COLORS = ["#047857", "#10b981", "#f59e0b", "#ef4444", "#6b7280"];

export interface DashboardChartsProps {
  chartData: { name: string; গড়: number; পাস: number }[];
  gradeDist: { name: string; value: number }[];
  passed: number;
  failed: number;
  incomplete: number;
}

export default function DashboardCharts({
  chartData,
  gradeDist,
  passed,
  failed,
  incomplete,
}: DashboardChartsProps) {
  const [isDark, setIsDark] = useState(() =>
    typeof document !== "undefined"
      ? document.documentElement.classList.contains("dark")
      : false,
  );

  useEffect(() => {
    const check = () =>
      setIsDark(document.documentElement.classList.contains("dark"));
    check();
    const obs = new MutationObserver(check);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => obs.disconnect();
  }, []);

  const gridStroke = isDark ? "#1e293b" : "#f3f4f6";
  const tickColor = isDark ? "#94a3b8" : "#475569";
  const passBarFill = isDark ? "#e2e8f0" : "#111827";
  const tooltipStyle = {
    borderRadius: "12px",
    border: isDark ? "1px solid #334155" : "1px solid #e5e7eb",
    backgroundColor: isDark ? "#0f172a" : "#ffffff",
    color: isDark ? "#f1f5f9" : "#111827",
    boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
  };

  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <section className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-5 sm:p-6 shadow-soft">
        <h2 className="font-heading font-bold text-gray-900 dark:text-slate-100 mb-1">
          গড় বনাম পাস — ক্লাসভিত্তিক তুলনা
        </h2>
        <p className="text-xs text-slate-700 dark:text-slate-300 font-medium mb-4">
          শ্রেণির সামগ্রিক গড় স্কোর ও পাসের হারের তুলনা
        </p>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis
                dataKey="name"
                tick={{ fill: tickColor, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
                tick={{ fill: tickColor, fontSize: 12 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                labelStyle={{ color: isDark ? "#f1f5f9" : "#111827", fontWeight: 600 }}
                itemStyle={{ color: isDark ? "#e2e8f0" : "#1f2937" }}
              />
              <Legend wrapperStyle={{ fontSize: 12, paddingTop: "12px" }} />
              <Bar dataKey="গড়" fill="#047857" radius={[6, 6, 0, 0]} />
              <Bar dataKey="পাস" fill={passBarFill} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-5 sm:p-6 shadow-soft">
        <h2 className="font-heading font-bold text-gray-900 dark:text-slate-100 mb-1">
          গ্রেড বণ্টন অনুপাত
        </h2>
        <p className="text-xs text-slate-700 dark:text-slate-300 font-medium mb-4">
          বিদ্যালয়ের সকল শিক্ষার্থীর ফলাফল গ্রেড বণ্টন
        </p>
        <div className="h-56">
          {gradeDist.length ? (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={gradeDist}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={75}
                  paddingAngle={3}
                >
                  {gradeDist.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={tooltipStyle}
                  itemStyle={{ color: isDark ? "#e2e8f0" : "#1f2937" }}
                />
                <Legend verticalAlign="bottom" height={36} />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-slate-600 dark:text-slate-400 font-medium">
              ডেটা নেই
            </div>
          )}
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-2.5 border border-emerald-200 dark:border-emerald-800/40">
            <div className="text-base font-bold text-emerald-900 dark:text-emerald-200">
              {passed}
            </div>
            <div className="text-xs text-emerald-800 dark:text-emerald-300 font-semibold">
              পাস
            </div>
          </div>
          <div className="rounded-xl bg-red-50 dark:bg-rose-950/40 p-2.5 border border-red-200 dark:border-rose-800/40">
            <div className="text-base font-bold text-red-900 dark:text-rose-200">
              {failed}
            </div>
            <div className="text-xs text-red-800 dark:text-rose-300 font-semibold">
              ফেল
            </div>
          </div>
          <div className="rounded-xl bg-gray-50 dark:bg-slate-800 p-2.5 border border-gray-300 dark:border-slate-700">
            <div className="text-base font-bold text-slate-900 dark:text-slate-100">
              {incomplete}
            </div>
            <div className="text-xs text-slate-700 dark:text-slate-300 font-semibold">
              অসম্পূর্ণ
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

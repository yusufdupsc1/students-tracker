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
import { toBn } from "../lib/numerals";

const GRADE_META: Record<
  string,
  { color: string; range: string; label: string }
> = {
  "A+": { color: "#059669", range: "৮০%+", label: "A+" },
  A: { color: "#10b981", range: "৭০–৭৯%", label: "A" },
  "A-": { color: "#0ea5e9", range: "৬০–৬৯%", label: "A-" },
  B: { color: "#6366f1", range: "৫০–৫৯%", label: "B" },
  C: { color: "#f59e0b", range: "৪০–৪৯%", label: "C" },
  D: { color: "#f97316", range: "৩৩–৩৯%", label: "D" },
  F: { color: "#ef4444", range: "<৩৩%", label: "F" },
  "—": { color: "#64748b", range: "বাকি", label: "অসম্পূর্ণ" },
};

const FALLBACK_COLORS = [
  "#059669",
  "#10b981",
  "#0ea5e9",
  "#6366f1",
  "#f59e0b",
  "#f97316",
  "#ef4444",
  "#64748b",
];

function getGradeMeta(grade: string, index: number) {
  return (
    GRADE_META[grade] ?? {
      color: FALLBACK_COLORS[index % FALLBACK_COLORS.length],
      range: "",
      label: grade,
    }
  );
}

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

  const totalGradeCount = gradeDist.reduce((sum, item) => sum + item.value, 0);

  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <section className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-5 sm:p-6 shadow-soft min-w-0">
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
                labelStyle={{
                  color: isDark ? "#f1f5f9" : "#111827",
                  fontWeight: 600,
                }}
                itemStyle={{ color: isDark ? "#e2e8f0" : "#1f2937" }}
              />
              <Legend wrapperStyle={{ fontSize: 12, paddingTop: "12px" }} />
              <Bar dataKey="গড়" fill="#047857" radius={[6, 6, 0, 0]} />
              <Bar dataKey="পাস" fill={passBarFill} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 p-5 sm:p-6 shadow-soft min-w-0 flex flex-col">
        <h2 className="font-heading font-bold text-gray-900 dark:text-slate-100 mb-1">
          গ্রেড বণ্টন অনুপাত
        </h2>
        <p className="text-xs text-slate-700 dark:text-slate-300 font-medium mb-3">
          নম্বর সীমা ও শিক্ষার্থী সংখ্যাসহ গ্রেড বিশ্লেষণ
        </p>

        {gradeDist.length ? (
          <>
            <div className="h-44 sm:h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
                  <Pie
                    data={gradeDist}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={44}
                    outerRadius={68}
                    paddingAngle={2.5}
                  >
                    {gradeDist.map((entry, i) => (
                      <Cell
                        key={entry.name}
                        fill={getGradeMeta(entry.name, i).color}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={tooltipStyle}
                    itemStyle={{ color: isDark ? "#e2e8f0" : "#1f2937" }}
                    formatter={(value: number, name: string) => {
                      const meta = getGradeMeta(name, 0);
                      const share = totalGradeCount
                        ? Math.round((value / totalGradeCount) * 100)
                        : 0;
                      const rangeSuffix = meta.range ? ` (${meta.range})` : "";
                      return [
                        `${toBn(value)} জন (${toBn(share)}%)`,
                        `${meta.label}${rangeSuffix}`,
                      ];
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            {/* Structured responsive grade legend & count breakdown (prevents overlap on small & large screens) */}
            <div
              role="list"
              aria-label="গ্রেড বণ্টন তালিকা"
              className="mt-3 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-2 2xl:grid-cols-3 gap-2"
            >
              {gradeDist.map((entry, i) => {
                const meta = getGradeMeta(entry.name, i);
                const share = totalGradeCount
                  ? Math.round((entry.value / totalGradeCount) * 100)
                  : 0;
                return (
                  <div
                    key={entry.name}
                    role="listitem"
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50 px-2.5 py-2 min-w-0"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        aria-hidden="true"
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: meta.color }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 dark:text-slate-100 leading-tight truncate">
                          {meta.label}
                        </div>
                        {meta.range && (
                          <div className="text-micro font-medium text-slate-500 dark:text-slate-400 leading-tight">
                            {meta.range}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-tight">
                        {toBn(entry.value)} জন
                      </div>
                      <div className="text-micro font-medium text-slate-500 dark:text-slate-400 leading-tight">
                        {toBn(share)}%
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div className="h-48 flex items-center justify-center text-sm text-slate-600 dark:text-slate-400 font-medium">
            ডেটা নেই
          </div>
        )}

        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 p-2.5 border border-emerald-200 dark:border-emerald-800/40">
            <div className="text-base font-bold text-emerald-900 dark:text-emerald-200 tabular-nums">
              {toBn(passed)}
            </div>
            <div className="text-xs text-emerald-800 dark:text-emerald-300 font-semibold">
              পাস
            </div>
          </div>
          <div className="rounded-xl bg-red-50 dark:bg-rose-950/40 p-2.5 border border-red-200 dark:border-rose-800/40">
            <div className="text-base font-bold text-red-900 dark:text-rose-200 tabular-nums">
              {toBn(failed)}
            </div>
            <div className="text-xs text-red-800 dark:text-rose-300 font-semibold">
              ফেল
            </div>
          </div>
          <div className="rounded-xl bg-gray-50 dark:bg-slate-800 p-2.5 border border-gray-300 dark:border-slate-700">
            <div className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {toBn(incomplete)}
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

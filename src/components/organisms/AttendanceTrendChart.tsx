import { useMemo } from "react";
import type { AttendanceTrendSummary } from "../../lib/attendanceAnalytics";
import { toBn } from "../../lib/numerals";
import { AttendanceStudentWatchlist } from "./AttendanceStudentWatchlist";

export interface AttendanceTrendChartProps {
  readonly summary: AttendanceTrendSummary;
}

/**
 * Attendance trend SVG line chart and class ranking bars organism.
 */
export function AttendanceTrendChart({ summary }: AttendanceTrendChartProps) {
  const chartModel = useMemo(() => {
    const valid = summary.classTrends.filter((c) => c.avgPct != null);
    if (valid.length === 0) return null;

    const width = 600;
    const height = 160;
    const padX = 48;
    const padY = 24;
    const usableW = width - padX * 2;
    const usableH = height - padY * 2;
    const toY = (val: number) =>
      height - padY - ((Math.min(100, Math.max(50, val)) - 50) / 50) * usableH;

    const points = valid.map((c, idx) => ({
      ...c,
      x:
        valid.length === 1
          ? width / 2
          : padX + (idx / (valid.length - 1)) * usableW,
      y: toY(c.avgPct ?? 0),
    }));

    const linePath = points
      .map(
        (p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`,
      )
      .join(" ");

    const areaPath =
      points.length > 1
        ? `${linePath} L ${points[points.length - 1]!.x.toFixed(1)} ${(height - padY).toFixed(1)} L ${points[0]!.x.toFixed(1)} ${(height - padY).toFixed(1)} Z`
        : "";

    const avgY =
      summary.overallAvgPct != null ? toY(summary.overallAvgPct) : null;
    return { width, height, points, linePath, areaPath, avgY };
  }, [summary]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
      <div className="lg:col-span-3 rounded-2xl border border-border bg-surface-raised p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-heading font-bold text-text-primary">
            শ্রেণিভিত্তিক উপস্থিতি বেস্ট ট্রেন্ডিং চার্ট
          </h4>
          {summary.overallAvgPct != null && (
            <span className="text-micro font-semibold text-text-secondary">
              --- বিদ্যালয় গড় ({toBn(summary.overallAvgPct)}%)
            </span>
          )}
        </div>

        {chartModel ? (
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartModel.width} ${chartModel.height}`}
              className="w-full h-44 text-emerald-600 dark:text-emerald-400"
              role="img"
              aria-label="শ্রেণিভিত্তিক উপস্থিতি ট্রেন্ডিং চার্ট"
            >
              <defs>
                <linearGradient id="attTrendGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor="currentColor"
                    stopOpacity="0.28"
                  />
                  <stop
                    offset="100%"
                    stopColor="currentColor"
                    stopOpacity="0.02"
                  />
                </linearGradient>
              </defs>
              {chartModel.avgY != null && (
                <line
                  x1={24}
                  x2={chartModel.width - 24}
                  y1={chartModel.avgY}
                  y2={chartModel.avgY}
                  stroke="currentColor"
                  strokeOpacity={0.35}
                  strokeDasharray="5 5"
                  strokeWidth={1.5}
                />
              )}
              {chartModel.areaPath && (
                <path d={chartModel.areaPath} fill="url(#attTrendGrad)" />
              )}
              {chartModel.points.length > 1 && (
                <path
                  d={chartModel.linePath}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {chartModel.points.map((pt) => (
                <g key={pt.classId}>
                  {pt.isBest && (
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={12}
                      className="fill-amber-400/25"
                    />
                  )}
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={pt.isBest ? 6 : 4.5}
                    className={
                      pt.isBest
                        ? "fill-amber-500 stroke-white dark:stroke-slate-900"
                        : "fill-emerald-600 dark:fill-emerald-400 stroke-white dark:stroke-slate-900"
                    }
                    strokeWidth={2}
                  />
                  <text
                    x={pt.x}
                    y={pt.y - 12}
                    textAnchor="middle"
                    className="fill-slate-800 dark:fill-slate-100 text-xs font-bold"
                  >
                    {toBn(pt.avgPct ?? 0)}%
                  </text>
                  <text
                    x={pt.x}
                    y={chartModel.height - 4}
                    textAnchor="middle"
                    className="fill-slate-600 dark:fill-slate-300 text-xs font-medium"
                  >
                    {pt.className}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        ) : (
          <div className="h-36 flex items-center justify-center text-xs text-text-secondary">
            উপস্থিতি ডেটা পাওয়া যায়নি
          </div>
        )}

        <div className="space-y-2 pt-1">
          {summary.classTrends.map((c) => (
            <div key={c.classId} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-text-primary flex items-center gap-1.5">
                  {c.isBest && (
                    <span className="px-1.5 py-0.5 rounded bg-warning-subtle text-warning text-micro font-bold">
                      #১ সেরা
                    </span>
                  )}
                  <span>{c.className} শ্রেণি</span>
                </span>
                <span className="font-bold text-text-primary tabular-nums">
                  {c.avgPct != null ? `${toBn(c.avgPct)}%` : "—"}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-bg-tertiary overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${c.isBest ? "bg-amber-500" : "bg-emerald-600"}`}
                  style={{
                    width: `${Math.min(100, Math.max(0, c.avgPct ?? 0))}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <AttendanceStudentWatchlist summary={summary} />
    </div>
  );
}

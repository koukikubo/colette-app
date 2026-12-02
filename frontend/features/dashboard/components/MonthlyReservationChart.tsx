"use client";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import type { DashboardAnalytics } from "../types";
// 既存の予約／実来店データと期間切替を維持し、描画だけshadcn/uiへ置き換える。
export function MonthlyReservationChart({
  series,
}: {
  series: DashboardAnalytics["monthly_series"];
}) {
  return (
    <div
      role="img"
      aria-label="月別の予約件数と来店件数。正確な値は下の表でも確認できます。"
      className="max-w-full overflow-x-auto"
    >
      <ChartContainer
        className="h-64 w-full aspect-auto"
        style={{ minWidth: Math.max(320, series.length * 56) }}
        config={{
          reservations: { label: "予約（件）", color: "var(--chart-2)" },
          visits: { label: "来店（件）", color: "var(--primary)" },
        }}
      >
        <BarChart accessibilityLayer data={series}>
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="month"
            tickFormatter={(v) => String(v).slice(2)}
            tickLine={false}
            axisLine={false}
          />
          <YAxis allowDecimals={false} width={36} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Bar
            dataKey="reservations"
            fill="var(--color-reservations)"
            radius={[3, 3, 0, 0]}
            isAnimationActive={false}
          />
          <Bar
            dataKey="visits"
            fill="var(--color-visits)"
            radius={[3, 3, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ChartContainer>
    </div>
  );
}

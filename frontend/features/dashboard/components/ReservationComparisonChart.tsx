"use client";

import { useId, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  XAxis,
  YAxis,
  type MouseHandlerDataParam,
} from "recharts";
import {
  ChartContainer,
  ChartTooltip,
  type ChartConfig,
} from "@/components/ui/chart";
import type { ReservationComparison, ReservationComparisonDay } from "../types";

const config = {
  reservations: {
    label: "今年：予約（キャンセル除く）",
    color: "var(--primary)",
  },
  cancellations: { label: "今年：キャンセル", color: "#a65b10" },
  previous_reservations: {
    label: "前年：予約（キャンセル除く）",
    color: "var(--chart-2)",
  },
  previous_cancellations: { label: "前年：キャンセル", color: "#c29a72" },
} satisfies ChartConfig;

// 比率は件数の棒へ足さない。前年0件・同日なしを、0%の増減と混同させない。
export function comparisonText(day: ReservationComparisonDay) {
  if (!day.previous_date) return "前年同日なし・比較不可";
  const difference = `${(day.difference ?? 0) > 0 ? "+" : ""}${day.difference ?? 0}件`;
  return day.percent === null
    ? `前年差 ${difference}／前年比算出不可（前年0件）`
    : `前年差 ${difference}／前年比 ${day.percent > 0 ? "+" : ""}${day.percent}%`;
}
function DayDetails({ day }: { day: ReservationComparisonDay }) {
  return (
    <div className="space-y-1 text-sm">
      <p className="font-medium">
        {day.date} ／ 前年 {day.previous_date ?? "同日なし"}
      </p>
      <p>
        今年：予約 {day.reservations}件・キャンセル {day.cancellations}件（合計
        {day.reservations + day.cancellations}件）
      </p>
      <p>
        前年：
        {day.previous_date
          ? `予約 ${day.previous_reservations}件・キャンセル ${day.previous_cancellations}件（合計${(day.previous_reservations ?? 0) + (day.previous_cancellations ?? 0)}件）`
          : "比較不可"}
      </p>
      <p>{comparisonText(day)}</p>
    </div>
  );
}

// 集計値を受け取って描画するだけの部品。将来の形式選択でも同じデータを再利用できる。
export function ReservationComparisonChart({
  comparison,
}: {
  comparison: ReservationComparison;
}) {
  const [selected, setSelected] = useState(0);
  const patternId = `cancel-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const days = comparison.days;
  const current = days[Math.min(selected, Math.max(0, days.length - 1))];
  if (!current) return <p role="status">日別の比較データがありません。</p>;
  // 初回タップのclick時点でインデックスが未確定な場合も、後続のポインター通知と詳細を同期する。
  function selectActiveDay(state: MouseHandlerDataParam) {
    const index = Number(state.activeTooltipIndex);
    if (
      state.activeTooltipIndex != null &&
      Number.isInteger(index) &&
      index >= 0 &&
      index < days.length
    )
      setSelected(index);
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {comparison.month}と{comparison.previous_month}
        の同じ日付を比較します。未来分を含む登録済み予約の件数です。キャンセルは操作日ではなく来店予定日で集計し、通常・無断キャンセルを含みます。
      </p>
      <ul
        aria-label="日別グラフの凡例"
        className="flex flex-wrap gap-x-4 gap-y-2 text-sm"
      >
        {Object.entries(config).map(([key, item]) => (
          <li key={key} className="flex items-center gap-2">
            <span
              aria-hidden
              className="inline-block size-3 rounded-sm"
              style={{ backgroundColor: item.color }}
            />
            {item.label}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        各日の左の棒が今年、右が前年。棒の上部のキャンセルを含めた高さが予約全体です。横にスクロールして月末まで確認できます。
      </p>
      <div
        className="max-w-full overflow-x-auto"
        tabIndex={0}
        aria-label="日別予約比較グラフの横スクロール領域"
      >
        <ChartContainer
          config={config}
          className="h-72 w-full aspect-auto"
          style={{ minWidth: Math.max(640, days.length * 44) }}
        >
          <BarChart
            accessibilityLayer
            data={days}
            margin={{ left: 0, right: 12, top: 12, bottom: 8 }}
            onClick={selectActiveDay}
            onMouseMove={selectActiveDay}
            onTouchMove={selectActiveDay}
          >
            <defs>
              <pattern
                id={patternId}
                width="5"
                height="5"
                patternUnits="userSpaceOnUse"
              >
                <rect width="5" height="5" fill="var(--color-cancellations)" />
                <path d="M0 5 L5 0" stroke="white" strokeWidth="1" />
              </pattern>
            </defs>
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="date"
              tickFormatter={(value) => `${Number(String(value).slice(-2))}日`}
              tickLine={false}
              axisLine={false}
            />
            <YAxis allowDecimals={false} width={36} />
            <ChartTooltip
              content={({ active, payload }) => {
                const day = payload?.[0]?.payload as
                  ReservationComparisonDay | undefined;
                return active && day ? (
                  <div className="rounded-lg bg-popover p-3 text-popover-foreground shadow-lg ring-1 ring-border">
                    <DayDetails day={day} />
                  </div>
                ) : null;
              }}
            />
            <Bar
              dataKey="reservations"
              name={config.reservations.label}
              stackId="current"
              fill="var(--color-reservations)"
              isAnimationActive={false}
            />
            <Bar
              dataKey="cancellations"
              name={config.cancellations.label}
              stackId="current"
              fill={`url(#${patternId})`}
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
            />
            <Bar
              dataKey="previous_reservations"
              name={config.previous_reservations.label}
              stackId="previous"
              fill="var(--color-previous_reservations)"
              isAnimationActive={false}
            />
            <Bar
              dataKey="previous_cancellations"
              name={config.previous_cancellations.label}
              stackId="previous"
              fill="var(--color-previous_cancellations)"
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
            />
          </BarChart>
        </ChartContainer>
      </div>
      <label className="flex flex-wrap items-center gap-2 text-sm">
        詳細を見る日付
        <select
          aria-label="詳細を見る日付"
          className="rounded-md border border-input bg-background p-2"
          value={Math.min(selected, days.length - 1)}
          onChange={(e) => setSelected(Number(e.target.value))}
        >
          {days.map((day, index) => (
            <option key={day.date} value={index}>
              {day.date}
            </option>
          ))}
        </select>
      </label>
      <div
        role="status"
        aria-live="polite"
        className="block rounded-lg bg-muted/40 p-3"
      >
        <DayDetails day={current} />
      </div>
      {days.every(
        (day) =>
          day.reservations +
            day.cancellations +
            (day.previous_reservations ?? 0) +
            (day.previous_cancellations ?? 0) ===
          0,
      ) && <p role="status">対象月・前年同月に登録された予約はありません。</p>}
      <details>
        <summary className="colette-disclosure">日別の数値を表で確認</summary>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">
              日別の予約・キャンセル・前年との差
            </caption>
            <thead>
              <tr>
                <th>日付</th>
                <th>今年の予約</th>
                <th>今年のキャンセル</th>
                <th>前年の予約</th>
                <th>前年のキャンセル</th>
                <th>前年比（予約）</th>
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day.date}>
                  <th scope="row" className="whitespace-nowrap p-2">
                    {day.date}
                  </th>
                  <td>{day.reservations}</td>
                  <td>{day.cancellations}</td>
                  <td>{day.previous_reservations ?? "比較不可"}</td>
                  <td>{day.previous_cancellations ?? "比較不可"}</td>
                  <td className="min-w-48">{comparisonText(day)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

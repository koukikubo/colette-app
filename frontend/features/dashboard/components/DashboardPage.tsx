"use client";

import { NavigationLink } from "@/components/common/navigation-link";
import { DashboardAnalyticsPanel } from "./DashboardAnalyticsPanel";
import { useApiRead } from "@/hooks/useApiRead";
import { useState } from "react";

import { Button } from "@/components/ui/button";
export type Dashboard = {
  date: string;
  summary: {
    reservation_count: number;
    expected_guest_count: number;
    completed_count: number;
    canceled_count: number;
    unassigned_count: number;
    unconfirmed_count: number;
  };
};

export function DashboardPage() {
  const [reload, setReload] = useState(0);
  const { data, error, loading } = useApiRead<Dashboard>(
    "/api/v1/dashboard?view=summary",
    reload,
    { keepPreviousData: true },
  );
  // 一方のAPIが応答待ちでも再試行できるようにする。
  // useApiReadが旧リクエストを中断し、遅れて到着した応答を表示から除外する。
  function refreshDashboard() {
    setReload((value) => value + 1);
  }
  // 定期・フォーカス復帰時の再取得はしない。画面表示時と明示的な更新で取得する。
  return (
    <div className="colette-page">
      <header data-page-guide="dashboard-refresh" className="flex justify-end">
        <Button variant="outline" onClick={refreshDashboard}>
          最新情報に更新
        </Button>
      </header>
      <DashboardAnalyticsPanel reload={reload} />
      <details data-page-guide="dashboard-today" className="colette-surface">
        <summary className="cursor-pointer text-lg font-semibold">
          本日の予約状況
        </summary>
        {loading && !data ? (
          <p role="status">予約状況を取得しています。</p>
        ) : error && !data ? (
          <p role="alert">{error}</p>
        ) : (
          data && (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                {(
                  [
                    ["予約件数", data.summary.reservation_count, "件"],
                    [
                      "来店予定人数（未完了）",
                      data.summary.expected_guest_count,
                      "名",
                    ],
                    ["席未割当", data.summary.unassigned_count, "件"],
                    ["詳細未確認", data.summary.unconfirmed_count, "件"],
                    ["対応完了", data.summary.completed_count, "件"],
                    ["キャンセル", data.summary.canceled_count, "件"],
                  ] as const
                ).map(([label, value, unit]) => (
                  <div className="rounded-lg bg-card p-4" key={label}>
                    <h2 className="text-sm text-muted-foreground">{label}</h2>
                    <p className="text-2xl font-semibold">
                      {value}
                      {unit}
                    </p>
                  </div>
                ))}
              </div>
              <nav className="flex gap-4">
                <NavigationLink href={`/reservations?date=${data.date}`}>
                  本日の予約一覧
                </NavigationLink>
              </nav>
            </>
          )
        )}
        {data && loading && (
          <p role="status">
            予約状況を更新しています。表示は前回取得した内容です。
          </p>
        )}
        {data && error && (
          <p role="alert">
            更新できませんでした。表示は前回取得した内容です。{error}
          </p>
        )}
      </details>
    </div>
  );
}

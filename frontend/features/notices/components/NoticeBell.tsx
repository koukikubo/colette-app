"use client";
import Link from "next/link";
import { useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { BellIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AuthContext } from "@/features/staff-auth/providers/AuthProvider";
import { apiFetch, type ApiSuccessResponse } from "@/lib/api/api-client";
import type { NoticeSummary } from "../types";
import { reasonLabels } from "../display";
export function NoticeBell() {
  const auth = useContext(AuthContext);
  const status = auth?.status,
    staff = auth?.staff;
  return status === "authenticated" && staff ? (
    <NoticeBellSession key={staff.id} />
  ) : null;
}
// 最新化は通知部品内に限定。業務ページの再取得・点滅・無操作期限延長は行わない。
function NoticeBellSession() {
  const path = usePathname();
  const [result, setResult] = useState<{
    data: NoticeSummary | null;
    error: string;
  }>({ data: null, error: "" });
  useEffect(() => {
    let controller: AbortController | undefined;
    function refresh() {
      if (document.visibilityState === "hidden") return;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      apiFetch<ApiSuccessResponse<NoticeSummary>>("/api/v1/notices/summary", {
        cache: "no-store",
        signal: request.signal,
      })
        .then((response) => {
          if (!request.signal.aborted)
            setResult({ data: response.data, error: "" });
        })
        .catch(() => {
          if (!request.signal.aborted)
            setResult((previous) => ({
              ...previous,
              error: "通知を取得できませんでした。再取得してください。",
            }));
        });
    }
    refresh();
    const timer = setInterval(refresh, 60000);
    const storage = (event: StorageEvent) => {
      if (event.key === "colette-notices-refresh") refresh();
    };
    window.addEventListener("colette:notices-changed", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", storage);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller?.abort();
      clearInterval(timer);
      window.removeEventListener("colette:notices-changed", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", storage);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [path]);
  const count = result.data?.unread_count;
  const label = result.error
    ? "お知らせ 通知の取得に失敗"
    : count === undefined
      ? "お知らせ 未読を確認中"
      : `お知らせ 未読${count}件`;
  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (open) window.dispatchEvent(new Event("colette:notices-changed"));
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={label}
          title={label}
          data-page-guide="notice-bell"
        >
          <BellIcon aria-hidden="true" />
          {(result.error || (count !== undefined && count > 0)) && (
            <span
              aria-hidden="true"
              className="absolute -right-1 -top-1 rounded-full bg-primary px-1 text-xs text-primary-foreground"
            >
              {result.error ? "!" : count! > 99 ? "99+" : count}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-80 max-w-[calc(100vw-2rem)] p-3 space-y-3"
      >
        <p className="font-medium">社内のお知らせ</p>
        {result.error && (
          <div role="alert" className="text-sm">
            <p>{result.error}</p>
            <Button
              variant="outline"
              onClick={() =>
                window.dispatchEvent(new Event("colette:notices-changed"))
              }
            >
              通知を再取得
            </Button>
          </div>
        )}
        {!result.data && !result.error && (
          <p role="status">通知を確認しています。</p>
        )}
        {!result.error && result.data && result.data.unread_count === 0 && (
          <p className="text-sm text-muted-foreground">
            未読のお知らせはありません。
          </p>
        )}
        <ul className="max-h-72 overflow-y-auto space-y-2">
          {result.data?.notices.map((notice) => (
            <li key={notice.id}>
              <DropdownMenuItem asChild>
                <Link
                  className="block rounded-lg bg-muted/50 p-3 text-sm hover:bg-accent focus-visible:outline"
                  href={`/notices/${notice.id}`}
                  onClick={(event) => {
                    // 同じ詳細もクリックごとに再取得。編集中の画面は移動を拒否して入力を守る。
                    const allowed = window.dispatchEvent(
                      new CustomEvent("colette:notice-open", {
                        detail: notice.id,
                        cancelable: true,
                      }),
                    );
                    if (!allowed) event.preventDefault();
                  }}
                >
                  <span className="block text-xs text-primary">
                    {notice.notification_reason
                      ? reasonLabels[notice.notification_reason]
                      : "未読"}
                  </span>
                  <span className="break-words">{notice.title}</span>
                </Link>
              </DropdownMenuItem>
            </li>
          ))}
        </ul>
        <DropdownMenuItem asChild>
          <Link
            className="block text-sm text-primary underline underline-offset-4"
            href="/notices"
          >
            すべてのお知らせ
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useApiRead } from "@/hooks/useApiRead";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PermissionGate } from "@/features/staff-auth/components/session/PermissionGate";
import type { NoticePage } from "../types";
import { noticeTime, reasonLabels } from "../display";
export function NoticeList() {
  const params = useSearchParams();
  return <NoticeListBody key={params.toString()} />;
}
function NoticeListBody() {
  const router = useRouter(),
    params = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [reload, setReload] = useState(0);
  const state = params.get("state") ?? "active",
    on = params.get("on");
  const page = Math.max(1, Number(params.get("page")) || 1);
  const search = new URLSearchParams({
    state,
    page: String(page),
    ...(params.get("q") ? { q: params.get("q")! } : {}),
    ...(on ? { on } : {}),
  });
  const { data, loading, error } = useApiRead<NoticePage>(
    `/api/v1/notices?${search}`,
    reload,
  );
  function navigate(changes: Record<string, string | null>) {
    const next = new URLSearchParams(search);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    router.push(`/notices?${next}`);
  }
  return (
    <section className="colette-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          連絡や注意事項を、全担当者で共有します。
        </p>
        <PermissionGate resource="notices">
          <Link
            href="/notices/new"
            className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground"
          >
            お知らせを登録
          </Link>
        </PermissionGate>
      </div>
      <form
        className="colette-surface flex flex-wrap gap-3 items-end"
        data-page-guide="notices-search"
        onSubmit={(e) => {
          e.preventDefault();
          navigate({ q: query || null, page: "1" });
        }}
      >
        <label className="space-y-2 flex-1 min-w-48">
          <span>件名・内容を検索</span>
          <Input
            aria-label="お知らせ検索"
            value={query}
            maxLength={100}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label className="space-y-2">
          <span>表示対象</span>
          <select
            aria-label="お知らせの表示対象"
            className="block rounded-md border border-input bg-card p-2"
            value={state}
            onChange={(e) => navigate({ state: e.target.value, page: "1" })}
          >
            <option value="active">掲載中すべて</option>
            <option value="unread">未読</option>
            <option value="canceled">取消済み</option>
          </select>
        </label>
        <Button type="submit">検索</Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => router.push("/notices")}
        >
          条件をクリア
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => setReload((v) => v + 1)}
        >
          最新情報に更新
        </Button>
        {on && <p className="w-full text-sm">対象日：{on}</p>}
      </form>
      {loading ? (
        <p role="status">お知らせを取得しています。</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : (
        data && (
          <div data-page-guide="notices-list" className="space-y-3">
            <p>{data.pagination.total_count}件のお知らせ</p>
            {data.notices.length === 0 && (
              <p className="colette-surface">
                条件に一致するお知らせはありません。
              </p>
            )}
            <ul className="space-y-3">
              {data.notices.map((notice) => (
                <li key={notice.id}>
                  <Link
                    href={`/notices/${notice.id}`}
                    className="colette-surface block space-y-2 hover:ring-2 hover:ring-primary focus-visible:outline"
                  >
                    <div className="flex flex-wrap gap-2 items-center">
                      {notice.notification_reason && (
                        <span className="rounded-full bg-primary px-2 py-1 text-xs text-primary-foreground">
                          {reasonLabels[notice.notification_reason]}
                        </span>
                      )}
                      {notice.canceled_at && (
                        <span className="text-sm">取消済み</span>
                      )}
                      <span className="font-medium break-words">
                        {notice.title}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground break-words whitespace-pre-wrap">
                      {notice.preview}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {notice.author_name} ／ {noticeTime(notice.created_at)}
                      {notice.event_on ? ` ／ 対象日 ${notice.event_on}` : ""}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
            <nav
              aria-label="お知らせのページ"
              className="flex gap-3 items-center"
            >
              <Button
                variant="outline"
                disabled={page <= 1}
                onClick={() => navigate({ page: String(page - 1) })}
              >
                前へ
              </Button>
              <span>
                {page} / {Math.max(1, data.pagination.total_pages)}
              </span>
              <Button
                variant="outline"
                disabled={page >= data.pagination.total_pages}
                onClick={() => navigate({ page: String(page + 1) })}
              >
                次へ
              </Button>
            </nav>
          </div>
        )
      )}
    </section>
  );
}

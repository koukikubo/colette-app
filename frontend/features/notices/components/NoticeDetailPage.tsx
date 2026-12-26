"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useApiRead } from "@/hooks/useApiRead";
import { Button } from "@/components/ui/button";
import { PermissionGate } from "@/features/staff-auth/components/session/PermissionGate";
import { ApiClientError } from "@/lib/api/api-client";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { NoticeForm } from "./NoticeForm";
import { changeNotice, notifyNoticesChanged, readNotice } from "../api";
import { noticeTime } from "../display";
import { useNoticeDraftGuard } from "../useNoticeDraftGuard";
import type { NoticeDetail, NoticeHistory } from "../types";
// 変更履歴はページ単位で取得し、件数が増えても過去の訂正を確認できる。
function History({ id }: { id: number }) {
  const [page, setPage] = useState(1);
  const { data, error, loading, errorStatus, retry } =
    useApiRead<NoticeHistory>(`/api/v1/notices/${id}/history?page=${page}`);
  return loading ? (
    <p role="status">履歴を取得中です。</p>
  ) : error ? (
    <div className="space-y-3">
      <p role="alert">{error}</p>
      {![401, 403, 404].includes(errorStatus ?? 0) && (
        <Button type="button" variant="outline" onClick={retry}>
          履歴を再取得
        </Button>
      )}
    </div>
  ) : (
    <div className="space-y-3">
      <ul className="space-y-3">
        {data?.changes.map((change) => (
          <li key={change.id} className="rounded-lg bg-muted/50 p-3 text-sm">
            <p>
              {{
                create: "登録",
                update: "編集",
                cancel: "取消",
                restore: "取消解除",
              }[change.operation] ?? change.operation}{" "}
              ／ {change.staff_name} ／ {noticeTime(change.created_at)}
            </p>
            <details>
              <summary className="cursor-pointer">変更前後を見る</summary>
              <p className="font-medium">変更前</p>
              <p className="whitespace-pre-wrap break-words">
                {String(change.before_state.title ?? "")}
                <br />
                {String(change.before_state.body ?? "")}
              </p>
              <p className="font-medium">変更後</p>
              <p className="whitespace-pre-wrap break-words">
                {String(change.after_state.title ?? "")}
                <br />
                {String(change.after_state.body ?? "")}
              </p>
            </details>
          </li>
        ))}
      </ul>
      {data && data.pagination.total_pages > 1 && (
        <nav aria-label="変更履歴のページ" className="flex items-center gap-3">
          <Button
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage((v) => v - 1)}
          >
            前へ
          </Button>
          <span>
            {page} / {data.pagination.total_pages}
          </span>
          <Button
            variant="outline"
            disabled={page >= data.pagination.total_pages}
            onClick={() => setPage((v) => v + 1)}
          >
            次へ
          </Button>
        </nav>
      )}
    </div>
  );
}
// 取消処理は入力フォームとは独立しているため、結果が確定するまで遷移を保護する。
function PendingMutationGuard() {
  const guard = useNoticeDraftGuard(false, true);
  return guard.message ? <p role="status">{guard.message}</p> : null;
}
export function NoticeDetailPage({ id }: { id: number }) {
  const params = useSearchParams();
  const [saved, setSaved] = useState(false);
  const [openBlocked, setOpenBlocked] = useState(false);
  const [reload, setReload] = useState(0),
    [edit, setEdit] = useState(false),
    [history, setHistory] = useState(false);
  const [readError, setReadError] = useState(""),
    [readRetry, setReadRetry] = useState(0);
  const [action, setAction] = useState<"cancel" | "restore" | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const pending = useRef<{
    key: string;
    operation: "cancel" | "restore";
    version: number;
  } | null>(null);
  const {
    data,
    loading,
    error: fetchError,
  } = useApiRead<{ notice: NoticeDetail }>(`/api/v1/notices/${id}`, reload);
  // 通知のクリックは同じURLでも再取得する。編集中・保存結果不明の状態は破棄しない。
  useEffect(() => {
    const open = (event: Event) => {
      if (edit || busy || uncertain) {
        event.preventDefault();
        setOpenBlocked(true);
        return;
      }
      if ((event as CustomEvent<number>).detail === id) setReload((v) => v + 1);
    };
    window.addEventListener("colette:notice-open", open);
    return () => window.removeEventListener("colette:notice-open", open);
  }, [id, edit, busy, uncertain]);
  const token = data?.notice.read_token;
  // 詳細に返された版だけ既読にする。古い応答を中止し、新版や後の通知を消さない。
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    readNotice(id, token, controller.signal)
      .then(() => {
        if (!controller.signal.aborted) {
          setReadError("");
          notifyNoticesChanged();
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setReadError("既読の保存を確認できませんでした。");
      });
    return () => controller.abort();
  }, [id, token, readRetry]);
  async function apply() {
    if (!action || !data || busy) return;
    const operation = pending.current ?? {
      key: crypto.randomUUID(),
      operation: action,
      version: data.notice.lock_version,
    };
    pending.current = operation;
    setBusy(true);
    setError("");
    try {
      await changeNotice(
        id,
        operation.operation,
        operation.version,
        operation.key,
      );
      pending.current = null;
      setSaved(true);
      setUncertain(false);
      setAction(null);
      notifyNoticesChanged();
      setReload((v) => v + 1);
    } catch (failure) {
      const definitive =
        failure instanceof ApiClientError &&
        [400, 403, 409, 422].includes(failure.status);
      if (definitive) pending.current = null;
      setUncertain(!definitive);
      setError(
        failure instanceof ApiClientError
          ? failure.message
          : "結果を確認できません。同じ操作を再試行してください。",
      );
    } finally {
      setBusy(false);
    }
  }
  if (loading)
    return (
      <section className="colette-page">
        <p role="status">お知らせを取得しています。</p>
      </section>
    );
  if (fetchError || !data)
    return (
      <section className="colette-page">
        {(saved || params.has("saved")) && (
          <p role="status">お知らせは保存済みです。</p>
        )}
        <p role="alert">{fetchError || "お知らせを取得できませんでした。"}</p>
        <Button onClick={() => setReload((v) => v + 1)}>再取得</Button>
        <Link href="/notices">お知らせ一覧へ</Link>
      </section>
    );
  const notice = data.notice;
  return (
    <section className="colette-page">
      <div className="flex flex-wrap justify-between gap-3">
        <Link className="text-primary underline" href="/notices">
          お知らせ一覧へ
        </Link>
        <Button
          variant="outline"
          disabled={edit || busy || uncertain}
          onClick={() => setReload((v) => v + 1)}
        >
          最新情報に更新
        </Button>
      </div>
      {(saved || params.has("saved")) && (
        <p role="status">お知らせを保存しました。</p>
      )}
      {openBlocked && (
        <p role="status">
          入力と保存状態を保持しています。保存結果の確認、または編集を終了してから通知を開いてください。
        </p>
      )}
      {edit ? (
        <PermissionGate resource="notices">
          <NoticeForm
            initial={notice}
            onSaved={() => {
              setSaved(true);
              setEdit(false);
              setReload((v) => v + 1);
            }}
            onCancel={() => setEdit(false)}
          />
        </PermissionGate>
      ) : (
        <article
          className="colette-surface space-y-5"
          data-page-guide="notice-content"
        >
          {notice.canceled_at && (
            <p className="font-medium">このお知らせは取り消されています。</p>
          )}
          <h2 className="text-xl font-semibold break-words">{notice.title}</h2>
          <p className="text-sm text-muted-foreground">
            登録：{notice.author_name} ／ {noticeTime(notice.created_at)}
            <br />
            更新：{notice.updated_by_name} ／ {noticeTime(notice.updated_at)}
          </p>
          <p className="whitespace-pre-wrap break-words">{notice.body}</p>
          <div
            data-page-guide="notice-reminder"
            className="rounded-lg bg-muted/50 p-3 text-sm"
          >
            対象日：{notice.event_on ?? "なし"}
            <br />
            リマインド：{noticeTime(notice.remind_at)}（日本時間）
          </div>
          {readError && (
            <div role="alert">
              <p>{readError}</p>
              <Button
                variant="outline"
                onClick={() => setReadRetry((v) => v + 1)}
              >
                既読の保存を再試行
              </Button>
            </div>
          )}
          <PermissionGate resource="notices">
            <div
              className="flex flex-wrap gap-3"
              data-page-guide="notice-actions"
            >
              {!notice.canceled_at && (
                <Button variant="outline" onClick={() => setEdit(true)}>
                  内容を編集
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() => {
                  setError("");
                  setAction(notice.canceled_at ? "restore" : "cancel");
                }}
              >
                {notice.canceled_at ? "取消を戻す" : "お知らせを取り消す"}
              </Button>
            </div>
            <details
              onToggle={(e) => setHistory(e.currentTarget.open)}
              data-page-guide="notice-history"
            >
              <summary className="colette-disclosure">変更履歴</summary>
              {history && <History key={reload} id={id} />}
            </details>
          </PermissionGate>
        </article>
      )}
      <AlertDialog
        open={!!action}
        onOpenChange={(open) => {
          if (!open && !busy && !uncertain) setAction(null);
        }}
      >
        <AlertDialogContent>
          {(busy || uncertain) && <PendingMutationGuard />}
          <AlertDialogHeader>
            <AlertDialogTitle>
              {action === "restore"
                ? "取消を戻しますか？"
                : "お知らせを取り消しますか？"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {notice.title}
              。取消後も履歴は残り、ヘッダーの通知からは除かれます。
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && <p role="alert">{error}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy || uncertain}>
              戻る
            </AlertDialogCancel>
            <Button disabled={busy} onClick={() => void apply()}>
              {busy ? "処理中…" : uncertain ? "同じ操作を再試行" : "確定する"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

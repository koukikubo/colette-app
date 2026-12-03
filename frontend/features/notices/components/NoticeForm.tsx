"use client";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ApiClientError } from "@/lib/api/api-client";
import { fetchNotice, notifyNoticesChanged, saveNotice } from "../api";
import { useNoticeDraftGuard } from "../useNoticeDraftGuard";
import { noticeTime, reminderInput } from "../display";
import type { NoticeDetail, NoticeInput } from "../types";
// 不確定な保存は入力とキーを固定し、同じ要求で確認する。保存成功後の別取得失敗で再登録させない。
export function NoticeForm({
  initial,
  eventDate = "",
  onSaved,
  onCancel,
}: {
  initial?: NoticeDetail;
  eventDate?: string;
  onSaved: (notice: NoticeDetail) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [eventOn, setEventOn] = useState(initial?.event_on ?? eventDate);
  const [remindAt, setRemindAt] = useState(
    reminderInput(initial?.remind_at ?? null),
  );
  const [version, setVersion] = useState(initial?.lock_version);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [latest, setLatest] = useState<NoticeDetail | null>(null);
  const request = useRef<{ key: string; input: NoticeInput } | null>(null);
  const dirty =
    title !== (initial?.title ?? "") ||
    body !== (initial?.body ?? "") ||
    eventOn !== (initial?.event_on ?? eventDate) ||
    remindAt !== reminderInput(initial?.remind_at ?? null);
  const guard = useNoticeDraftGuard(dirty, busy || uncertain);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || conflict) return;
    const operation = request.current ?? {
      key: crypto.randomUUID(),
      input: {
        title,
        body,
        event_on: eventOn || null,
        remind_at: remindAt
          ? new Date(`${remindAt}:00+09:00`).toISOString()
          : null,
        ...(version !== undefined ? { lock_version: version } : {}),
      },
    };
    request.current = operation;
    setBusy(true);
    setError("");
    try {
      const response = await saveNotice(
        operation.input,
        operation.key,
        initial?.id,
      );
      request.current = null;
      setUncertain(false);
      notifyNoticesChanged();
      guard.release();
      onSaved(response.data.notice);
    } catch (failure) {
      if (
        failure instanceof ApiClientError &&
        [400, 403, 409, 422].includes(failure.status)
      ) {
        request.current = null;
        setUncertain(false);
        setConflict(failure.status === 409 && !!initial);
        setError([failure.message, ...failure.errorMessages].join(" "));
      } else {
        setUncertain(true);
        setError(
          "保存結果を確認できません。同じ内容で再試行してください。入力は保持しています。",
        );
      }
    } finally {
      setBusy(false);
    }
  }
  async function compare() {
    if (!initial || busy) return;
    setBusy(true);
    try {
      setLatest((await fetchNotice(initial.id)).data.notice);
    } catch {
      setError("最新内容を取得できませんでした。入力は保持しています。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={submit}
      className="colette-surface space-y-5"
      data-page-guide="notice-form"
    >
      <p className="text-sm text-muted-foreground">
        全担当者に共有します。リマインド日時は必要な場合だけ指定してください。
      </p>
      <fieldset disabled={busy || uncertain} className="space-y-4 min-w-0">
        <div className="space-y-2">
          <label htmlFor="notice-title">件名（必須）</label>
          <Input
            id="notice-title"
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="notice-body">内容（必須）</label>
          <Textarea
            id="notice-body"
            required
            maxLength={10000}
            rows={8}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="notice-date">対象日（任意）</label>
            <Input
              id="notice-date"
              type="date"
              min="1900-01-01"
              max="2100-12-31"
              value={eventOn}
              onChange={(e) => setEventOn(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              指定するとカレンダーにも表示されます。
            </p>
          </div>
          <div className="space-y-2">
            <label htmlFor="notice-reminder">
              リマインド日時（日本時間・任意）
            </label>
            <Input
              id="notice-reminder"
              type="datetime-local"
              value={remindAt}
              onChange={(e) => setRemindAt(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              指定時刻に、既読の人にも再確認を表示します。
            </p>
          </div>
        </div>
      </fieldset>
      {guard.message && <p role="status">{guard.message}</p>}
      {error && (
        <p
          role="alert"
          className="text-sm text-destructive whitespace-pre-wrap"
        >
          {error}
        </p>
      )}
      {conflict && (
        <div className="space-y-3">
          <p>入力は残しています。最新内容を確認してから再編集してください。</p>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void compare()}
          >
            最新内容と比較
          </Button>
          {latest && (
            <section className="rounded-lg bg-muted/50 p-4 space-y-2">
              <h3>他の担当者が保存した最新内容</h3>
              <p>
                更新：{latest.updated_by_name} ／{" "}
                {noticeTime(latest.updated_at)}
              </p>
              <dl className="grid gap-2 text-sm">
                <div>
                  <dt>最新の対象日</dt>
                  <dd>{latest.event_on ?? "なし"}</dd>
                </div>
                <div>
                  <dt>最新のリマインド日時（日本時間）</dt>
                  <dd>{noticeTime(latest.remind_at)}</dd>
                </div>
              </dl>
              <p className="font-medium break-words">{latest.title}</p>
              <p className="whitespace-pre-wrap break-words">{latest.body}</p>
              {latest.canceled_at ? (
                <p>
                  このお知らせは取り消されています。入力を確認してから戻ってください。
                </p>
              ) : (
                <Button
                  type="button"
                  onClick={() => {
                    setVersion(latest.lock_version);
                    setConflict(false);
                    setLatest(null);
                    setError("");
                  }}
                >
                  最新内容を確認して自分の入力を再編集
                </Button>
              )}
            </section>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <Button disabled={busy || conflict} type="submit">
          {busy ? "保存中…" : uncertain ? "同じ内容で再試行" : "保存する"}
        </Button>
        <Button
          variant="outline"
          type="button"
          disabled={busy || uncertain}
          onClick={() => {
            if (guard.allowDiscard()) onCancel();
          }}
        >
          戻る
        </Button>
      </div>
      {uncertain && (
        <a
          className="text-sm text-primary underline"
          href="/notices"
          target="_blank"
          rel="noopener noreferrer"
        >
          別タブの一覧で保存結果を確認
        </a>
      )}
    </form>
  );
}

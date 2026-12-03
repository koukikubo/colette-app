import { apiFetch, type ApiSuccessResponse } from "@/lib/api/api-client";
import type { NoticeInput, NoticeResponse } from "./types";
export function fetchNotice(id: number, signal?: AbortSignal) {
  return apiFetch<NoticeResponse>(`/api/v1/notices/${id}`, {
    cache: "no-store",
    signal,
  });
}
export function saveNotice(input: NoticeInput, key: string, id?: number) {
  return apiFetch<NoticeResponse>(`/api/v1/notices${id ? `/${id}` : ""}`, {
    method: id ? "PATCH" : "POST",
    headers: { "Idempotency-Key": key },
    body: { notice: input },
  });
}
export function changeNotice(
  id: number,
  operation: "cancel" | "restore",
  version: number,
  key: string,
) {
  return apiFetch<NoticeResponse>(`/api/v1/notices/${id}/${operation}`, {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: { notice: { lock_version: version } },
  });
}
export function readNotice(id: number, token: string, signal?: AbortSignal) {
  return apiFetch<ApiSuccessResponse<{ recorded: boolean }>>(
    `/api/v1/notices/${id}/read`,
    { method: "POST", body: { notice_read: { token } }, signal },
  );
}
// 本文を端末内へ保存せず、更新したことだけを通知領域と別タブへ伝える。
export function notifyNoticesChanged() {
  window.dispatchEvent(new Event("colette:notices-changed"));
  try {
    localStorage.setItem(
      "colette-notices-refresh",
      `${Date.now()}:${Math.random()}`,
    );
  } catch {
    /* 保存禁止でも本人の画面と定期確認は使える。 */
  }
}

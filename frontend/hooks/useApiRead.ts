"use client";
import { useEffect, useState } from "react";
import {
  apiFetch,
  ApiClientError,
  type ApiSuccessResponse,
} from "@/lib/api/api-client";
import { useSessionReadRetry } from "./useSessionReadRetry";
// 条件が変わった時点で旧結果を表示対象から外す。中止した応答は取り込まない。
export function useApiRead<T>(path: string, reload = 0) {
  const scope = `${path}:${reload}`;
  const [result, setResult] = useState<{
    key: string;
    scope: string;
    unauthorized: boolean;
    data: T | null;
    error: string;
  }>({ key: "", scope: "", unauthorized: false, data: null, error: "" });
  // AuthProviderは同じ担当者の再認証成功時だけ通知する。保存系は再送しない。
  const retry = useSessionReadRetry(
    result.scope === scope && result.unauthorized,
  );
  const key = `${scope}:${retry}`;
  useEffect(() => {
    const controller = new AbortController();
    apiFetch<ApiSuccessResponse<T>>(path, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => {
        if (!controller.signal.aborted)
          setResult({
            key,
            scope,
            unauthorized: false,
            data: response.data,
            error: "",
          });
      })
      .catch((failure) => {
        if (!controller.signal.aborted)
          setResult({
            key,
            scope,
            unauthorized:
              failure instanceof ApiClientError &&
              failure.status === 401 &&
              !["access_auth_required", "unexpected_response"].includes(
                failure.code ?? "",
              ),
            data: null,
            error:
              failure instanceof ApiClientError
                ? [failure.message, ...failure.errorMessages].join(" ")
                : "データを取得できませんでした。接続を確認して再取得してください。",
          });
      });
    return () => controller.abort();
  }, [path, key, scope]);
  const isLoading = result.key !== key;
  return {
    data: isLoading ? null : result.data,
    error: isLoading ? "" : result.error,
    loading: isLoading,
  };
}

"use client";
import { useContext, useEffect, useState } from "react";
import { AuthContext } from "@/features/staff-auth/providers/AuthProvider";
import {
  apiFetch,
  ApiClientError,
  type ApiSuccessResponse,
} from "@/lib/api/api-client";
import { useSessionReadRetry } from "./useSessionReadRetry";
// 条件が変わった時点で旧結果を表示対象から外す。中止した応答は取り込まない。
export function useApiRead<T>(
  path: string,
  reload = 0,
  options: { keepPreviousData?: boolean } = {},
) {
  const auth = useContext(AuthContext);
  const identity = `${auth?.staff?.id ?? "anonymous"}:${auth?.staff?.staff_master.role_code ?? ""}`;
  const keepPreviousData = options.keepPreviousData ?? false;
  const [revision, setRevision] = useState(0);
  const scope = `${identity}:${path}:${reload}:${revision}`;
  const [result, setResult] = useState<{
    key: string;
    scope: string;
    path: string;
    identity: string;
    unauthorized: boolean;
    status: number | null;
    data: T | null;
    error: string;
  }>({
    key: "",
    scope: "",
    path: "",
    identity: "",
    unauthorized: false,
    status: null,
    data: null,
    error: "",
  });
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
            path,
            identity,
            unauthorized: false,
            status: null,
            data: response.data,
            error: "",
          });
      })
      .catch((failure) => {
        if (!controller.signal.aborted)
          setResult((previous) => ({
            key,
            scope,
            path,
            identity,
            status: failure instanceof ApiClientError ? failure.status : null,
            unauthorized:
              failure instanceof ApiClientError &&
              failure.status === 401 &&
              !["access_auth_required", "unexpected_response"].includes(
                failure.code ?? "",
              ),
            // 同じ条件・担当者の一時障害だけ前回値を残す。認証/権限/不正条件の拒否では破棄する。
            data:
              keepPreviousData &&
              previous.path === path &&
              previous.identity === identity &&
              (!(failure instanceof ApiClientError) ||
                failure.status >= 500 ||
                failure.status === 429)
                ? previous.data
                : null,
            error:
              failure instanceof ApiClientError
                ? [failure.message, ...failure.errorMessages].join(" ")
                : "データを取得できませんでした。接続を確認して再取得してください。",
          }));
      });
    return () => controller.abort();
  }, [path, key, scope, identity, keepPreviousData]);
  const isLoading = result.key !== key;
  const previous =
    keepPreviousData && result.path === path && result.identity === identity
      ? result.data
      : null;
  return {
    data: isLoading ? previous : result.data,
    error: isLoading ? "" : result.error,
    loading: isLoading,
    refreshing: isLoading && previous !== null,
    errorStatus: isLoading ? null : result.status,
    retry: () => setRevision((value) => value + 1),
  };
}

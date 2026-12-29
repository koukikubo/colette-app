import { apiFetch, type ApiSuccessResponse } from "@/lib/api/api-client";

import type { Pagination } from "@/lib/api/pagination";
import type {
  CodeListConditions,
  StandardCode,
  StandardCodeUsagePlace,
  StandardCodeFormValues,
  StandardListCode,
  StandardListCodeFormValues,
  StandardListCodeUpdateValues,
} from "@/features/standard-codes/types";

type StandardCodesResponse = ApiSuccessResponse<{
  standard_masters: StandardCode[];
  usage_places?: StandardCodeUsagePlace[];
}>;

type StandardCodeResponse = ApiSuccessResponse<{
  standard_master: StandardCode;
}>;

type StandardListCodeResponse = ApiSuccessResponse<{
  standard_list_master: StandardListCode;
}>;

export type NextStandardCodeResponse = ApiSuccessResponse<{
  id: number;
}>;

// 基本コード一覧の取得
export function fetchStandardCodes(
  signal?: AbortSignal,
  systemKeys?: readonly string[],
) {
  if (systemKeys?.length === 0)
    throw new Error("業務キーを1件以上指定してください");
  const query = new URLSearchParams();
  systemKeys?.forEach((key) => query.append("system_keys[]", key));
  const suffix = query.size ? `?${query}` : "";
  return apiFetch<StandardCodesResponse>(`/api/v1/standard_masters${suffix}`, {
    cache: "no-store",
    signal,
  });
}

function pageQuery({ query, active, page, perPage }: CodeListConditions) {
  const params = new URLSearchParams({
    page: String(page),
    per_page: String(perPage),
  });
  // 入力欄には空白も残し、検索時だけ前後の空白を除く。
  const keyword = query.trim();
  if (keyword) params.set("query", keyword);
  if (active !== "all") params.set("active", String(active === "active"));
  return params;
}

// 管理画面用。条件に合う基本コードを1ページ分だけ取得する（選択肢は含まない）
export function fetchStandardCodePage(
  conditions: CodeListConditions,
  signal?: AbortSignal,
) {
  return apiFetch<
    ApiSuccessResponse<{
      standard_masters: StandardCode[];
      usage_places: StandardCodeUsagePlace[];
      pagination: Pagination;
    }>
  >(`/api/v1/standard_masters?${pageQuery(conditions)}`, {
    cache: "no-store",
    signal,
  });
}

export function fetchStandardCode(id: number) {
  return apiFetch<StandardCodeResponse>(`/api/v1/standard_masters/${id}`, {
    cache: "no-store",
  });
}

// 基本コードの作成
export function createStandardCode(values: StandardCodeFormValues) {
  return apiFetch<StandardCodeResponse>("/api/v1/standard_masters", {
    method: "POST",
    body: {
      standard_master: values,
    },
  });
}

// 基本コードの更新
export function updateStandardCode(
  id: number,
  values: StandardCodeFormValues & { lock_version: number },
) {
  return apiFetch<StandardCodeResponse>(`/api/v1/standard_masters/${id}`, {
    method: "PATCH",
    body: {
      standard_master: values,
    },
  });
}

// 管理画面用。条件に合う選択肢コードを1ページ分だけ取得する
export function fetchStandardListCodePage(
  standardMasterId: number,
  conditions: CodeListConditions,
  signal?: AbortSignal,
) {
  return apiFetch<
    ApiSuccessResponse<{
      standard_list_masters: StandardListCode[];
      pagination: Pagination;
    }>
  >(
    `/api/v1/standard_masters/${standardMasterId}/items?${pageQuery(conditions)}`,
    { cache: "no-store", signal },
  );
}

// 選択肢コード1件の取得。競合時に、ページに関係なく最新の内容を読む
export function fetchStandardListCode(standardMasterId: number, id: number) {
  return apiFetch<StandardListCodeResponse>(
    `/api/v1/standard_masters/${standardMasterId}/items/${id}`,
    { cache: "no-store" },
  );
}

// 選択肢コードの作成
export function createStandardListCode(
  StandardMasterId: number,
  values: StandardListCodeFormValues,
) {
  return apiFetch<StandardListCodeResponse>(
    `/api/v1/standard_masters/${StandardMasterId}/items`,
    {
      method: "POST",
      body: {
        standard_list_master: values,
      },
    },
  );
}

// 選択肢コードの更新
export function updateStandardListCode(
  StandardMasterId: number,
  id: number,
  values: StandardListCodeUpdateValues,
) {
  return apiFetch<StandardListCodeResponse>(
    `/api/v1/standard_masters/${StandardMasterId}/items/${id}`,
    {
      method: "PATCH",
      body: {
        standard_list_master: values,
      },
    },
  );
}

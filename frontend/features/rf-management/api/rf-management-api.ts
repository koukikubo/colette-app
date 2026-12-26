import { apiFetch } from "@/lib/api/api-client";

import type {
  RfCalculationRunListResponse,
  RfCalculationRunResponse,
  RfCustomerRankResultListResponse,
  RfListParams,
  RfRuleSetListParams,
  RfRuleSetListResponse,
  RfRuleSetResponse,
  RfSettingsResponse,
  RfRuleSetInput,
  RfRuleSetUpdateInput,
  RfRuleSetValidationResponse,
  RfCalculationRunActivationResponse,
  RfCalculationRunCreateResponse,
  RfCalculationRunInput,
  RfCalculationRunRestoreResponse,
} from "../types";

const RF_SETTINGS_PATH = "/api/v1/rf_settings";
const RF_RULE_SETS_PATH = "/api/v1/rf_rule_sets";
const RF_CALCULATION_RUNS_PATH = "/api/v1/rf_calculation_runs";

// page・per_pageを一覧APIのクエリ文字列へ変換する。
function buildPaginatedPath(path: string, params: RfRuleSetListParams = {}) {
  const searchParams = new URLSearchParams();

  if (params.page !== undefined) {
    searchParams.set("page", String(params.page));
  }

  if (params.per_page !== undefined) {
    searchParams.set("per_page", String(params.per_page));
  }

  if (params.status !== undefined) {
    searchParams.set("status", params.status);
  }

  const queryString = searchParams.toString();

  return queryString ? `${path}?${queryString}` : path;
}

// 現在公開中のRFルールと適用中の計算結果を取得する。
export function fetchRfSettings(signal?: AbortSignal) {
  return apiFetch<RfSettingsResponse>(RF_SETTINGS_PATH, {
    cache: "no-store",
    signal,
  });
}

// RFルールセット一覧を取得する。
export function fetchRfRuleSets(
  params: RfRuleSetListParams = {},
  signal?: AbortSignal,
) {
  return apiFetch<RfRuleSetListResponse>(
    buildPaginatedPath(RF_RULE_SETS_PATH, params),
    {
      cache: "no-store",
      signal,
    },
  );
}

// 指定したRFルールセットの条件とランク対応表を取得する。
export function fetchRfRuleSet(id: number, signal?: AbortSignal) {
  return apiFetch<RfRuleSetResponse>(
    `${RF_RULE_SETS_PATH}/${encodeURIComponent(String(id))}`,
    {
      cache: "no-store",
      signal,
    },
  );
}

export function createRfCalculationRun(
  input: RfCalculationRunInput,
  requestKey: string = crypto.randomUUID(),
) {
  return apiFetch<RfCalculationRunCreateResponse>(RF_CALCULATION_RUNS_PATH, {
    method: "POST",
    headers: { "Idempotency-Key": requestKey },
    body: {
      rf_calculation: input,
    },
  });
}

export function retryRfCalculationDelivery(id: number) {
  return apiFetch<RfCalculationRunCreateResponse>(
    `${RF_CALCULATION_RUNS_PATH}/${encodeURIComponent(String(id))}/retry_delivery`,
    { method: "POST" },
  );
}

export function activateRfCalculationRun(id: number) {
  return apiFetch<RfCalculationRunActivationResponse>(
    `${RF_CALCULATION_RUNS_PATH}/${encodeURIComponent(String(id))}/activate`,
    {
      method: "PATCH",
    },
  );
}

export function restoreRfCalculationRun(
  id: number,
  expectedCurrentRunId: number,
) {
  return apiFetch<RfCalculationRunRestoreResponse>(
    `${RF_CALCULATION_RUNS_PATH}/${encodeURIComponent(String(id))}/restore`,
    {
      method: "PATCH",
      body: {
        rf_calculation: {
          expected_current_run_id: expectedCurrentRunId,
        },
      },
    },
  );
}

// RF計算履歴一覧を取得する。
export function fetchRfCalculationRuns(
  params: RfListParams = {},
  signal?: AbortSignal,
) {
  return apiFetch<RfCalculationRunListResponse>(
    buildPaginatedPath(RF_CALCULATION_RUNS_PATH, params),
    {
      cache: "no-store",
      signal,
    },
  );
}

// 指定したRF計算履歴の詳細を取得する。
export function fetchRfCalculationRun(id: number, signal?: AbortSignal) {
  return apiFetch<RfCalculationRunResponse>(
    `${RF_CALCULATION_RUNS_PATH}/${encodeURIComponent(String(id))}`,
    {
      cache: "no-store",
      signal,
    },
  );
}

// 指定したRF計算履歴に含まれる顧客別結果を取得する。
export function fetchRfCalculationResults(
  id: number,
  params: RfListParams = {},
  signal?: AbortSignal,
) {
  const path =
    `${RF_CALCULATION_RUNS_PATH}/` +
    `${encodeURIComponent(String(id))}/results`;

  return apiFetch<RfCustomerRankResultListResponse>(
    buildPaginatedPath(path, params),
    {
      cache: "no-store",
      signal,
    },
  );
}

function ruleSetPath(id: number) {
  return `${RF_RULE_SETS_PATH}/${encodeURIComponent(String(id))}`;
}

// 下書きを作成する。
export function createRfRuleSet(input: RfRuleSetInput) {
  return apiFetch<RfRuleSetResponse>(RF_RULE_SETS_PATH, {
    method: "POST",
    body: { rf_rule_set: input },
  });
}

// 下書きの基本設定・条件・対応表をまとめて更新する。
export function updateRfRuleSet(id: number, input: RfRuleSetUpdateInput) {
  return apiFetch<RfRuleSetResponse>(ruleSetPath(id), {
    method: "PATCH",
    body: { rf_rule_set: input },
  });
}

// 保存済みのルールを検証する。
// HTTP成功でもvalidation.validがfalseの場合がある。
export function validateRfRuleSet(id: number) {
  return apiFetch<RfRuleSetValidationResponse>(`${ruleSetPath(id)}/validate`, {
    method: "POST",
  });
}

export function publishRfRuleSet(id: number, lockVersion: number) {
  return apiFetch<RfRuleSetResponse>(`${ruleSetPath(id)}/publish`, {
    method: "PATCH",
    body: { rf_rule_set: { lock_version: lockVersion } },
  });
}

export function archiveRfRuleSet(id: number, lockVersion: number) {
  return apiFetch<RfRuleSetResponse>(`${ruleSetPath(id)}/archive`, {
    method: "PATCH",
    body: { rf_rule_set: { lock_version: lockVersion } },
  });
}

// 削除APIは204 No Contentを返す。
export async function deleteRfRuleSet(
  id: number,
  lockVersion: number,
): Promise<void> {
  await apiFetch<null>(ruleSetPath(id), {
    method: "DELETE",
    body: { rf_rule_set: { lock_version: lockVersion } },
  });
}

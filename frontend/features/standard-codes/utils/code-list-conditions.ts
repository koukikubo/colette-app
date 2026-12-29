import {
  DEFAULT_CODE_CONDITIONS,
  type CodeListConditions,
} from "@/features/standard-codes/types";

// 追加したコードは番号が最も大きいので、最終ページを開くと見つかる。
export async function lastPageConditions(
  current: CodeListConditions,
  createdActive: boolean,
  fetchPage: (
    conditions: CodeListConditions,
  ) => Promise<{ data: { pagination: { total_pages: number } } }>,
): Promise<CodeListConditions> {
  const active = current.active === "all" || !createdActive ? "all" : "active";
  const conditions = {
    ...DEFAULT_CODE_CONDITIONS,
    perPage: current.perPage,
    active,
  } as const;
  try {
    const response = await fetchPage(conditions);
    return {
      ...conditions,
      page: Math.max(1, response.data.pagination.total_pages),
    };
  } catch {
    // 登録は成功しているため、件数を確認できなくても登録失敗とは扱わない。
    return conditions;
  }
}

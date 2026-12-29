import type { CodeListConditions } from "../types";

type Row = {
  id: number;
  display_code: string;
  name?: string;
  label?: string;
  active: boolean;
};

/** 検索・検索対象・ページ分割をサーバーと同じ条件で行い、1ページ分の応答にする。 */
export function pageResponse<K extends string>(
  key: K,
  rows: Row[],
  { query, active, page, perPage }: CodeListConditions,
) {
  const matched = rows.filter(
    (row) =>
      (active === "all" || row.active === (active === "active")) &&
      `${row.display_code} ${row.name ?? ""} ${row.label ?? ""}`.includes(
        query,
      ),
  );
  const totalPages = Math.ceil(matched.length / perPage);
  return {
    data: {
      usage_places: [],
      [key]: matched.slice((page - 1) * perPage, page * perPage),
      pagination: {
        current_page: page,
        per_page: perPage,
        total_pages: totalPages,
        total_count: matched.length,
      },
    },
  };
}

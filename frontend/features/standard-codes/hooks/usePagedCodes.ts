"use client";

import { useCallback, useEffect, useState } from "react";

import type {
  CodeListConditions,
  CodePage,
} from "@/features/standard-codes/types";

type LoadPage<T> = (
  conditions: CodeListConditions,
  signal: AbortSignal,
) => Promise<CodePage<T>>;

type Settled<T> = {
  scope: string;
  requestKey: string;
  page: CodePage<T> | null;
};

/**
 * 条件に合うコードを1ページ分取得する。
 * scope（親コードなど）が変わったら前の一覧を隠し、同じscopeなら次の結果が届くまで前の一覧を残す。
 * scopeがnullの間は取得しない。loadPageは参照を固定して渡す。
 */
export function usePagedCodes<T>(
  scope: string | null,
  { query, active, page, perPage }: CodeListConditions,
  loadPage: LoadPage<T>,
) {
  const [reloadCount, setReloadCount] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const requestKey = JSON.stringify([
    scope,
    query,
    active,
    page,
    perPage,
    reloadCount,
  ]);

  useEffect(() => {
    if (scope === null) return;
    // 条件が変わったら前の要求を取り消し、遅れて届いた結果を採用しない。
    const controller = new AbortController();

    async function load(currentScope: string) {
      try {
        let result = await loadPage(
          { query, active, page, perPage },
          controller.signal,
        );
        // 無効化などで件数が減り、開いているページがなくなった場合は最終ページを表示する。
        const lastPage = result.pagination.total_pages;
        if (!controller.signal.aborted && lastPage > 0 && page > lastPage) {
          result = await loadPage(
            { query, active, page: lastPage, perPage },
            controller.signal,
          );
        }
        if (controller.signal.aborted) return;
        setSettled({ scope: currentScope, requestKey, page: result });
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error(error);
        setSettled({ scope: currentScope, requestKey, page: null });
      }
    }

    void load(scope);
    return () => controller.abort();
  }, [scope, query, active, page, perPage, requestKey, loadPage]);

  const reload = useCallback(() => setReloadCount((count) => count + 1), []);
  const isLoading = scope !== null && settled?.requestKey !== requestKey;
  const visible =
    scope !== null && settled?.scope === scope ? settled.page : null;

  return {
    page: visible,
    isLoading,
    hasError: !isLoading && scope !== null && visible === null,
    reload,
  };
}

"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { RefreshCw } from "lucide-react";

import { PaginationControls } from "@/components/common/pagination/PaginationControls";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DEFAULT_CODE_CONDITIONS,
  type CodeActiveFilter,
  type CodeListConditions,
} from "@/features/standard-codes/types";
import type { Pagination } from "@/lib/api/pagination";

const SEARCH_DELAY_MS = 300;

const ACTIVE_FILTERS: { value: CodeActiveFilter; label: string }[] = [
  { value: "active", label: "有効" },
  { value: "inactive", label: "無効" },
  { value: "all", label: "すべて" },
];

type CodeListPanelProps = {
  title: string;
  description: string;
  guideTarget: string;
  addButton: ReactNode;
  conditions: CodeListConditions;
  onConditionsChange: (conditions: CodeListConditions) => void;
  // 親コードが未選択のときの案内。指定中は検索も止める。
  unavailableMessage?: string;
  notice: string | null;
  pagination: Pagination | null;
  isLoading: boolean;
  errorMessage: string | null;
  onReload: () => void;
  children: ReactNode;
};

/** 基本コードと選択肢コードで共通の、検索・件数・ページ送りを持つ一覧の枠。 */
export function CodeListPanel({
  title,
  description,
  guideTarget,
  addButton,
  conditions,
  onConditionsChange,
  unavailableMessage,
  notice,
  pagination,
  isLoading,
  errorMessage,
  onReload,
  children,
}: CodeListPanelProps) {
  // 入力途中の文字。検索へ反映したらnullに戻し、確定済みの条件を表示する。
  const [draft, setDraft] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disabled = unavailableMessage !== undefined;
  const isDefault =
    conditions.query === DEFAULT_CODE_CONDITIONS.query &&
    conditions.active === DEFAULT_CODE_CONDITIONS.active;

  function cancelTimer() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  // 検索語か検索対象を変えたら1ページ目に戻す。
  function apply(query: string, active: CodeActiveFilter) {
    cancelTimer();
    setDraft(null);
    onConditionsChange({ query, active, page: 1 });
  }

  function scheduleSearch(value: string) {
    cancelTimer();
    timer.current = setTimeout(() => {
      timer.current = null;
      // 確定した文字は条件側に任せる。残すと、条件が変わっても古い検索語が表示され続ける。
      setDraft(null);
      onConditionsChange({
        query: value,
        active: conditions.active,
        page: 1,
      });
    }, SEARCH_DELAY_MS);
  }

  function renderBody() {
    if (unavailableMessage !== undefined) {
      return (
        <div className="flex min-h-90 items-center justify-center p-6">
          <p className="text-muted-foreground text-sm">{unavailableMessage}</p>
        </div>
      );
    }
    if (errorMessage) {
      return (
        <div className="space-y-3 p-4">
          <p className="text-destructive text-sm">{errorMessage}</p>
          <Button type="button" size="sm" variant="outline" onClick={onReload}>
            <RefreshCw className="mr-1 h-4 w-4" />
            再取得
          </Button>
        </div>
      );
    }
    if (!pagination) {
      return (
        <div className="space-y-3 p-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      );
    }
    if (pagination.total_count === 0) {
      return (
        <div className="flex min-h-60 flex-col items-center justify-center gap-3 p-6">
          <p className="text-muted-foreground text-sm">
            {isDefault
              ? "有効なコードはまだありません。"
              : "条件に合うコードがありません。"}
          </p>
          {!isDefault && (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                apply(
                  DEFAULT_CODE_CONDITIONS.query,
                  DEFAULT_CODE_CONDITIONS.active,
                )
              }
            >
              条件を戻す
            </Button>
          )}
        </div>
      );
    }
    return (
      <>
        {children}
        <PaginationControls
          className="border-t p-4"
          currentPage={pagination.current_page}
          totalPages={pagination.total_pages}
          totalCount={pagination.total_count}
          onPageChange={(page) => onConditionsChange({ ...conditions, page })}
        />
      </>
    );
  }

  return (
    <Card data-page-guide={guideTarget} className="min-w-0 @4xl:min-h-160">
      <CardHeader className="gap-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle>{title}</CardTitle>
            <CardDescription className="wrap-anywhere">
              {description}
            </CardDescription>
          </div>
          {addButton}
        </div>

        <div className="space-y-2">
          <Input
            type="search"
            aria-label={`${title}を検索`}
            placeholder="番号・名称・説明で検索"
            disabled={disabled}
            value={draft ?? conditions.query}
            onChange={(event) => {
              setDraft(event.target.value);
              // かな漢字変換の途中では検索しない。確定時にonCompositionEndで検索する。
              if ((event.nativeEvent as InputEvent).isComposing) cancelTimer();
              else scheduleSearch(event.target.value);
            }}
            onCompositionEnd={(event) =>
              scheduleSearch(event.currentTarget.value)
            }
          />

          <div
            role="group"
            aria-label={`${title}の検索対象`}
            className="flex flex-wrap items-center gap-2"
          >
            <span className="text-muted-foreground text-sm">検索対象</span>
            {ACTIVE_FILTERS.map(({ value, label }) => (
              <Button
                key={value}
                type="button"
                size="sm"
                className="min-h-11"
                variant={conditions.active === value ? "default" : "outline"}
                aria-pressed={conditions.active === value}
                disabled={disabled}
                onClick={() => apply(draft ?? conditions.query, value)}
              >
                {label}
              </Button>
            ))}
          </div>
          <p role="status" className="text-sm empty:hidden">
            {notice}
          </p>
        </div>
      </CardHeader>

      <Separator />

      <CardContent
        className={isLoading && pagination ? "p-0 opacity-60" : "p-0"}
        aria-busy={isLoading}
      >
        {renderBody()}
      </CardContent>
    </Card>
  );
}

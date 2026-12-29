"use client";

import { useCallback, useState } from "react";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { CardDescription, CardTitle } from "@/components/ui/card";
import { PermissionGate } from "@/features/staff-auth/components/session/PermissionGate";
import {
  createStandardCode,
  fetchStandardCode,
  fetchStandardCodePage,
  updateStandardCode,
} from "@/features/standard-codes/api/standard-code-api";
import { StandardCodeList } from "@/features/standard-codes/components/management/StandardCodeList";
import { usePagedCodes } from "@/features/standard-codes/hooks/usePagedCodes";
import {
  CODE_PAGE_SIZES,
  DEFAULT_CODE_CONDITIONS,
  type CodeActiveFilter,
  type CodeListConditions,
  type StandardCode,
  type StandardCodeFormValues,
  type StandardCodeUsagePlace,
} from "@/features/standard-codes/types";
import { lastPageConditions } from "@/features/standard-codes/utils/code-list-conditions";
import { queryPage, useUrlQuery } from "@/hooks/useUrlQuery";
import { ApiClientError } from "@/lib/api/api-client";

import { StandardCodeConflict } from "../Dialog/StandardCodeConflict";
import { StandardCodeFormDialog } from "../Dialog/StandardCodeFormDialog";
import { CodeListPanel } from "./CodeListPanel";
import { StandardListCodeSheet } from "./StandardListCodeSheet";

type DialogMode = "create" | "edit";

function activeFilter(value: string | null): CodeActiveFilter {
  return value === "inactive" || value === "all" ? value : "active";
}

// 保存した状態が検索対象から外れて一覧に出ないときの案内。
function hiddenNotice(active: boolean, filter: CodeActiveFilter) {
  if (filter === "all" || (filter === "active") === active) return null;
  const label = active ? "有効" : "無効";
  return `${label}にしました。検索対象を「${label}」にすると確認できます。`;
}

export function StandardCodeMasterPage() {
  const { params, update } = useUrlQuery();
  // 基本コードの条件はURLに残し、再読み込みや「戻る」でも保つ。
  const perPage = Number(params.get("per_page"));
  const conditions: CodeListConditions = {
    query: params.get("q") ?? "",
    active: activeFilter(params.get("active")),
    page: queryPage(params.get("page")),
    perPage: CODE_PAGE_SIZES.includes(perPage)
      ? perPage
      : DEFAULT_CODE_CONDITIONS.perPage,
  };
  // 選択肢は、基本コードを選んだときだけ右側に表示する。
  const [selectedStandardCode, setSelectedStandardCode] =
    useState<StandardCode | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [usagePlaces, setUsagePlaces] = useState<StandardCodeUsagePlace[]>([]);
  const [codeNotice, setCodeNotice] = useState<string | null>(null);

  const loadCodes = useCallback(
    async (next: CodeListConditions, signal: AbortSignal) => {
      const { data } = await fetchStandardCodePage(next, signal);
      if (!signal.aborted) setUsagePlaces(data.usage_places);
      return { rows: data.standard_masters, pagination: data.pagination };
    },
    [],
  );
  const codes = usePagedCodes("codes", conditions, loadCodes);
  const reloadCodes = codes.reload;

  const changeConditions = useCallback(
    ({ query, active, page, perPage }: CodeListConditions) =>
      update({
        q: query,
        active: active === DEFAULT_CODE_CONDITIONS.active ? null : active,
        page: page === 1 ? null : page,
        per_page: perPage === DEFAULT_CODE_CONDITIONS.perPage ? null : perPage,
      }),
    [update],
  );

  async function showCreatedCode(created: StandardCode) {
    const next = await lastPageConditions(
      conditions,
      created.active,
      fetchStandardCodePage,
    );
    setCodeNotice(`${created.display_code} ${created.name}を登録しました。`);
    changeConditions(next);
    reloadCodes();
  }

  const [standardCodeDialogOpen, setStandardCodeDialogOpen] = useState(false);
  const [standardCodeDialogMode, setStandardCodeDialogMode] =
    useState<DialogMode>("create");
  const [editingStandardCode, setEditingStandardCode] =
    useState<StandardCode | null>(null);
  const [standardCodeSubmitError, setStandardCodeSubmitError] = useState<
    string | null
  >(null);
  const [codeConflict, setCodeConflict] = useState<{
    latest: StandardCode;
    input: StandardCodeFormValues;
  } | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);

  const openCreateStandardCodeDialog = useCallback(() => {
    setEditingStandardCode(null);
    setCodeConflict(null);
    setStandardCodeSubmitError(null);
    setStandardCodeDialogMode("create");
    setStandardCodeDialogOpen(true);
  }, []);

  const openEditStandardCodeDialog = useCallback(
    (standardCode: StandardCode) => {
      setCodeConflict(null);
      setEditingStandardCode(standardCode);
      setStandardCodeDialogMode("edit");
      setStandardCodeDialogOpen(true);
    },
    [],
  );

  async function handleSubmitStandardCode(values: StandardCodeFormValues) {
    setStandardCodeSubmitError(null);
    setIsSubmitting(true);

    try {
      if (standardCodeDialogMode === "create") {
        const response = await createStandardCode(values);
        await showCreatedCode(response.data.standard_master);
      } else {
        if (!editingStandardCode) return;

        if (editingStandardCode.lock_version === undefined)
          throw new Error("版を再取得してください");
        await updateStandardCode(editingStandardCode.id, {
          ...values,
          lock_version: editingStandardCode.lock_version,
        });
        setCodeNotice(hiddenNotice(values.active, conditions.active));
        reloadCodes();
      }

      setStandardCodeDialogOpen(false);
      setEditingStandardCode(null);
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.status === 409 && editingStandardCode) {
          try {
            const response = await fetchStandardCode(editingStandardCode.id);
            setCodeConflict({
              latest: response.data.standard_master,
              input: values,
            });
          } catch {
            setStandardCodeSubmitError(
              "競合後の再取得に失敗しました。入力を保持したまま再試行してください。",
            );
            return;
          }
        }
        setStandardCodeSubmitError(
          error.errorMessages.length > 0
            ? error.errorMessages.join("、")
            : error.message,
        );
        return;
      }

      setStandardCodeSubmitError(
        "基本コードの保存中に予期しないエラーが発生しました。",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <>
      <div className="flex min-w-0 flex-1 flex-col gap-6 p-4 md:p-6">
        <CodeListPanel
          label="基本コード"
          guideTarget="standard-base"
          header={
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle>基本コード</CardTitle>
                <CardDescription className="wrap-anywhere">
                  コードを選ぶと、右側に選択肢コードを表示します。
                </CardDescription>
              </div>
              <PermissionGate resource="masters">
                <Button size="sm" onClick={openCreateStandardCodeDialog}>
                  <Plus className="mr-1 h-4 w-4" />
                  追加
                </Button>
              </PermissionGate>
            </div>
          }
          conditions={conditions}
          onConditionsChange={(next) => {
            setCodeNotice(null);
            changeConditions(next);
          }}
          notice={codeNotice}
          pagination={codes.page?.pagination ?? null}
          isLoading={codes.isLoading}
          errorMessage={
            codes.hasError ? "基本コード一覧の取得に失敗しました。" : null
          }
          onReload={reloadCodes}
        >
          <StandardCodeList
            standardCodes={codes.page?.rows ?? []}
            selectedStandardCode={optionsOpen ? selectedStandardCode : null}
            onSelect={(code) => {
              setCodeNotice(null);
              setSelectedStandardCode(code);
              setOptionsOpen(true);
            }}
            onEdit={openEditStandardCodeDialog}
          />
        </CodeListPanel>
      </div>

      <StandardListCodeSheet
        open={optionsOpen}
        standardCode={selectedStandardCode}
        onClose={() => setOptionsOpen(false)}
        onUpdated={(message) => {
          setOptionsOpen(false);
          setCodeNotice(message);
        }}
      />

      {/* 基本コードの登録・編集Dialogを接続 */}
      <PermissionGate resource="masters">
        <StandardCodeFormDialog
          open={standardCodeDialogOpen}
          mode={standardCodeDialogMode}
          standardCode={editingStandardCode}
          usagePlaces={usagePlaces}
          isSubmitting={isSubmitting}
          errorMessage={standardCodeSubmitError}
          conflict={
            codeConflict && (
              <StandardCodeConflict
                input={codeConflict.input}
                latest={{ ...codeConflict.latest }}
                onAccept={() => {
                  setEditingStandardCode(codeConflict.latest);
                  setCodeConflict(null);
                  setStandardCodeSubmitError(null);
                }}
              />
            )
          }
          onOpenChange={(open) => {
            setStandardCodeDialogOpen(open);

            if (!open) {
              setEditingStandardCode(null);
              setCodeConflict(null);
            }
          }}
          onSubmit={handleSubmitStandardCode}
        />
      </PermissionGate>
    </>
  );
}

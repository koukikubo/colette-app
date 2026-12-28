"use client";

import { useCallback, useState } from "react";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PermissionGate } from "@/features/staff-auth/components/session/PermissionGate";
import {
  createStandardCode,
  createStandardListCode,
  fetchStandardCode,
  fetchStandardCodePage,
  fetchStandardListCode,
  fetchStandardListCodePage,
  updateStandardCode,
  updateStandardListCode,
} from "@/features/standard-codes/api/standard-code-api";
import { StandardCodeList } from "@/features/standard-codes/components/management/StandardCodeList";
import { StandardListCodeList } from "@/features/standard-codes/components/management/StandardListCodeList";
import { usePagedCodes } from "@/features/standard-codes/hooks/usePagedCodes";
import {
  DEFAULT_CODE_CONDITIONS,
  type CodeActiveFilter,
  type CodeListConditions,
  type StandardCode,
  type StandardCodeFormValues,
  type StandardCodeUsagePlace,
  type StandardListCode,
  type StandardListCodeFormValues,
} from "@/features/standard-codes/types";
import { queryPage, useUrlQuery } from "@/hooks/useUrlQuery";
import { ApiClientError } from "@/lib/api/api-client";

import { StandardCodeConflict } from "../Dialog/StandardCodeConflict";
import { StandardCodeFormDialog } from "../Dialog/StandardCodeFormDialog";
import { StandardListCodeFormDialog } from "../Dialog/StandardListCodeFormDialog";
import { CodeListPanel } from "./CodeListPanel";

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

// 追加したコードは番号が最も大きいので、最終ページを開くと見つかる。
async function lastPageConditions(
  current: CodeActiveFilter,
  createdActive: boolean,
  fetchPage: (
    conditions: CodeListConditions,
  ) => Promise<{ data: { pagination: { total_pages: number } } }>,
): Promise<CodeListConditions> {
  const active = current === "all" || !createdActive ? "all" : "active";
  const conditions = { ...DEFAULT_CODE_CONDITIONS, active } as const;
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

export function StandardCodeMasterPage() {
  const { params, update } = useUrlQuery();
  // 基本コードの条件はURLに残し、再読み込みや「戻る」でも保つ。
  const conditions: CodeListConditions = {
    query: params.get("q") ?? "",
    active: activeFilter(params.get("active")),
    page: queryPage(params.get("page")),
  };
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [usagePlaces, setUsagePlaces] = useState<StandardCodeUsagePlace[]>([]);
  const [codeNotice, setCodeNotice] = useState<string | null>(null);
  const [itemNotice, setItemNotice] = useState<{
    masterId: number;
    text: string | null;
  } | null>(null);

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

  // 選んだコードが一覧から外れたら先頭を選ぶ。
  const selectedStandardCode =
    codes.page?.rows.find((code) => code.id === selectedId) ??
    codes.page?.rows[0] ??
    null;
  const masterId = selectedStandardCode?.id ?? null;

  // 選択肢の検索語とページは基本コードごと。検索対象は切り替え後も引き継ぐ。
  const [itemView, setItemView] = useState<{
    masterId: number | null;
    conditions: CodeListConditions;
  }>({ masterId: null, conditions: DEFAULT_CODE_CONDITIONS });
  const itemConditions =
    itemView.masterId === masterId
      ? itemView.conditions
      : { ...DEFAULT_CODE_CONDITIONS, active: itemView.conditions.active };

  const loadItems = useCallback(
    async (next: CodeListConditions, signal: AbortSignal) => {
      const { data } = await fetchStandardListCodePage(masterId!, next, signal);
      return { rows: data.standard_list_masters, pagination: data.pagination };
    },
    [masterId],
  );
  const items = usePagedCodes(
    masterId === null ? null : String(masterId),
    itemConditions,
    loadItems,
  );
  const reloadItems = items.reload;

  const changeConditions = useCallback(
    ({ query, active, page }: CodeListConditions) =>
      update({
        q: query,
        active: active === DEFAULT_CODE_CONDITIONS.active ? null : active,
        page: page === 1 ? null : page,
      }),
    [update],
  );

  const showCreatedCode = useCallback(
    async (created: StandardCode) => {
      const next = await lastPageConditions(
        conditions.active,
        created.active,
        fetchStandardCodePage,
      );
      setSelectedId(created.id);
      setCodeNotice(`${created.display_code} ${created.name}を登録しました。`);
      changeConditions(next);
      reloadCodes();
    },
    [conditions.active, changeConditions, reloadCodes],
  );

  const showCreatedItem = useCallback(
    async (ownerId: number, created: StandardListCode) => {
      const next = await lastPageConditions(
        itemConditions.active,
        created.active,
        (page) => fetchStandardListCodePage(ownerId, page),
      );
      setItemNotice({
        masterId: ownerId,
        text: `${created.display_code} ${created.label}を登録しました。`,
      });
      setItemView({ masterId: ownerId, conditions: next });
      reloadItems();
    },
    [itemConditions.active, reloadItems],
  );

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

  const [standardListCodeDialogOpen, setStandardListCodeDialogOpen] =
    useState(false);
  // 開いた時点の親を固定する。一覧の再取得で選択が変わっても、入力と保存先を保つ。
  const [itemDialogParent, setItemDialogParent] = useState<StandardCode | null>(
    null,
  );
  const [standardListCodeDialogMode, setStandardListCodeDialogMode] =
    useState<DialogMode>("create");
  const [editingStandardListCode, setEditingStandardListCode] =
    useState<StandardListCode | null>(null);
  const [standardListCodeSubmitError, setStandardListCodeSubmitError] =
    useState<string | null>(null);
  const [itemConflict, setItemConflict] = useState<{
    latest: StandardListCode;
    input: StandardListCodeFormValues;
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

  const openCreateStandardListCodeDialog = useCallback(() => {
    if (!selectedStandardCode) return;

    setItemDialogParent(selectedStandardCode);
    setEditingStandardListCode(null);
    setItemConflict(null);
    setStandardListCodeDialogMode("create");
    setStandardListCodeSubmitError(null);
    setStandardListCodeDialogOpen(true);
  }, [selectedStandardCode]);

  const openEditStandardListCodeDialog = useCallback(
    (standardListCode: StandardListCode) => {
      setItemDialogParent(selectedStandardCode);
      setItemConflict(null);
      setEditingStandardListCode(standardListCode);
      setStandardListCodeDialogMode("edit");
      setStandardListCodeDialogOpen(true);
    },
    [selectedStandardCode],
  );

  const handleSubmitStandardCode = useCallback(
    async (values: StandardCodeFormValues) => {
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
    },
    [
      standardCodeDialogMode,
      editingStandardCode,
      conditions.active,
      reloadCodes,
      showCreatedCode,
    ],
  );

  const handleSubmitStandardListCode = useCallback(
    async (values: StandardListCodeFormValues) => {
      if (!itemDialogParent) return;

      setStandardListCodeSubmitError(null);
      setIsSubmitting(true);

      try {
        if (standardListCodeDialogMode === "create") {
          const response = await createStandardListCode(
            itemDialogParent.id,
            values,
          );
          await showCreatedItem(
            itemDialogParent.id,
            response.data.standard_list_master,
          );
        } else {
          if (!editingStandardListCode) return;
          if (editingStandardListCode.lock_version === undefined)
            throw new Error("版を再取得してください");

          await updateStandardListCode(
            itemDialogParent.id,
            editingStandardListCode.id,
            { ...values, lock_version: editingStandardListCode.lock_version },
          );
          setItemNotice({
            masterId: itemDialogParent.id,
            text: hiddenNotice(values.active, itemConditions.active),
          });
          reloadItems();
        }

        setStandardListCodeDialogOpen(false);
        setEditingStandardListCode(null);
      } catch (error) {
        if (error instanceof ApiClientError) {
          if (error.status === 409 && editingStandardListCode) {
            try {
              const response = await fetchStandardListCode(
                itemDialogParent.id,
                editingStandardListCode.id,
              );
              setItemConflict({
                latest: response.data.standard_list_master,
                input: values,
              });
            } catch {
              setStandardListCodeSubmitError(
                "競合後の再取得に失敗しました。入力を保持したまま再試行してください。",
              );
              return;
            }
          }
          setStandardListCodeSubmitError(
            error.errorMessages.length > 0
              ? error.errorMessages.join("、")
              : error.message,
          );
          return;
        }

        setStandardListCodeSubmitError(
          "選択肢コードの保存中に予期しないエラーが発生しました。",
        );
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      itemDialogParent,
      standardListCodeDialogMode,
      editingStandardListCode,
      itemConditions.active,
      reloadItems,
      showCreatedItem,
    ],
  );

  return (
    <>
      <div className="@container flex min-w-0 flex-1 flex-col gap-6 p-4 md:p-6">
        <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-2">
          <CodeListPanel
            title="基本コード"
            description="選択肢コードをまとめる親コードです。"
            guideTarget="standard-base"
            addButton={
              <PermissionGate resource="masters">
                <Button size="sm" onClick={openCreateStandardCodeDialog}>
                  <Plus className="mr-1 h-4 w-4" />
                  追加
                </Button>
              </PermissionGate>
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
              selectedStandardCode={selectedStandardCode}
              onSelect={(code) => setSelectedId(code.id)}
              onEdit={openEditStandardCodeDialog}
            />
          </CodeListPanel>

          <CodeListPanel
            // 基本コードを切り替えたら、入力途中の検索語も持ち越さない。
            key={masterId}
            title="選択肢コード"
            description={
              selectedStandardCode
                ? `${selectedStandardCode.name} に紐づく選択肢を管理します。`
                : "一覧から基本コードを選択してください。"
            }
            guideTarget="standard-options"
            addButton={
              <PermissionGate resource="masters">
                <Button
                  size="sm"
                  disabled={!selectedStandardCode}
                  onClick={openCreateStandardListCodeDialog}
                >
                  <Plus className="mr-1 h-4 w-4" />
                  追加
                </Button>
              </PermissionGate>
            }
            conditions={itemConditions}
            onConditionsChange={(next) => {
              setItemNotice(null);
              setItemView({ masterId, conditions: next });
            }}
            unavailableMessage={
              selectedStandardCode
                ? undefined
                : "基本コードを選択すると、紐づく選択肢コードが表示されます。"
            }
            notice={itemNotice?.masterId === masterId ? itemNotice.text : null}
            pagination={items.page?.pagination ?? null}
            isLoading={items.isLoading}
            errorMessage={
              items.hasError ? "選択肢コード一覧の取得に失敗しました。" : null
            }
            onReload={reloadItems}
          >
            <StandardListCodeList
              standardListCodes={items.page?.rows ?? []}
              onEdit={openEditStandardListCodeDialog}
            />
          </CodeListPanel>
        </div>
      </div>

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

      {/* 選択肢コードの登録・編集Dialogを接続 */}
      <PermissionGate resource="masters">
        <StandardListCodeFormDialog
          open={standardListCodeDialogOpen}
          mode={standardListCodeDialogMode}
          selectedStandardCode={itemDialogParent}
          standardListCode={editingStandardListCode}
          isSubmitting={isSubmitting}
          errorMessage={standardListCodeSubmitError}
          conflict={
            itemConflict && (
              <StandardCodeConflict
                input={itemConflict.input}
                latest={{ ...itemConflict.latest }}
                onAccept={() => {
                  setEditingStandardListCode(itemConflict.latest);
                  setItemConflict(null);
                  setStandardListCodeSubmitError(null);
                }}
              />
            )
          }
          onOpenChange={(open) => {
            setStandardListCodeDialogOpen(open);

            if (!open) {
              setEditingStandardListCode(null);
              setItemConflict(null);
            }
          }}
          onSubmit={handleSubmitStandardListCode}
        />
      </PermissionGate>
    </>
  );
}

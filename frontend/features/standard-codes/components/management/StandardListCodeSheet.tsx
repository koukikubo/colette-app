"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { PermissionGate } from "@/features/staff-auth/components/session/PermissionGate";
import {
  createStandardListCode,
  fetchStandardListCode,
  fetchStandardListCodePage,
  updateStandardListCode,
} from "@/features/standard-codes/api/standard-code-api";
import { usePagedCodes } from "@/features/standard-codes/hooks/usePagedCodes";
import {
  DEFAULT_CODE_CONDITIONS,
  type CodeListConditions,
  type StandardCode,
  type StandardListCode,
  type StandardListCodeFormValues,
} from "@/features/standard-codes/types";
import { lastPageConditions } from "@/features/standard-codes/utils/code-list-conditions";
import { ApiClientError } from "@/lib/api/api-client";

import { StandardCodeConflict } from "../Dialog/StandardCodeConflict";
import { StandardListCodeFormDialog } from "../Dialog/StandardListCodeFormDialog";
import { CodeListPanel } from "./CodeListPanel";
import { standardCodeButtonId } from "./StandardCodeList";
import { StandardListCodeList } from "./StandardListCodeList";

type DialogMode = "create" | "edit";

type StandardListCodeSheetProps = {
  open: boolean;
  // 閉じる動きの間も内容を残すため、閉じた後も最後に選んだコードを渡す。
  standardCode: StandardCode | null;
  onClose: () => void;
  onUpdated: (message: string) => void;
};

/** 選んだ基本コードの選択肢を、画面の右側から表示する。 */
export function StandardListCodeSheet({
  open,
  standardCode,
  onClose,
  onUpdated,
}: StandardListCodeSheetProps) {
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        showCloseButton={false}
        className="gap-0 overflow-y-auto duration-300 data-[side=right]:w-full data-[side=right]:data-closed:slide-out-to-right-full! data-[side=right]:data-open:slide-in-from-right-full! data-[side=right]:sm:max-w-xl"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (standardCode)
            document
              .getElementById(standardCodeButtonId(standardCode.id))
              ?.focus();
        }}
      >
        {standardCode && (
          <StandardListCodePanel
            key={standardCode.id}
            standardCode={standardCode}
            onUpdated={onUpdated}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

// 開くたびに作り直されるため、検索条件や入力は次に持ち越さない。
function StandardListCodePanel({
  standardCode,
  onUpdated,
}: {
  standardCode: StandardCode;
  onUpdated: (message: string) => void;
}) {
  // 保存中に閉じて別のコードを開いた場合、遅れた完了で後の一覧を閉じない。
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const [conditions, setConditions] = useState(DEFAULT_CODE_CONDITIONS);
  const [notice, setNotice] = useState<string | null>(null);

  const loadItems = useCallback(
    async (next: CodeListConditions, signal: AbortSignal) => {
      const { data } = await fetchStandardListCodePage(
        standardCode.id,
        next,
        signal,
      );
      return { rows: data.standard_list_masters, pagination: data.pagination };
    },
    [standardCode.id],
  );
  const items = usePagedCodes(String(standardCode.id), conditions, loadItems);
  const reloadItems = items.reload;

  const showCreated = useCallback(
    async (created: StandardListCode) => {
      const next = await lastPageConditions(
        conditions,
        created.active,
        (page) => fetchStandardListCodePage(standardCode.id, page),
      );
      setNotice(`${created.display_code} ${created.label}を登録しました。`);
      setConditions(next);
      reloadItems();
    },
    [conditions, standardCode.id, reloadItems],
  );

  const [standardListCodeDialogOpen, setStandardListCodeDialogOpen] =
    useState(false);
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

  const openCreateStandardListCodeDialog = useCallback(() => {
    setEditingStandardListCode(null);
    setItemConflict(null);
    setStandardListCodeDialogMode("create");
    setStandardListCodeSubmitError(null);
    setStandardListCodeDialogOpen(true);
  }, []);

  const openEditStandardListCodeDialog = useCallback(
    (standardListCode: StandardListCode) => {
      setItemConflict(null);
      setEditingStandardListCode(standardListCode);
      setStandardListCodeDialogMode("edit");
      setStandardListCodeDialogOpen(true);
    },
    [],
  );

  const handleSubmitStandardListCode = useCallback(
    async (values: StandardListCodeFormValues) => {
      setStandardListCodeSubmitError(null);
      setIsSubmitting(true);

      try {
        if (standardListCodeDialogMode === "create") {
          const response = await createStandardListCode(
            standardCode.id,
            values,
          );
          await showCreated(response.data.standard_list_master);
        } else {
          if (!editingStandardListCode) return;
          if (editingStandardListCode.lock_version === undefined)
            throw new Error("版を再取得してください");

          await updateStandardListCode(
            standardCode.id,
            editingStandardListCode.id,
            { ...values, lock_version: editingStandardListCode.lock_version },
          );
          // 編集が終わったら一覧ごと閉じ、完了は基本コード側で知らせる。
          if (!mounted.current) return;
          onUpdated(
            `${editingStandardListCode.display_code} ${values.label}を更新しました。`,
          );
        }

        setStandardListCodeDialogOpen(false);
        setEditingStandardListCode(null);
      } catch (error) {
        if (error instanceof ApiClientError) {
          if (error.status === 409 && editingStandardListCode) {
            try {
              const response = await fetchStandardListCode(
                standardCode.id,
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
      standardCode,
      standardListCodeDialogMode,
      editingStandardListCode,
      onUpdated,
      showCreated,
    ],
  );

  return (
    <>
      <CodeListPanel
        className="rounded-none border-0 shadow-none ring-0"
        label="選択肢コード"
        header={
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <SheetTitle>選択肢コード</SheetTitle>
              <SheetDescription className="wrap-anywhere">
                {`${standardCode.name} に紐づく選択肢を管理します。`}
              </SheetDescription>
            </div>
            <div className="flex shrink-0 gap-2">
              <PermissionGate resource="masters">
                <Button size="sm" onClick={openCreateStandardListCodeDialog}>
                  <Plus className="mr-1 h-4 w-4" />
                  追加
                </Button>
              </PermissionGate>
              <SheetClose asChild>
                <Button size="sm" variant="outline">
                  閉じる
                </Button>
              </SheetClose>
            </div>
          </div>
        }
        conditions={conditions}
        onConditionsChange={(next) => {
          setNotice(null);
          setConditions(next);
        }}
        notice={notice}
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

      <PermissionGate resource="masters">
        <StandardListCodeFormDialog
          open={standardListCodeDialogOpen}
          mode={standardListCodeDialogMode}
          selectedStandardCode={standardCode}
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

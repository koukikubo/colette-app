"use client";

import { PermissionGate } from "@/features/staff-auth/components/session/PermissionGate";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";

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
  createStandardCode,
  createStandardListCode,
  fetchStandardCodes,
  fetchStandardCode,
  fetchStandardListCodes,
  updateStandardCode,
  updateStandardListCode,
} from "@/features/standard-codes/api/standard-code-api";

import type {
  StandardCode,
  StandardCodeFormValues,
  StandardCodeUsagePlace,
  StandardListCode,
  StandardListCodeFormValues,
} from "@/features/standard-codes/types";

import { StandardCodeList } from "@/features/standard-codes/components/management/StandardCodeList";
import { StandardListCodeList } from "@/features/standard-codes/components/management/StandardListCodeList";
import { StandardListCodeFormDialog } from "../Dialog/StandardListCodeFormDialog";
import { ApiClientError } from "@/lib/api/api-client";
import { StandardCodeFormDialog } from "../Dialog/StandardCodeFormDialog";
import { Button } from "@/components/ui/button";

import { StandardCodeConflict } from "../Dialog/StandardCodeConflict";

type ActiveFilter = "all" | "active" | "inactive";
type DialogMode = "create" | "edit";

const STANDARD_CODE_FETCH_ERROR_MESSAGE =
  "基本コード一覧の取得に失敗しました。";

const STANDARD_LIST_CODE_FETCH_ERROR_MESSAGE =
  "選択肢コード一覧の取得に失敗しました。";

function filterStandardCodes(
  standardCodes: StandardCode[],
  queryText: string,
  activeFilter: ActiveFilter,
) {
  const query = queryText.trim().toLowerCase();

  return standardCodes.filter((standardCode) => {
    const matchesQuery =
      query === "" ||
      standardCode.display_code.toLowerCase().includes(query) ||
      standardCode.name.toLowerCase().includes(query);

    const matchesActive =
      activeFilter === "all" ||
      (activeFilter === "active" && standardCode.active) ||
      (activeFilter === "inactive" && !standardCode.active);

    return matchesQuery && matchesActive;
  });
}

export function StandardCodeMasterPage() {
  const [codeConflict, setCodeConflict] = useState<{
    latest: StandardCode;
    input: StandardCodeFormValues;
  } | null>(null);
  const [itemConflict, setItemConflict] = useState<{
    latest: StandardListCode;
    input: StandardListCodeFormValues;
  } | null>(null);
  // 親選択と要求の世代を同時に照合し、古い成功・失敗・loadingを採用しない。
  const mounted = useRef(true);
  const selectedId = useRef<number | null>(null);
  const listRequest = useRef(0);
  const masterRequest = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      listRequest.current++;
      masterRequest.current++;
    };
  }, []);
  const [usagePlaces, setUsagePlaces] = useState<StandardCodeUsagePlace[]>([]);
  const [standardCodes, setStandardCodes] = useState<StandardCode[]>([]);
  const [standardListCodes, setStandardListCodes] = useState<
    StandardListCode[]
  >([]);

  const [selectedStandardCode, setSelectedStandardCode] =
    useState<StandardCode | null>(null);

  const [standardCodeQuery, setStandardCodeQuery] = useState("");
  const [standardListCodeQuery, setStandardListCodeQuery] = useState("");

  const [standardCodeActiveFilter, setStandardCodeActiveFilter] =
    useState<ActiveFilter>("all");
  const [standardListCodeActiveFilter, setStandardListCodeActiveFilter] =
    useState<ActiveFilter>("all");

  const [isLoadingStandardCodes, setIsLoadingStandardCodes] = useState(true);
  const [isLoadingStandardListCodes, setIsLoadingStandardListCodes] =
    useState(false);

  const [standardCodeError, setStandardCodeError] = useState<string | null>(
    null,
  );
  const [standardListCodeError, setStandardListCodeError] = useState<
    string | null
  >(null);

  const selectedStandardCodeId = selectedStandardCode?.id ?? null;

  // 変更点: 基本コードの登録・編集モーダル用state
  const [standardCodeDialogOpen, setStandardCodeDialogOpen] = useState(false);
  const [standardCodeDialogMode, setStandardCodeDialogMode] =
    useState<DialogMode>("create");

  // 変更点: 選択肢コードの登録・編集モーダル用state
  const [standardListCodeDialogOpen, setStandardListCodeDialogOpen] =
    useState(false);

  const [standardListCodeDialogMode, setStandardListCodeDialogMode] =
    useState<DialogMode>("create");

  const [editingStandardListCode, setEditingStandardListCode] =
    useState<StandardListCode | null>(null);

  const [editingStandardCode, setEditingStandardCode] =
    useState<StandardCode | null>(null);

  // 変更点: 登録・更新・無効化の送信中状態を共通管理
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [standardCodeSubmitError, setStandardCodeSubmitError] = useState<
    string | null
  >(null);

  const [standardListCodeSubmitError, setStandardListCodeSubmitError] =
    useState<string | null>(null);

  useEffect(() => {
    let ignored = false;

    async function loadInitialData() {
      try {
        const standardCodeResponse = await fetchStandardCodes();

        if (ignored) return;

        const codes = standardCodeResponse.data.standard_masters;
        const firstCode = codes[0] ?? null;

        let listCodes: StandardListCode[] = [];
        let listCodeError: string | null = null;

        if (firstCode) {
          try {
            const standardListCodeResponse = await fetchStandardListCodes(
              firstCode.id,
            );

            if (ignored) return;

            listCodes = standardListCodeResponse.data.standard_list_masters;
          } catch (error) {
            if (ignored) return;

            console.error(error);
            listCodeError = STANDARD_LIST_CODE_FETCH_ERROR_MESSAGE;
          }
        }

        setUsagePlaces(standardCodeResponse.data.usage_places ?? []);
        setStandardCodes(codes);
        selectedId.current = firstCode?.id ?? null;
        setSelectedStandardCode(firstCode);
        setStandardListCodes(listCodes);
        setStandardListCodeError(listCodeError);
      } catch (error) {
        if (ignored) return;

        console.error(error);
        setStandardCodeError(STANDARD_CODE_FETCH_ERROR_MESSAGE);
      } finally {
        if (ignored) return;

        setIsLoadingStandardCodes(false);
        setIsLoadingStandardListCodes(false);
      }
    }

    void loadInitialData();

    return () => {
      ignored = true;
    };
  }, []);

  const loadStandardListCodes = useCallback(
    async (standardMasterId: number) => {
      // 保存開始後に選択が変わった場合、現在の要求世代・loadingへ干渉しない。
      if (!mounted.current || selectedId.current !== standardMasterId) return;
      const revision = ++listRequest.current;
      const current = () =>
        mounted.current &&
        revision === listRequest.current &&
        selectedId.current === standardMasterId;
      try {
        const response = await fetchStandardListCodes(standardMasterId);
        if (!current()) return;
        setStandardListCodes(response.data.standard_list_masters);
        setStandardListCodeError(null);
      } catch (error) {
        if (!current()) return;
        console.error(error);
        setStandardListCodeError(STANDARD_LIST_CODE_FETCH_ERROR_MESSAGE);
      } finally {
        if (current()) setIsLoadingStandardListCodes(false);
      }
    },
    [],
  );

  const handleReloadStandardCodes = useCallback(async () => {
    const revision = ++masterRequest.current;
    const current = () => mounted.current && revision === masterRequest.current;
    setIsLoadingStandardCodes(true);
    setStandardCodeError(null);

    try {
      const response = await fetchStandardCodes();

      if (!current()) return;
      const codes = response.data.standard_masters;

      const nextSelectedStandardCode =
        codes.find((code) => code.id === selectedId.current) ??
        codes[0] ??
        null;

      setUsagePlaces(response.data.usage_places ?? []);
      setStandardCodes(codes);
      selectedId.current = nextSelectedStandardCode?.id ?? null;
      ++listRequest.current;
      setSelectedStandardCode(nextSelectedStandardCode);

      if (!nextSelectedStandardCode) {
        setStandardListCodes([]);
        setStandardListCodeError(null);
        setIsLoadingStandardListCodes(false);
        return;
      }

      setStandardListCodes([]);
      setStandardListCodeError(null);
      setIsLoadingStandardListCodes(true);

      await loadStandardListCodes(nextSelectedStandardCode.id);
    } catch (error) {
      if (!current()) return;
      console.error(error);
      setStandardCodeError(STANDARD_CODE_FETCH_ERROR_MESSAGE);
    } finally {
      if (current()) setIsLoadingStandardCodes(false);
    }
  }, [loadStandardListCodes]);

  const switchSelectedStandardCode = useCallback(
    (standardCode: StandardCode | null) => {
      selectedId.current = standardCode?.id ?? null;
      ++listRequest.current;
      setSelectedStandardCode(standardCode);
      setStandardListCodes([]);
      setStandardListCodeError(null);
      setStandardListCodeQuery("");

      if (!standardCode) {
        setIsLoadingStandardListCodes(false);
        return;
      }

      setIsLoadingStandardListCodes(true);

      void loadStandardListCodes(standardCode.id);
    },
    [loadStandardListCodes],
  );

  const syncSelectedStandardCodeWithFilter = useCallback(
    (nextQuery: string, nextActiveFilter: ActiveFilter) => {
      const nextFilteredStandardCodes = filterStandardCodes(
        standardCodes,
        nextQuery,
        nextActiveFilter,
      );

      const selectedCodeExistsInFilteredCodes =
        selectedStandardCodeId !== null &&
        nextFilteredStandardCodes.some(
          (standardCode) => standardCode.id === selectedStandardCodeId,
        );

      if (selectedCodeExistsInFilteredCodes) return;

      const nextSelectedStandardCode = nextFilteredStandardCodes[0] ?? null;

      switchSelectedStandardCode(nextSelectedStandardCode);
    },
    [standardCodes, selectedStandardCodeId, switchSelectedStandardCode],
  );

  const handleChangeStandardCodeQuery = useCallback(
    (value: string) => {
      setStandardCodeQuery(value);

      syncSelectedStandardCodeWithFilter(value, standardCodeActiveFilter);
    },
    [standardCodeActiveFilter, syncSelectedStandardCodeWithFilter],
  );

  const handleChangeStandardCodeActiveFilter = useCallback(
    (nextActiveFilter: ActiveFilter) => {
      setStandardCodeActiveFilter(nextActiveFilter);

      syncSelectedStandardCodeWithFilter(standardCodeQuery, nextActiveFilter);
    },
    [standardCodeQuery, syncSelectedStandardCodeWithFilter],
  );

  const handleSelectStandardCode = useCallback(
    (standardCode: StandardCode) => {
      if (standardCode.id === selectedStandardCodeId) return;

      switchSelectedStandardCode(standardCode);
    },
    [selectedStandardCodeId, switchSelectedStandardCode],
  );

  // 変更点: asyncに変更
  // 理由: 登録・編集・無効化後に再取得完了を待てるようにするため
  const handleReloadStandardListCodes = useCallback(async () => {
    const currentId = selectedId.current;
    if (!currentId || !mounted.current) return;
    setIsLoadingStandardListCodes(true);
    setStandardListCodeError(null);
    await loadStandardListCodes(currentId);
  }, [loadStandardListCodes]);

  // 変更点: ここから下にCRUD用handlerを移動
  // 理由: handleReloadStandardCodes / handleReloadStandardListCodes を参照するため、
  // 先に再取得関数を定義してからCRUD handlerを定義する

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

    setEditingStandardListCode(null);
    setItemConflict(null);
    setStandardListCodeDialogMode("create");
    setStandardListCodeSubmitError(null);
    setStandardListCodeDialogOpen(true);
  }, [selectedStandardCode]);

  const openEditStandardListCodeDialog = useCallback(
    (standardListCode: StandardListCode) => {
      setItemConflict(null);
      setEditingStandardListCode(standardListCode);
      setStandardListCodeDialogMode("edit");
      setStandardListCodeDialogOpen(true);
    },
    [],
  );

  const handleSubmitStandardCode = useCallback(
    async (values: StandardCodeFormValues) => {
      setStandardCodeSubmitError(null);
      setIsSubmitting(true);

      try {
        if (standardCodeDialogMode === "create") {
          await createStandardCode(values);
        } else {
          if (!editingStandardCode) return;

          if (editingStandardCode.lock_version === undefined)
            throw new Error("版を再取得してください");
          await updateStandardCode(editingStandardCode.id, {
            ...values,
            lock_version: editingStandardCode.lock_version,
          });
        }

        setStandardCodeDialogOpen(false);
        setEditingStandardCode(null);

        await handleReloadStandardCodes();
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
    [standardCodeDialogMode, editingStandardCode, handleReloadStandardCodes],
  );

  const handleSubmitStandardListCode = useCallback(
    async (values: StandardListCodeFormValues) => {
      if (!selectedStandardCode) return;

      setStandardListCodeSubmitError(null);
      setIsSubmitting(true);

      try {
        if (standardListCodeDialogMode === "create") {
          await createStandardListCode(selectedStandardCode.id, values);
        } else {
          if (!editingStandardListCode) return;
          if (editingStandardListCode.lock_version === undefined)
            throw new Error("版を再取得してください");

          await updateStandardListCode(
            selectedStandardCode.id,
            editingStandardListCode.id,
            { ...values, lock_version: editingStandardListCode.lock_version! },
          );
        }

        setStandardListCodeDialogOpen(false);
        setEditingStandardListCode(null);

        // 変更点: awaitを付ける
        // 理由: 保存後の再取得が終わってから送信中状態を解除するため
        await handleReloadStandardListCodes();
      } catch (error) {
        if (error instanceof ApiClientError) {
          if (error.status === 409 && editingStandardListCode) {
            try {
              const response = await fetchStandardListCodes(
                selectedStandardCode.id,
              );
              const latest = response.data.standard_list_masters.find(
                (item) => item.id === editingStandardListCode.id,
              );
              if (latest) setItemConflict({ latest, input: values });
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
      selectedStandardCode,
      standardListCodeDialogMode,
      editingStandardListCode,
      handleReloadStandardListCodes,
    ],
  );

  const filteredStandardCodes = useMemo(() => {
    return filterStandardCodes(
      standardCodes,
      standardCodeQuery,
      standardCodeActiveFilter,
    );
  }, [standardCodes, standardCodeQuery, standardCodeActiveFilter]);

  const filteredStandardListCodes = useMemo(() => {
    const query = standardListCodeQuery.trim().toLowerCase();

    return standardListCodes.filter((standardListCode) => {
      const matchesQuery =
        query === "" ||
        standardListCode.display_code.toLowerCase().includes(query) ||
        standardListCode.label.toLowerCase().includes(query);

      const matchesActive =
        standardListCodeActiveFilter === "all" ||
        (standardListCodeActiveFilter === "active" &&
          standardListCode.active) ||
        (standardListCodeActiveFilter === "inactive" &&
          !standardListCode.active);

      return matchesQuery && matchesActive;
    });
  }, [standardListCodes, standardListCodeQuery, standardListCodeActiveFilter]);

  return (
    // 変更点: Fragmentで囲む
    // 理由: 画面本体の外にDialogを並べて配置するため
    <>
      <div className="@container flex min-w-0 flex-1 flex-col gap-6 p-4 md:p-6">
        <div className="grid gap-4 grid-cols-1 @4xl:grid-cols-2">
          <Card data-page-guide="standard-base" className="min-h-160 min-w-0">
            <CardHeader className="gap-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <CardTitle>基本コード</CardTitle>
                  <CardDescription className="wrap-anywhere">
                    選択肢コードをまとめる親コードです。
                  </CardDescription>
                </div>

                {/* 変更点: 追加ボタンにonClickを接続 */}
                <PermissionGate resource="masters">
                  <Button size="sm" onClick={openCreateStandardCodeDialog}>
                    <Plus className="mr-1 h-4 w-4" />
                    追加
                  </Button>
                </PermissionGate>
              </div>

              <div className="space-y-2">
                <Input
                  value={standardCodeQuery}
                  onChange={(event) =>
                    handleChangeStandardCodeQuery(event.target.value)
                  }
                  placeholder="コード・名称で検索"
                />

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      standardCodeActiveFilter === "all" ? "default" : "outline"
                    }
                    onClick={() => setStandardCodeActiveFilter("all")}
                  >
                    すべて
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      standardCodeActiveFilter === "active"
                        ? "default"
                        : "outline"
                    }
                    onClick={() =>
                      handleChangeStandardCodeActiveFilter("active")
                    }
                  >
                    有効
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      standardCodeActiveFilter === "inactive"
                        ? "default"
                        : "outline"
                    }
                    onClick={() =>
                      handleChangeStandardCodeActiveFilter("inactive")
                    }
                  >
                    無効
                  </Button>
                </div>
              </div>
            </CardHeader>

            <Separator />

            <CardContent className="p-0">
              {isLoadingStandardCodes ? (
                <div className="space-y-3 p-4">
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                </div>
              ) : standardCodeError ? (
                <div className="space-y-3 p-4">
                  <p className="text-destructive text-sm">
                    {standardCodeError}
                  </p>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleReloadStandardCodes()}
                  >
                    <RefreshCw className="mr-1 h-4 w-4" />
                    再取得
                  </Button>
                </div>
              ) : (
                <StandardCodeList
                  standardCodes={filteredStandardCodes}
                  selectedStandardCode={selectedStandardCode}
                  onSelect={handleSelectStandardCode}
                  // 変更点: 編集ボタン用handlerを渡す
                  onEdit={openEditStandardCodeDialog}
                />
              )}
            </CardContent>
          </Card>

          <Card
            data-page-guide="standard-options"
            className="min-h-160 min-w-0"
          >
            <CardHeader className="gap-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <CardTitle>選択肢コード</CardTitle>
                  <CardDescription className="wrap-anywhere">
                    {selectedStandardCode
                      ? `${selectedStandardCode.name} に紐づく選択肢を管理します。`
                      : "一覧から基本コードを選択してください。"}
                  </CardDescription>
                </div>

                {/* 変更点: 選択肢コード追加ボタンにonClickを接続 */}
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
              </div>

              <div className="space-y-2">
                <Input
                  value={standardListCodeQuery}
                  onChange={(event) =>
                    setStandardListCodeQuery(event.target.value)
                  }
                  placeholder="コード・名称で検索"
                  disabled={!selectedStandardCode}
                />

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      standardListCodeActiveFilter === "all"
                        ? "default"
                        : "outline"
                    }
                    disabled={!selectedStandardCode}
                    onClick={() => setStandardListCodeActiveFilter("all")}
                  >
                    すべて
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      standardListCodeActiveFilter === "active"
                        ? "default"
                        : "outline"
                    }
                    disabled={!selectedStandardCode}
                    onClick={() => setStandardListCodeActiveFilter("active")}
                  >
                    有効
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={
                      standardListCodeActiveFilter === "inactive"
                        ? "default"
                        : "outline"
                    }
                    disabled={!selectedStandardCode}
                    onClick={() => setStandardListCodeActiveFilter("inactive")}
                  >
                    無効
                  </Button>
                </div>
              </div>
            </CardHeader>

            <Separator />

            <CardContent className="p-0">
              {!selectedStandardCode ? (
                <div className="flex min-h-90 items-center justify-center p-6">
                  <p className="text-muted-foreground text-sm">
                    基本コードを選択すると、紐づく選択肢コードが表示されます。
                  </p>
                </div>
              ) : isLoadingStandardListCodes ? (
                <div className="space-y-3 p-4">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : standardListCodeError ? (
                <div className="space-y-3 p-4">
                  <p className="text-destructive text-sm">
                    {standardListCodeError}
                  </p>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleReloadStandardListCodes()}
                  >
                    <RefreshCw className="mr-1 h-4 w-4" />
                    再取得
                  </Button>
                </div>
              ) : (
                <StandardListCodeList
                  standardListCodes={filteredStandardListCodes}
                  // 変更点: 編集ボタン用handlerを渡す
                  onEdit={openEditStandardListCodeDialog}
                />
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* 変更点: 基本コードの登録・編集Dialogを接続 */}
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

      {/* 変更点: 選択肢コードの登録・編集Dialogを接続 */}
      <PermissionGate resource="masters">
        <StandardListCodeFormDialog
          open={standardListCodeDialogOpen}
          mode={standardListCodeDialogMode}
          selectedStandardCode={selectedStandardCode}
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

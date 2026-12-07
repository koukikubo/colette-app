"use client";

import { type FormEvent, useState, useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiClientError } from "@/lib/api/api-client";

import { createCustomer, updateCustomer } from "../../api/customer-api";
import {
  buildCreateCustomerRequest,
  buildUpdateCustomerRequest,
  customerToFormValues,
  EMPTY_CUSTOMER_FORM_VALUES,
  type CustomerFormValues,
} from "../../customer-form";
import { useMutationDraftGuard } from "@/hooks/useMutationDraftGuard";
import type { CreateCustomerRequest, Customer } from "../../types";
import { CustomerForm } from "../form/CustomerForm";
import { CustomerFormConfirmDialog } from "./CustomerFormConfirmDialog";
import { CustomerVisibilitySection } from "../form/CustomerVisibilitySection";
import { CustomerVisibilityDialog } from "./CustomerVisibilityDialog";
import { useFieldErrors } from "@/hooks/useFieldErrors";
import { validateCustomerFormValues } from "../../utils/customer-form-validation";
import { fetchStandardCodes } from "@/features/standard-codes/api/standard-code-api";
import type { StandardListCode } from "@/features/standard-codes/types";

export type CustomerFormMode = "create" | "edit";

type CustomerFormDialogProps = {
  open: boolean;
  mode: CustomerFormMode;
  customer: Customer | null;
  allowVisibilityChange: boolean;
  onOpenChange: (open: boolean) => void;
  onCompleted: () => void | Promise<void>;
};

const FORM_ID = "customer-form";

function createInitialFormValues(
  mode: CustomerFormMode,
  customer: Customer | null,
): CustomerFormValues {
  if (mode === "edit" && customer) {
    return customerToFormValues(customer);
  }

  return {
    ...EMPTY_CUSTOMER_FORM_VALUES,
  };
}

export function CustomerFormDialog({
  open,
  mode,
  customer,
  onOpenChange,
  onCompleted,
  allowVisibilityChange,
}: CustomerFormDialogProps) {
  const [values, setValues] = useState<CustomerFormValues>(() =>
    createInitialFormValues(mode, customer),
  );
  const initialValues = useRef(values);
  // 入力値と同じ時点の識別子・版を保持する。背景GETでpropsだけ進んでも再基準化しない。
  const editSnapshot = useRef(
    customer ? { id: customer.id, lock_version: customer.lock_version } : null,
  );
  const hasUnsavedChanges =
    JSON.stringify(values) !== JSON.stringify(initialValues.current);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [customerRankOptions, setCustomerRankOptions] = useState<
    StandardListCode[]
  >([]);

  const [isCustomerRankLoading, setIsCustomerRankLoading] = useState(false);

  const [saved, setSaved] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const saving = useRef(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isEdit = mode === "edit";
  const [uncertain, setUncertain] = useState(false);
  // 結果不明なら入力とキーを固定し、別の登録操作へ置き換えない。
  const creation = useRef<{
    key: string;
    payload: CreateCustomerRequest;
  } | null>(null);
  const guard = useMutationDraftGuard(
    open && !saved && hasUnsavedChanges,
    open && !saved && (isSubmitting || uncertain),
    { dialog: true },
  );
  const { fieldErrors, setFieldErrors, clearFieldError, clearAllFieldErrors } =
    useFieldErrors();

  // 非表示確認画面の状態管理
  const [visibilityDialogOpen, setVisibilityDialogOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    const controller = new AbortController();

    async function loadCustomerRankOptions() {
      setIsCustomerRankLoading(true);

      try {
        const response = await fetchStandardCodes(controller.signal, [
          "customer_rank",
        ]);

        const customerRankMaster = response.data.standard_masters.find(
          (standardMaster) => standardMaster.system_key === "customer_rank",
        );

        const currentCustomerRankId = customer?.customer_rank_id ?? null;

        const selectableOptions =
          customerRankMaster?.items?.filter(
            (option) => option.active || option.id === currentCustomerRankId,
          ) ?? [];

        setCustomerRankOptions(selectableOptions);
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }

        console.error("顧客ランクの取得に失敗しました。", error);

        setErrors(["顧客ランクの選択肢を取得できませんでした。"]);
      } finally {
        if (!controller.signal.aborted) {
          setIsCustomerRankLoading(false);
        }
      }
    }

    void loadCustomerRankOptions();

    return () => {
      controller.abort();
    };
  }, [open, customer?.customer_rank_id]);

  function handleRequestConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors([]);
    clearAllFieldErrors();

    const validationErrors = validateCustomerFormValues(values);

    // 入力エラーがある場合は、確認ダイアログを開かずフォーム上に表示する。
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setErrors(["赤字で表示された項目を修正してください。"]);
      return;
    }

    setConfirmOpen(true);
  }

  async function handleConfirm() {
    if (saving.current || saved) return;
    if (isEdit && !editSnapshot.current) {
      setErrors(["編集対象の顧客情報を取得できませんでした。"]);
      setConfirmOpen(false);
      return;
    }

    saving.current = true;
    setIsSubmitting(true);
    setErrors([]);

    try {
      if (isEdit && editSnapshot.current) {
        await updateCustomer(
          editSnapshot.current.id,
          buildUpdateCustomerRequest(values, editSnapshot.current.lock_version),
        );
      } else {
        const operation =
          uncertain && creation.current
            ? creation.current
            : {
                key: creation.current?.key ?? crypto.randomUUID(),
                payload: buildCreateCustomerRequest(values),
              };
        creation.current = operation;
        const result = await createCustomer(operation.payload, operation.key);
        if (!result?.data?.customer?.id)
          throw new Error("登録結果を確認できません");
        creation.current = null;
        setUncertain(false);
      }

      // 保存の確定と、表示更新の失敗を別の状態として扱う。
      guard.release();
      setSaved(true);
      setConfirmOpen(false);
      await refreshAfterSave();
    } catch (error) {
      setConfirmOpen(false);

      if (
        !isEdit &&
        !(
          error instanceof ApiClientError &&
          error.status === 422 &&
          !Array.isArray(error.errors) &&
          Object.keys(error.errors).length > 0
        ) &&
        (uncertain ||
          !(error instanceof ApiClientError) ||
          ![400, 403, 422].includes(error.status))
      ) {
        setUncertain(true);
        setErrors([
          "登録結果を確認できません。同じ内容で再試行してください。入力と送信キーは保持しています。",
        ]);
      } else if (error instanceof ApiClientError) {
        // 同一キー再送の項目エラーは未保存が確定。キーは保持し、修正を許可する。
        setUncertain(false);
        if (error.status !== 422) creation.current = null;
        if (error.status === 422 && !Array.isArray(error.errors)) {
          setFieldErrors(error.errors);
          setErrors([error.message]);
        } else {
          setErrors(
            error.errorMessages.length > 0
              ? error.errorMessages
              : [error.message],
          );
        }
      } else {
        setErrors([
          isEdit
            ? "顧客情報の更新中に予期しないエラーが発生しました。"
            : "顧客の登録中に予期しないエラーが発生しました。",
        ]);
      }
    } finally {
      saving.current = false;
      setIsSubmitting(false);
    }
  }

  async function refreshAfterSave() {
    setIsSubmitting(true);
    setRefreshFailed(false);
    try {
      await onCompleted();
      setSaved(false);
      onOpenChange(false);
    } catch {
      setRefreshFailed(true);
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleDialogOpenChange(nextOpen: boolean) {
    if (isSubmitting || uncertain) return;

    if (!nextOpen && hasUnsavedChanges) {
      setDiscardOpen(true);
      return;
    }
    onOpenChange(nextOpen);
  }

  async function handleVisibilityCompleted() {
    setVisibilityDialogOpen(false);
    // 非表示・復帰の保存は成功済み。GET失敗で同じ更新を再送させない。
    setSaved(true);
    await refreshAfterSave();
  }

  const selectedCustomerRank = customerRankOptions.find(
    (option) => option.id === values.customerRankId,
  );

  const selectedCustomerRankLabel = selectedCustomerRank
    ? `${selectedCustomerRank.label}${
        selectedCustomerRank.active ? "" : "（無効・現在設定中）"
      }`
    : null;

  if (saved)
    return (
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !isSubmitting) {
            setSaved(false);
            onOpenChange(false);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>顧客情報は保存済みです</DialogTitle>
            <DialogDescription>登録し直す必要はありません。</DialogDescription>
          </DialogHeader>
          {refreshFailed && (
            <p role="alert">
              保存は完了しましたが、表示を更新できませんでした。
            </p>
          )}
          <Button
            disabled={isSubmitting || uncertain}
            onClick={() => void refreshAfterSave()}
          >
            表示を再取得
          </Button>
          <Button
            variant="outline"
            disabled={isSubmitting || uncertain}
            onClick={() => {
              setSaved(false);
              onOpenChange(false);
            }}
          >
            閉じる
          </Button>
        </DialogContent>
      </Dialog>
    );

  return (
    <>
      <Dialog open={open} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {isEdit ? "顧客情報を編集" : "顧客を登録"}
            </DialogTitle>

            <DialogDescription>
              {isEdit
                ? "登録されている顧客情報を変更します。"
                : "新しい顧客情報を入力します。"}
            </DialogDescription>
          </DialogHeader>

          {guard.message && <p role="status">{guard.message}</p>}
          <CustomerForm
            formId={FORM_ID}
            values={values}
            customerRankOptions={customerRankOptions}
            isCustomerRankLoading={isCustomerRankLoading}
            errors={errors}
            fieldErrors={fieldErrors}
            disabled={isSubmitting || uncertain}
            onChange={setValues}
            onClearFieldError={clearFieldError}
            onSubmit={handleRequestConfirm}
          />

          {isEdit && customer && (
            <CustomerVisibilitySection
              customer={customer}
              allowVisibilityChange={allowVisibilityChange}
              disabled={isSubmitting || uncertain}
              onRequestChange={() => setVisibilityDialogOpen(true)}
            />
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting || uncertain}
              onClick={() => handleDialogOpenChange(false)}
            >
              キャンセル
            </Button>

            {uncertain && (
              <Button
                type="button"
                disabled={isSubmitting}
                onClick={() => void handleConfirm()}
              >
                同じ内容で再試行
              </Button>
            )}
            <Button
              type="submit"
              form={FORM_ID}
              disabled={isSubmitting || uncertain}
            >
              {isEdit ? "更新内容を確認" : "登録内容を確認"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>入力内容を破棄しますか？</AlertDialogTitle>
            <AlertDialogDescription>
              変更内容はまだ保存されていません。破棄すると元に戻せません。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>編集を続ける</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setDiscardOpen(false);
                onOpenChange(false);
              }}
            >
              入力内容を破棄する
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <CustomerFormConfirmDialog
        open={confirmOpen}
        mode={mode}
        values={values}
        customerRankLabel={selectedCustomerRankLabel}
        isSubmitting={isSubmitting}
        onOpenChange={setConfirmOpen}
        onConfirm={() => {
          void handleConfirm();
        }}
      />

      {customer && (
        <CustomerVisibilityDialog
          open={visibilityDialogOpen}
          customer={customer}
          onOpenChange={setVisibilityDialogOpen}
          onCompleted={handleVisibilityCompleted}
          onError={setErrors}
        />
      )}
    </>
  );
}

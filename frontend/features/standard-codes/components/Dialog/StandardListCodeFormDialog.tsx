"use client";

import { useState, type ReactNode, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

import type {
  StandardCode,
  StandardListCode,
  StandardListCodeFormValues,
} from "@/features/standard-codes/types";
import { ConfirmStandardListCodeSaveDialog } from "@/features/standard-codes/components/Dialog/ConfirmStandardListCodeSaveDialog";

type DialogMode = "create" | "edit";

type StandardListCodeFormDialogProps = {
  open: boolean;
  mode: DialogMode;
  selectedStandardCode: StandardCode | null;
  standardListCode?: StandardListCode | null;
  isSubmitting?: boolean;
  errorMessage: string | null;
  conflict?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: StandardListCodeFormValues) => void | Promise<void>;
};

type StandardListCodeFormContentProps = {
  mode: DialogMode;
  selectedStandardCode: StandardCode | null;
  standardListCode?: StandardListCode | null;
  errorMessage: string | null;
  conflict?: ReactNode;
  isSubmitting: boolean;
  onSubmit: (values: StandardListCodeFormValues) => void | Promise<void>;
};

function normalizeNullableText(value: string | null) {
  const trimmedValue = value?.trim() ?? "";

  return trimmedValue === "" ? null : trimmedValue;
}

function buildInitialValues(
  mode: DialogMode,
  standardListCode?: StandardListCode | null,
): StandardListCodeFormValues {
  if (mode === "edit" && standardListCode) {
    return {
      label: standardListCode.label,
      description: standardListCode.description,
      active: standardListCode.active,
    };
  }

  return {
    label: "",
    description: null,
    active: true,
  };
}

function StandardListCodeFormContent({
  mode,
  selectedStandardCode,
  standardListCode,
  isSubmitting,
  onSubmit,
  errorMessage,
  conflict,
}: StandardListCodeFormContentProps) {
  const [values, setValues] = useState<StandardListCodeFormValues>(() =>
    buildInitialValues(mode, standardListCode),
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingValues, setPendingValues] =
    useState<StandardListCodeFormValues | null>(null);
  const isEditMode = mode === "edit";

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setPendingValues({
      label: values.label.trim(),
      description: normalizeNullableText(values.description),
      active: values.active,
    });
    setConfirmOpen(true);
  }

  async function handleConfirmSubmit() {
    if (!pendingValues) return;

    await onSubmit(pendingValues);

    setConfirmOpen(false);
    setPendingValues(null);
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-5">
        <DialogHeader>
          <DialogTitle>
            {isEditMode ? "選択肢コードを編集" : "選択肢コードを追加"}
          </DialogTitle>
          <DialogDescription>
            {selectedStandardCode
              ? `${selectedStandardCode.name} に紐づく選択肢コードを管理します。`
              : "基本コードを選択してください。"}
          </DialogDescription>
        </DialogHeader>

        {errorMessage && (
          <p className="text-destructive text-sm" role="alert">
            {errorMessage}
          </p>
        )}

        {conflict}
        <div className="space-y-4">
          <div className="rounded-lg border bg-muted/30 p-3">
            <p className="text-muted-foreground text-xs">対象の基本コード</p>
            <p className="text-sm font-medium">
              {selectedStandardCode ? selectedStandardCode.name : "未選択"}
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="standard-list-code-label">表示名</Label>
            <Input
              id="standard-list-code-label"
              value={values.label}
              disabled={isSubmitting || !!conflict}
              placeholder="例: 予約済"
              onChange={(event) =>
                setValues((current) => ({
                  ...current,
                  label: event.target.value,
                }))
              }
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="standard-list-code-description">説明</Label>
            <Textarea
              id="standard-list-code-description"
              value={values.description ?? ""}
              disabled={isSubmitting || !!conflict}
              placeholder="例: 予約が確定している状態です。"
              onChange={(event) =>
                setValues((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border p-3">
            <div className="space-y-1">
              <Label htmlFor="standard-list-code-active">有効</Label>
              <p className="text-muted-foreground text-xs">
                無効にすると、新規登録時の選択肢として使わない想定です。
              </p>
            </div>

            <Switch
              id="standard-list-code-active"
              checked={values.active}
              disabled={isSubmitting || !!conflict}
              onCheckedChange={(checked) =>
                setValues((current) => ({
                  ...current,
                  active: checked,
                }))
              }
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            type="submit"
            disabled={isSubmitting || !!conflict || !selectedStandardCode}
          >
            {isSubmitting ? "保存中..." : isEditMode ? "更新" : "登録"}
          </Button>
        </DialogFooter>
      </form>

      <ConfirmStandardListCodeSaveDialog
        open={confirmOpen}
        mode={mode}
        standardListCode={standardListCode}
        pendingValues={pendingValues}
        isSubmitting={isSubmitting}
        onOpenChange={(open) => {
          setConfirmOpen(open);

          if (!open) {
            setPendingValues(null);
          }
        }}
        onConfirm={handleConfirmSubmit}
      />
    </>
  );
}

export function StandardListCodeFormDialog({
  open,
  mode,
  selectedStandardCode,
  standardListCode,
  isSubmitting = false,
  errorMessage,
  conflict,
  onOpenChange,
  onSubmit,
}: StandardListCodeFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <DialogContent className="sm:max-w-xl">
          <StandardListCodeFormContent
            key={`${mode}-${standardListCode?.id ?? "new"}-${
              selectedStandardCode?.id ?? "none"
            }`}
            mode={mode}
            selectedStandardCode={selectedStandardCode}
            standardListCode={standardListCode}
            errorMessage={errorMessage}
            conflict={conflict}
            isSubmitting={isSubmitting}
            onSubmit={onSubmit}
          />
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

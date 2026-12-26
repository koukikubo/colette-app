"use client";
import { useMutationDraftGuard } from "@/hooks/useMutationDraftGuard";

// ページと編集ダイアログで履歴所有者を共有し、Backを二重処理しない。
export function useCustomerDetailDraftGuard(isDirty: boolean) {
  useMutationDraftGuard(isDirty, false);
}

"use client";
import { createContext, useContext, useEffect } from "react";
import { useMutationDraftGuard } from "@/hooks/useMutationDraftGuard";

type Guard = ReturnType<typeof useMutationDraftGuard>;
export const ReservationModalDirtyContext = createContext<
  ((guard: Guard | null) => void) | null
>(null);

// 入力を持つフォームが唯一の履歴所有者。モーダルは同じガードへ閉鎖を委譲する。
// 通常ページでも同じフックでリンク・Back・再読み込みを保護する。
export function useReservationModalDirty(dirty: boolean, pending = false) {
  const notify = useContext(ReservationModalDirtyContext);
  const guard = useMutationDraftGuard(dirty, pending, {
    cleanupWhenSettled: true,
    cleanupBeforeNavigation: true,
  });
  useEffect(() => {
    notify?.(guard);
    return () => notify?.(null);
  }, [guard, notify]);
  return guard;
}

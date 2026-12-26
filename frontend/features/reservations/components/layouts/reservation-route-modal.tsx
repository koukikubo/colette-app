"use client";

import { useCallback, useRef } from "react";
import { HelpButton } from "@/features/help/components/HelpButton";
import { ReservationModalDirtyContext } from "./reservation-modal-dirty-context";
import type { useMutationDraftGuard } from "@/hooks/useMutationDraftGuard";
import { useRouter } from "next/navigation";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type ReservationRouteModalProps = {
  title: string;
  description?: string;
  children: React.ReactNode;
};

export function ReservationRouteModal({
  title,
  description,
  children,
}: ReservationRouteModalProps) {
  const router = useRouter();
  const heading = useRef<HTMLHeadingElement>(null);
  const guard = useRef<ReturnType<typeof useMutationDraftGuard> | null>(null);
  const notify = useCallback(
    (value: ReturnType<typeof useMutationDraftGuard> | null) => {
      guard.current = value;
    },
    [],
  );

  const close = () => {
    router.back();
    window.dispatchEvent(new Event("colette:reservations-changed"));
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      if (!guard.current) {
        close();
        return;
      }
      if (guard.current.allowDiscard()) guard.current.release(close);
    }
  };

  return (
    <Dialog open onOpenChange={handleOpenChange}>
      <DialogContent
        data-help-host="reservation"
        onOpenAutoFocus={(event) => {
          // 補助ヘルプのTooltipを自動で開かず、予約画面の見出しから案内する。
          event.preventDefault();
          heading.current?.focus();
        }}
        className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"
        onPointerDownOutside={(event) => {
          event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          event.preventDefault();
          handleOpenChange(false);
        }}
      >
        <DialogHeader>
          <div className="flex items-center justify-between gap-3 pr-6">
            <DialogTitle ref={heading} tabIndex={-1}>
              {title}
            </DialogTitle>
            <HelpButton />
          </div>

          <DialogDescription>
            {description ?? "予約内容を確認し、必要な項目を入力してください。"}
          </DialogDescription>
        </DialogHeader>

        <ReservationModalDirtyContext.Provider value={notify}>
          {children}
        </ReservationModalDirtyContext.Provider>
      </DialogContent>
    </Dialog>
  );
}

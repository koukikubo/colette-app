"use client";

import { useEffect, useState } from "react";
import { fetchCanceledReservations } from "../../../api/reservation_api";
import { Button } from "@/components/ui/button";

import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { CanceledReservationList } from "@/features/reservations/components/layouts/displays/CanceledReservationList";
import type { Reservation } from "@/features/reservations/types";
import { ChevronRightIcon } from "lucide-react";

type CanceledReservationDrawerProps = {
  targetDate: string;
  count: number;
  onReservationStatusChanged?: () => void;
};

export function CanceledReservationDrawer({
  targetDate,
  count,
  onReservationStatusChanged,
}: CanceledReservationDrawerProps) {
  const [open, setOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const key = `${targetDate}:${revision}`;
  const [loaded, setLoaded] = useState<{
    key: string;
    reservations: Reservation[];
    error: string;
  } | null>(null);
  const loading = loaded?.key !== key;
  const error = loading ? "" : (loaded?.error ?? "");
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetchCanceledReservations(targetDate, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted)
          setLoaded({
            key,
            reservations: response.data.reservations,
            error: "",
          });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setLoaded({
            key,
            reservations: [],
            error: "キャンセル済み予約を取得できませんでした。",
          });
      });
    return () => controller.abort();
  }, [open, targetDate, key]);
  return (
    <Drawer
      direction="right"
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // 開くたびに新しいキーで読み、前回の本文を一瞬表示することも避ける。
        if (next) setRevision((value) => value + 1);
      }}
    >
      <DrawerTrigger asChild>
        <button
          data-page-guide="reservation-canceled"
          type="button"
          aria-label={`キャンセル済み予約${count}件を表示`}
          className="text-left text-2xl font-semibold focus-visible:outline-none after:absolute after:inset-0 after:content-['']"
        >
          {count}件
          <ChevronRightIcon
            className="pointer-events-none absolute right-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </button>
      </DrawerTrigger>

      {/* 閉じたPortalも破棄し、復元後に背景の操作とフォーカスを確実に戻す。 */}
      {open && (
        <DrawerContent className="h-full w-full sm:max-w-md">
          <DrawerHeader className="sr-only">
            <DrawerTitle>キャンセル済み予約</DrawerTitle>
            <DrawerDescription>
              キャンセルした予約の確認と復元ができます。
            </DrawerDescription>
          </DrawerHeader>

          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {loading ? (
              <p role="status">キャンセル済み予約を取得しています。</p>
            ) : error ? (
              <div role="alert">
                <p>{error}</p>
                <Button onClick={() => setRevision((value) => value + 1)}>
                  再取得
                </Button>
              </div>
            ) : loaded?.key === key ? (
              <CanceledReservationList
                reservations={loaded.reservations}
                onReservationStatusChanged={() => {
                  setOpen(false);
                  onReservationStatusChanged?.();
                }}
              />
            ) : null}
          </div>
        </DrawerContent>
      )}
    </Drawer>
  );
}

"use client";

import { Button } from "@/components/ui/button";
import { useEffect, useMemo, useState } from "react";

import { ApiClientError } from "@/lib/api/api-client";
import { Reservation } from "@/features/reservations/types";
import { fetchReservations } from "@/features/reservations/api/reservation_api";
import { fetchRestaurantMasters } from "@/features/restaurant-masters/api/restaurant-masters-api";
import { RestaurantMaster } from "@/features/restaurant-masters/types";
import {
  buildReservationTableRows,
  findUnassignedReservations,
} from "@/features/reservations/utils/reservation-table-rows";
import { ReservationTimeline } from "./ReservationTimeline";
import { UnassignedReservationList } from "./UnassignedReservationList";
import { useCurrentTime } from "@/features/reservations/hooks/useCurrentTime";
import { PendingCheckoutList } from "./PendingCheckoutList";
import { CanceledReservationDrawer } from "./CanceledReservationDrawer";

type ReservationListPageProps = {
  targetDate: string;
};

export function ReservationListPage({ targetDate }: ReservationListPageProps) {
  const currentTime = useCurrentTime();
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [canceledCount, setCanceledCount] = useState(0);
  const [mastersReload, setMastersReload] = useState(0);
  const [mastersResult, setMastersResult] = useState<{
    revision: number;
    masters: RestaurantMaster[];
    ready: boolean;
    error: string;
  }>({ revision: -1, masters: [], ready: false, error: "" });
  const restaurantMasters = mastersResult.masters;
  const mastersLoading = mastersResult.revision !== mastersReload;
  const mastersError = mastersLoading ? "" : mastersResult.error;

  const [isLoading, setIsLoading] = useState(true);
  const [loadedDate, setLoadedDate] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const refresh = () => setReloadKey((value) => value + 1);
    window.addEventListener("colette:reservations-changed", refresh);
    return () =>
      window.removeEventListener("colette:reservations-changed", refresh);
  }, []);

  useEffect(() => {
    // 席マスタは日付に依存しない。画面内で保持し、明示更新時に読み直す。
    const controller = new AbortController();
    fetchRestaurantMasters(controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) {
          setMastersResult({
            revision: mastersReload,
            masters: response.data.restaurant_masters,
            ready: true,
            error: "",
          });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setMastersResult((previous) => ({
            ...previous,
            revision: mastersReload,
            error:
              "席情報を取得できませんでした。予約一覧を更新して再試行してください。",
          }));
      });
    return () => controller.abort();
  }, [mastersReload]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadReservationData() {
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const reservationsResponse = await fetchReservations(
          {
            date: targetDate,
            state: "active",
            view: "timeline",
          },
          controller.signal,
        );

        if (controller.signal.aborted) return;
        setLoadedDate(targetDate);
        setReservations(reservationsResponse.data.reservations);
        setCanceledCount(
          reservationsResponse.data.summary?.canceled_count ?? 0,
        );
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }

        if (error instanceof ApiClientError) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage("予約一覧の取得中に予期しないエラーが発生しました。");
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    void loadReservationData();

    return () => {
      controller.abort();
    };
  }, [targetDate, reloadKey]);

  const tableRows = useMemo(
    () => buildReservationTableRows(restaurantMasters, reservations),
    [restaurantMasters, reservations],
  );

  const unassignedReservations = useMemo(
    () => findUnassignedReservations(reservations),
    [reservations],
  );

  // 表示日の予約件数を集計する。
  const reservationCount = reservations.length;

  // 表示日の来店予定人数を集計する。
  // 初期値を0にすることで、予約がない日も0名として扱える。
  const totalGuestCount = reservations.reduce(
    (total, reservation) => total + reservation.guest_count,
    0,
  );

  // 実テーブルがまだ割り当てられていない予約件数を集計する。
  const unassignedReservationCount = unassignedReservations.length;

  if (loadedDate !== targetDate && (isLoading || !errorMessage)) {
    return (
      <div className="space-y-4">
        {/* 日付切替中も同じ位置に置き、未確認の保存結果と再送キーを保持する。 */}
        <PendingCheckoutList targetDate={targetDate} />
        <p className="text-muted-foreground text-sm">
          予約状況を読み込んでいます...
        </p>
      </div>
    );
  }

  if (errorMessage && loadedDate !== targetDate) {
    return (
      <div className="space-y-4">
        <PendingCheckoutList targetDate={targetDate} />
        <div
          role="alert"
          className="border-destructive/40 bg-destructive/10 text-destructive rounded-md border p-4 text-sm"
        >
          {errorMessage}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PendingCheckoutList targetDate={targetDate} />
      <p className="text-sm text-muted-foreground">
        空き枠を選ぶと、日付・開始時間・席を入力した予約フォームを開きます。最新の空き状況は保存時に確認します。
      </p>
      <Button
        type="button"
        variant="outline"
        disabled={isLoading}
        onClick={() => {
          setReloadKey((value) => value + 1);
          setMastersReload((value) => value + 1);
        }}
      >
        予約一覧を更新
      </Button>
      {isLoading && (
        <p role="status" className="text-sm">
          予約状況を更新しています。
        </p>
      )}
      {errorMessage && (
        <p role="alert" className="text-sm text-destructive">
          更新できませんでした。表示は前回取得した内容です。{errorMessage}
        </p>
      )}
      <section
        aria-labelledby="reservation-summary-heading"
        data-page-guide="reservation-summary"
      >
        <h2 id="reservation-summary-heading" className="sr-only">
          表示日の予約サマリー
        </h2>

        <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-lg border bg-card p-4">
            <dt className="text-sm text-muted-foreground">予約件数</dt>
            <dd className="mt-1 text-2xl font-semibold">
              {reservationCount}件
            </dd>
          </div>

          <div className="rounded-lg border bg-card p-4">
            <dt className="text-sm text-muted-foreground">来店予定人数</dt>
            <dd className="mt-1 text-2xl font-semibold">{totalGuestCount}名</dd>
          </div>

          <div className="rounded-lg border bg-card p-4">
            <dt className="text-sm text-muted-foreground">席未割当</dt>
            <dd className="mt-1 text-2xl font-semibold">
              {unassignedReservationCount}件
            </dd>
          </div>

          <div
            className="
            group relative rounded-lg border bg-card p-4 pr-12
            transition-[transform,box-shadow,background-color,border-color]
            hover:-translate-y-0.5 hover:border-foreground/20
            hover:bg-accent/40 hover:shadow-sm
            active:translate-y-0 active:shadow-none
            focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2
            "
          >
            <dt className="text-sm text-muted-foreground">キャンセル済み</dt>

            <dd className="mt-1">
              <CanceledReservationDrawer
                targetDate={targetDate}
                count={canceledCount}
                onReservationStatusChanged={() => {
                  setReloadKey((current) => current + 1);
                }}
              />
            </dd>
          </div>
        </dl>
      </section>

      <UnassignedReservationList reservations={unassignedReservations} />

      {mastersLoading && <p role="status">席情報を取得しています。</p>}
      {mastersError && <p role="alert">{mastersError}</p>}
      {mastersResult.ready && (
        <ReservationTimeline
          tableRows={tableRows}
          targetDate={targetDate}
          currentTime={currentTime}
          onReservationStatusChanged={() => {
            setReloadKey((current) => current + 1);
          }}
        />
      )}
    </div>
  );
}

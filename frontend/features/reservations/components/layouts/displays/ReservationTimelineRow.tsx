import Link from "next/link";
import { useContext } from "react";
import { ReservationTimelineTime } from "./ReservationTimelineClock";
import { PermissionGate } from "@/features/staff-auth/components/session/PermissionGate";
import type { Reservation } from "@/features/reservations/types";

import { ReservationBlock } from "./ReservationBlock";
import {
  getReservationTimelineState,
  getReservationProgressPercentage,
  findNextReservationWarning,
  findNextScheduledReservation,
} from "@/features/reservations/utils/reservation-timeline-state";
import type { ReservationTimelineState } from "@/features/reservations/utils/reservation-timeline-state";

type ReservationTimelineRowProps = {
  // 行の左側に表示する名称。
  label: string;
  restaurantMasterId?: number;
  //席コードや定員などの補足情報。
  description?: string;
  // この行へ表示する予約一覧。
  reservations: Reservation[];
  // 現在表示している予約日。
  targetDate: string;
  // タイムラインの表示開始時刻を分で表す。例：10:00 → 600
  timelineStartMinutes: number;
  // タイムラインの表示終了時刻を分で表す。
  timelineEndMinutes: number;
  // タイムライン上部の時間目盛りを表示する。
  hourLabels: number[];
  currentTime?: Date;
  onReservationStatusChanged?: () => void;
};

// 担当する処理：席名と補足情報の表示・予約開始時刻から左位置を計算・予約時間から横幅を計算・計算結果をReservationBlockへ渡す
export function ReservationTimelineRow({
  label,
  restaurantMasterId,
  description,
  reservations,
  targetDate,
  timelineStartMinutes,
  timelineEndMinutes,
  hourLabels,
  currentTime,
  onReservationStatusChanged,
}: ReservationTimelineRowProps) {
  const timelineDurationMinutes = timelineEndMinutes - timelineStartMinutes;

  if (timelineDurationMinutes <= 0) {
    throw new Error("タイムライン終了時刻は開始時刻より後に設定してください。");
  }

  return (
    <section className="grid min-w-max grid-cols-[180px_1fr] border-b">
      {/* 席情報を表示する左側の固定領域 */}
      <div className="bg-background sticky left-0 z-20 flex min-h-20 flex-col justify-center border-r px-4 py-3">
        <p className="font-medium">{label}</p>

        {description ? (
          <p className="text-muted-foreground mt-1 text-xs">{description}</p>
        ) : null}
      </div>

      {/*ReservationBlockはabsoluteで配置するため、 このdivをposition: relativeの基準にする。*/}
      <div className="relative min-h-20">
        {hourLabels.map((hour) => {
          const timelineDurationMinutes =
            timelineEndMinutes - timelineStartMinutes;

          const leftPercentage =
            ((hour - timelineStartMinutes) / timelineDurationMinutes) * 100;

          const isFullHour = hour % 60 === 0;

          return (
            <div
              key={hour}
              aria-hidden="true"
              className={[
                "pointer-events-none absolute inset-y-0 border-l",
                isFullHour ? "border-border" : "border-border/30",
              ].join(" ")}
              style={{
                left: `${leftPercentage}%`,
              }}
            />
          );
        })}

        {restaurantMasterId && (
          <PermissionGate resource="reservations">
            <div className="absolute inset-0" aria-label={`${label}の空き枠`}>
              {hourLabels
                .filter((minutes) => minutes <= 21 * 60)
                .map((minutes) => {
                  const hour = String(Math.floor(minutes / 60)).padStart(
                    2,
                    "0",
                  );
                  const minute = String(minutes % 60).padStart(2, "0");
                  const time = `${hour}:${minute}`;
                  const start = new Date(
                    `${targetDate}T${time}:00+09:00`,
                  ).getTime();
                  const occupied = reservations.some(
                    (reservation) =>
                      !reservation.canceled_at &&
                      new Date(reservation.starts_at).getTime() <
                        start + 15 * 60_000 &&
                      new Date(reservation.ends_at).getTime() > start,
                  );
                  if (occupied) return null;
                  return (
                    <Link
                      key={minutes}
                      scroll={false}
                      href={`/reservations/new?date=${targetDate}&time=${time}&table_id=${restaurantMasterId}`}
                      aria-label={`${label} ${targetDate} ${time}から予約を登録`}
                      title={`${time}から予約を登録`}
                      className="group/slot absolute inset-y-0 flex items-center justify-center bg-card/70 text-xs text-primary transition-colors hover:bg-primary/15 focus-visible:bg-primary/15"
                      style={{
                        left: `${((minutes - timelineStartMinutes) / timelineDurationMinutes) * 100}%`,
                        width: `${(15 / timelineDurationMinutes) * 100}%`,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="opacity-0 group-hover/slot:opacity-100 group-focus-visible/slot:opacity-100"
                      >
                        +
                      </span>
                    </Link>
                  );
                })}
            </div>
          </PermissionGate>
        )}

        <TimelineBookings
          reservations={reservations}
          targetDate={targetDate}
          currentTime={currentTime}
          timelineStartMinutes={timelineStartMinutes}
          timelineEndMinutes={timelineEndMinutes}
          onReservationStatusChanged={onReservationStatusChanged}
        />

        {reservations.length === 0 ? (
          <p className="pointer-events-none text-muted-foreground absolute inset-0 flex items-center px-4 text-sm">
            予約なし
          </p>
        ) : null}
      </div>
    </section>
  );
}

// 時刻依存の計算はこの子だけで行い、席・目盛り・空き枠を時計の購読から分離する。
function TimelineBookings({
  reservations,
  targetDate,
  currentTime: fixedTime,
  timelineStartMinutes,
  timelineEndMinutes,
  onReservationStatusChanged,
}: Pick<
  ReservationTimelineRowProps,
  | "reservations"
  | "targetDate"
  | "currentTime"
  | "timelineStartMinutes"
  | "timelineEndMinutes"
  | "onReservationStatusChanged"
>) {
  const clock = useContext(ReservationTimelineTime);
  const currentTime = fixedTime ?? clock;
  if (!currentTime)
    throw new Error("予約の時刻表示にはタイムラインの時計が必要です");
  return (
    <>
      {reservations.map((reservation) => {
        const timelineState = getReservationTimelineState(
          reservation,
          currentTime,
        );

        const position = calculateReservationPosition({
          reservation,
          targetDate,
          currentTime,
          timelineState,
          timelineStartMinutes,
          timelineEndMinutes,
          nextReservationStartsAt: findNextScheduledReservation(
            reservation,
            reservations,
          )?.starts_at,
        });

        const progressPercentage = getReservationProgressPercentage(
          reservation,
          currentTime,
        );

        const nextReservationWarning = findNextReservationWarning(
          reservation,
          reservations,
          currentTime,
        );

        // 表示範囲が17:00〜24:00以外は表示しない。
        if (!position) {
          return null;
        }

        return (
          <ReservationBlock
            key={reservation.id}
            reservation={reservation}
            currentTime={currentTime}
            leftPercentage={position.leftPercentage}
            widthPercentage={position.widthPercentage}
            timelineState={timelineState}
            progressPercentage={progressPercentage}
            nextReservationWarning={nextReservationWarning}
            onReservationStatusChanged={onReservationStatusChanged}
          />
        );
      })}
    </>
  );
}

type CalculateReservationPositionParams = {
  nextReservationStartsAt?: string;
  reservation: Reservation;
  targetDate: string;
  currentTime: Date;
  timelineState: ReservationTimelineState;
  timelineStartMinutes: number;
  timelineEndMinutes: number;
};

type ReservationPosition = {
  leftPercentage: number;
  widthPercentage: number;
};

/**
 * 予約の開始位置と横幅を、タイムライン全体に対する割合へ変換する。
 * 表示範囲：17:00〜24:00（420分）
 * 予約時間：17:00〜19:00
 *
 * 左位置：
 * 17:00から19:00まで120分
 * 120 ÷ 420 × 100 = 28.57%
 *
 * 横幅：
 * 17:00から19:00まで120分
 * 120 ÷ 420 × 100 = 28.57%
 */
function calculateReservationPosition({
  nextReservationStartsAt,
  reservation,
  targetDate,
  currentTime,
  timelineState,
  timelineStartMinutes,
  timelineEndMinutes,
}: CalculateReservationPositionParams): ReservationPosition | null {
  const reservationStartMinutes = convertToTargetDateMinutes(
    reservation.starts_at,
    targetDate,
  );

  const reservationEndMinutes = convertToTargetDateMinutes(
    reservation.ends_at,
    targetDate,
  );

  // 予定枠が表示時間と全く重ならない予約を、超過だけを理由に描画しない。
  if (
    reservationEndMinutes <= timelineStartMinutes ||
    reservationStartMinutes >= timelineEndMinutes
  )
    return null;

  const currentTimeMinutes = convertToTargetDateMinutes(
    currentTime.toISOString(),
    targetDate,
  );

  const canExtendToCurrentTime =
    timelineState === "overdue" && currentTimeMinutes >= timelineStartMinutes;

  const displayEndMinutes = canExtendToCurrentTime
    ? Math.max(reservationEndMinutes, currentTimeMinutes)
    : reservationEndMinutes;

  /*
   * 予約の一部だけが表示時間内に入る場合、
   * タイムラインの範囲内だけを表示する。
   *
   * 例：
   * 表示開始17:00、予約開始16:30
   * → 17:00からブロックを表示する。
   */
  const visibleStartMinutes = Math.max(
    reservationStartMinutes,
    timelineStartMinutes,
  );

  // 日跨ぎでも表示を縮めず、後続予約の予定枠を覆う延長だけを抑える。
  const extensionLimit = nextReservationStartsAt
    ? convertToTargetDateMinutes(nextReservationStartsAt, targetDate)
    : timelineEndMinutes;
  const visibleEndMinutes = Math.min(
    displayEndMinutes,
    timelineEndMinutes,
    extensionLimit,
  );
  //表示範囲と予約時間が重なっていない場合は描画しない。
  if (visibleEndMinutes <= visibleStartMinutes) {
    return null;
  }

  const timelineDurationMinutes = timelineEndMinutes - timelineStartMinutes;

  const leftPercentage =
    ((visibleStartMinutes - timelineStartMinutes) / timelineDurationMinutes) *
    100;

  const widthPercentage =
    ((visibleEndMinutes - visibleStartMinutes) / timelineDurationMinutes) * 100;

  return {
    leftPercentage,
    widthPercentage,
  };
}

/**
 * ISO 8601形式の日時を、
 * targetDateの午前0時から何分経過しているかへ変換する。
 *
 * Asia/Tokyoを明示することで、ブラウザや実行環境の
 * タイムゾーンによる位置ずれを防ぐ。
 *
 * 翌日0:30まで続く予約の場合は、
 * 30分ではなく「翌日の30分後」＝1470分として扱う。
 */
function convertToTargetDateMinutes(value: string, targetDate: string): number {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(new Date(value));

  const year = findDatePart(parts, "year");
  const month = findDatePart(parts, "month");
  const day = findDatePart(parts, "day");
  const hour = findDatePart(parts, "hour");
  const minute = findDatePart(parts, "minute");

  const [targetYear, targetMonth, targetDay] = targetDate
    .split("-")
    .map(Number);

  const reservationDate = Date.UTC(year, month - 1, day);
  const targetDateValue = Date.UTC(targetYear, targetMonth - 1, targetDay);
  const dayDifference =
    (reservationDate - targetDateValue) / (24 * 60 * 60 * 1000);

  return dayDifference * 24 * 60 + hour * 60 + minute;
}

// targetDateの午前0時から何分経過しているかを返す。
function findDatePart(
  parts: Intl.DateTimeFormatPart[],
  type: Intl.DateTimeFormatPartTypes,
): number {
  const value = parts.find((part) => part.type === type)?.value;

  if (!value) {
    throw new Error(`予約日時から${type}を取得できませんでした。`);
  }

  return Number(value);
}

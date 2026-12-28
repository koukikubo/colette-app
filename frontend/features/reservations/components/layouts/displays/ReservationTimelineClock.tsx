"use client";
import { createContext, type ReactNode } from "react";
import { useCurrentTime } from "../../../hooks/useCurrentTime";

export const ReservationTimelineTime = createContext<Date | null>(null);

// 時計だけが状態を持つ。childrenの参照を保ち、時刻を読む予約表示だけへ更新を届ける。
export function ReservationTimelineClock({
  children,
  currentTime,
}: {
  children: ReactNode;
  currentTime?: Date;
}) {
  const tick = useCurrentTime();
  return (
    <ReservationTimelineTime.Provider value={currentTime ?? tick}>
      {children}
    </ReservationTimelineTime.Provider>
  );
}

import { act, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { renderWithOwner } from "@/test-utils/auth";
import { ReservationListPage } from "../../../components/layouts/displays/ReservationListPage";
import { createReservation } from "../../fixtures/reservation-fixtures";

const counts = vi.hoisted(() => ({ timeline: 0, rows: 0, api: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/reservations" }));
vi.mock("@/features/reservations/api/reservation_api", () => ({
  fetchReservations: counts.api,
  fetchCanceledReservations: vi.fn(),
}));
vi.mock("@/features/restaurant-masters/api/restaurant-masters-api", () => ({
  fetchRestaurantMasters: async () => ({
    data: {
      restaurant_masters: [
        {
          id: 10,
          restaurant_master_type_id: 1,
          sequence_number: 1,
          code: "T01",
          name: "検証席",
          capacity: 4,
          active: true,
        },
      ],
    },
  }),
}));
vi.mock(
  "../../../components/layouts/displays/ReservationTimeline",
  async (original) => {
    const actual =
      await original<
        typeof import("../../../components/layouts/displays/ReservationTimeline")
      >();
    return {
      ReservationTimeline: (
        props: Parameters<typeof actual.ReservationTimeline>[0],
      ) => {
        counts.timeline++;
        return <actual.ReservationTimeline {...props} />;
      },
    };
  },
);
vi.mock(
  "../../../components/layouts/displays/ReservationTimelineRow",
  async (original) => {
    const actual =
      await original<
        typeof import("../../../components/layouts/displays/ReservationTimelineRow")
      >();
    return {
      ReservationTimelineRow: (
        props: Parameters<typeof actual.ReservationTimelineRow>[0],
      ) => {
        counts.rows++;
        return <actual.ReservationTimelineRow {...props} />;
      },
    };
  },
);
afterEach(() => vi.useRealTimers());

it("時計で予約状態は更新し、ページ・静的行の描画とAPI要求は増やさない", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-10T17:59:00+09:00"));
  const booking = createReservation({
    starts_at: "2026-12-10T18:00:00+09:00",
    ends_at: "2026-12-10T20:00:00+09:00",
    restaurant_master_ids: [10],
  });
  counts.api.mockImplementation(async (params) => ({
    data: {
      reservations: params.state === "active" ? [booking] : [],
      summary: { canceled_count: 0 },
    },
  }));
  let view!: ReturnType<typeof renderWithOwner>;
  await act(async () => {
    view = renderWithOwner(<ReservationListPage targetDate="2026-12-10" />);
  });
  expect(
    screen
      .getByRole("link", { name: "山田 太郎様の予約詳細を開く" })
      .closest("[data-reservation-block]"),
  ).toHaveAttribute("data-timeline-state", "upcoming");
  const before = {
    timeline: counts.timeline,
    rows: counts.rows,
    api: counts.api.mock.calls.length,
  };
  await act(async () => {
    vi.advanceTimersByTime(120_000);
  });
  expect(
    view.container.querySelector("[data-reservation-block]"),
  ).toHaveAttribute("data-timeline-state", "in_progress");
  expect(counts.timeline).toBe(before.timeline);
  expect(counts.rows).toBe(before.rows);
  expect(counts.api).toHaveBeenCalledTimes(before.api);
});

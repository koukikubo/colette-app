import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { renderWithOwner as render } from "@/test-utils/auth";
import { ReservationListPage } from "../../../components/layouts/displays/ReservationListPage";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  canceled: vi.fn(),
  masters: vi.fn(),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/reservations" }));
vi.mock("../../../api/reservation_api", () => ({
  fetchReservations: mocks.list,
  fetchCanceledReservations: mocks.canceled,
}));
vi.mock("@/features/restaurant-masters/api/restaurant-masters-api", () => ({
  fetchRestaurantMasters: mocks.masters,
}));
beforeEach(() => Object.values(mocks).forEach((mock) => mock.mockReset()));

it("日付変更・保存後は予約だけ取得し、席の再取得は明示更新に限定する", async () => {
  mocks.list.mockResolvedValue({
    data: { reservations: [], summary: { canceled_count: 2 } },
  });
  mocks.masters.mockResolvedValue({ data: { restaurant_masters: [] } });
  const view = render(<ReservationListPage targetDate="2026-12-01" />);
  await screen.findByRole("button", { name: "キャンセル済み予約2件を表示" });
  expect(mocks.masters).toHaveBeenCalledTimes(1);
  expect(mocks.canceled).not.toHaveBeenCalled();
  view.rerender(<ReservationListPage targetDate="2026-12-02" />);
  await screen.findByRole("button", { name: "キャンセル済み予約2件を表示" });
  expect(mocks.list).toHaveBeenCalledTimes(2);
  expect(mocks.masters).toHaveBeenCalledTimes(1);
  act(() => window.dispatchEvent(new Event("colette:reservations-changed")));
  await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(3));
  expect(mocks.masters).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByRole("button", { name: "予約一覧を更新" }));
  await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(4));
  expect(mocks.masters).toHaveBeenCalledTimes(2);
  expect(mocks.canceled).not.toHaveBeenCalled();
});

it("取消の本文は開いたときだけ取得し、失敗しても予約表示を消さず再試行できる", async () => {
  mocks.list.mockResolvedValue({
    data: { reservations: [], summary: { canceled_count: 2 } },
  });
  mocks.masters.mockResolvedValue({ data: { restaurant_masters: [] } });
  mocks.canceled
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ data: { reservations: [] } });
  render(<ReservationListPage targetDate="2026-12-01" />);
  await userEvent.click(
    await screen.findByRole("button", { name: "キャンセル済み予約2件を表示" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("取得できません");
  expect(
    screen.getByRole("button", { name: "予約一覧を更新", hidden: true }),
  ).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "再取得" }));
  await waitFor(() => expect(mocks.canceled).toHaveBeenCalledTimes(2));
  expect(mocks.list).toHaveBeenCalledTimes(1);
});

it("席の明示更新が遅延・失敗しても表示済みタイムラインをアンマウントしない", async () => {
  mocks.list.mockResolvedValue({
    data: { reservations: [], summary: { canceled_count: 0 } },
  });
  let reject!: (error: Error) => void;
  mocks.masters
    .mockResolvedValueOnce({ data: { restaurant_masters: [] } })
    .mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = fail;
        }),
    );
  const view = render(<ReservationListPage targetDate="2026-12-01" />);
  await screen.findByText("表示できる席がありません。");
  const timeline = view.container.querySelector(
    '[data-page-guide="reservation-timeline"]',
  );
  await userEvent.click(screen.getByRole("button", { name: "予約一覧を更新" }));
  expect(
    view.container.querySelector('[data-page-guide="reservation-timeline"]'),
  ).toBe(timeline);
  await act(async () => reject(new Error("offline")));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "席情報を取得できません",
  );
  expect(
    view.container.querySelector('[data-page-guide="reservation-timeline"]'),
  ).toBe(timeline);
});

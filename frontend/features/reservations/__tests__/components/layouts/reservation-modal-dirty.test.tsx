import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { ReservationFormValues } from "../../../types";
import { createReservation } from "../../fixtures/reservation-fixtures";
import { ReservationRouteModal } from "../../../components/layouts/reservation-route-modal";
import { EditReservationFormContainer } from "../../../components/form/EditReservationFormContainer";
const mocks = vi.hoisted(() => ({ back: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => mocks,
  usePathname: () => "/reservations/1/edit",
}));
vi.mock("../../../hooks/useReservation", () => ({
  useReservation: () => ({
    reservation: createReservation(),
    isLoading: false,
    errorMessage: null,
  }),
}));
vi.mock("../../../hooks/useReservationFormOptions", () => ({
  useReservationFormOptions: () => ({
    requestedRestaurantMasterTypes: [],
    reservationRoutes: [],
    menuTypes: [],
    reservationOccasions: [],
    reservationStatuses: [],
    restaurantMasters: [],
    isLoading: false,
    errorMessage: null,
  }),
}));
vi.mock("../../../hooks/useRestaurantMasterAvailability", () => ({
  useRestaurantMasterAvailability: () => ({
    unavailableRestaurantMasterIds: [],
    isAvailabilityLoading: false,
    availabilityErrorMessage: null,
  }),
}));
// 顧客解除は実フックを通し、DOM changeを発火しない実際の変更経路を検証する。
vi.mock("../../../components/form/ReservationForm", () => ({
  ReservationForm: ({
    onCustomerClear,
    values,
  }: {
    onCustomerClear: () => void;
    values: ReservationFormValues;
  }) => (
    <>
      <button onClick={onCustomerClear}>顧客選択を解除</button>
      <output>{values.customer_id === null ? "解除済み" : "選択中"}</output>
    </>
  ),
}));
it("顧客解除だけの編集もEscapeと閉じる操作で破棄確認する", async () => {
  const user = userEvent.setup();
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  render(
    <ReservationRouteModal title="予約編集">
      <EditReservationFormContainer reservationId={1} />
    </ReservationRouteModal>,
  );
  expect(screen.getByRole("heading", { name: "予約編集" })).toHaveFocus();
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "顧客選択を解除" }));
  expect(screen.getByText("解除済み")).toBeInTheDocument();
  await user.keyboard("{Escape}");
  expect(confirm).toHaveBeenCalledWith("未保存の入力を破棄して移動しますか？");
  expect(mocks.back).not.toHaveBeenCalled();
  expect(screen.getByText("解除済み")).toBeInTheDocument();
  confirm.mockReturnValue(true);
  await user.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(mocks.back).toHaveBeenCalledTimes(1));
});
it("変更していなければ確認なしで閉じる", async () => {
  const user = userEvent.setup();
  render(
    <ReservationRouteModal title="予約編集">
      <EditReservationFormContainer reservationId={1} />
    </ReservationRouteModal>,
  );
  await user.click(screen.getByRole("button", { name: "Close" }));
  expect(mocks.back).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});

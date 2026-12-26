import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { renderWithOwner } from "@/test-utils/auth";
import { DashboardAnalyticsPanel } from "../components/DashboardAnalyticsPanel";
const api = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/api/api-client", async (original) => ({
  ...(await original<object>()),
  apiFetch: api.fetch,
}));
vi.mock("../components/ReservationComparisonChart", async () => {
  const { useState } = await import("react");
  return {
    ReservationComparisonChart: function Chart() {
      const [selected, setSelected] = useState(0);
      return (
        <button onClick={() => setSelected((value) => value + 1)}>
          グラフ選択{selected}
        </button>
      );
    },
  };
});
const data = {
  period: { current_month: "2026-12", year: 2026, through: "2026-12-10" },
  kpis: {
    monthly_reservations: 1,
    annual_visits: 1,
    new_customers: 1,
    returning_customer_ratio: 0,
    returning_customer_count: 0,
    monthly_customer_count: 1,
    overdue_customers: 0,
  },
  monthly_series: [],
  rf: null,
  reservation_comparison: {
    month: "2026-12",
    previous_month: "2025-12",
    days: [],
  },
  insights: Object.fromEntries(
    ["regular", "overdue", "new_returning", "slowing"].map((key) => [
      key,
      { count: 0, customers: [] },
    ]),
  ),
};

it("再取得中もグラフのDOMと内部選択を維持する", async () => {
  let resolve!: (value: unknown) => void;
  api.fetch.mockResolvedValueOnce({ data }).mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const view = renderWithOwner(<DashboardAnalyticsPanel reload={0} />);
  await userEvent.click(
    await screen.findByRole("button", { name: "グラフ選択0" }),
  );
  const chart = screen.getByRole("button", { name: "グラフ選択1" });
  view.rerender(<DashboardAnalyticsPanel reload={1} />);
  expect(screen.getByRole("button", { name: "グラフ選択1" })).toBe(chart);
  expect(screen.getByRole("status")).toHaveTextContent("前回取得した内容");
  await act(async () => resolve({ data }));
  await waitFor(() =>
    expect(screen.queryByRole("status")).not.toBeInTheDocument(),
  );
  expect(screen.getByRole("button", { name: "グラフ選択1" })).toBe(chart);
});

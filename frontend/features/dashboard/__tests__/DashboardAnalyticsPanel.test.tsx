import { screen } from "@testing-library/react";
import { renderWithOwner } from "@/test-utils/auth";
import userEvent from "@testing-library/user-event";
import { it, expect, vi } from "vitest";
import { DashboardAnalyticsPanel } from "../components/DashboardAnalyticsPanel";
const mocks = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/hooks/useApiRead", () => ({ useApiRead: mocks.read }));
const analytics = {
  period: { current_month: "2026-11", year: 2026, through: "2026-11-15" },
  kpis: {
    monthly_reservations: 0,
    annual_visits: 0,
    new_customers: 0,
    returning_customer_ratio: null,
    returning_customer_count: 0,
    monthly_customer_count: 0,
    overdue_customers: 0,
  },
  rf: null,
  reservation_comparison: {
    month: "2026-11",
    previous_month: "2025-11",
    days: [],
  },
  monthly_series: Array.from({ length: 12 }, (_, index) => ({
    month: `2026-${String(index + 1).padStart(2, "0")}`,
    reservations: index,
    visits: index,
  })),
  insights: Object.fromEntries(
    ["regular", "overdue", "new_returning", "slowing"].map((key) => [
      key,
      { count: 0, customers: [] },
    ]),
  ),
};
it("算出不能とRF未計算を示し、期間変更でグラフと表の実データを切り替える", async () => {
  mocks.read.mockReturnValue({ loading: false, error: "", data: analytics });
  const user = userEvent.setup();
  renderWithOwner(<DashboardAnalyticsPanel reload={0} />);
  expect(
    screen.getByText("今月の来店がまだないため算出できません"),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/適用済みのRF計算結果がありません/),
  ).toBeInTheDocument();
  await user.click(screen.getByText("月別：従来の予約・来店の推移"));
  await user.selectOptions(
    screen.getByRole("combobox", { name: "表示期間" }),
    "3",
  );
  expect(screen.getAllByRole("row", { hidden: true })).toHaveLength(4);
  expect(screen.getByRole("img")).toHaveAccessibleName(/月別の予約件数/);
});
it("取得失敗をゼロ件の分析として扱わない", () => {
  mocks.read.mockReturnValue({
    loading: false,
    error: "分析を取得できません",
    data: null,
  });
  renderWithOwner(<DashboardAnalyticsPanel reload={1} />);
  expect(screen.getByRole("alert")).toHaveTextContent("取得できません");
  expect(screen.queryByText("0名")).not.toBeInTheDocument();
});

it("適用履歴のランク色と人数を表示し、不正な色を既定色で表示する", () => {
  mocks.read.mockReturnValue({
    loading: false,
    error: "",
    data: {
      ...analytics,
      rf: {
        calculation_run_id: 42,
        base_date: "2026-11-15",
        excluded_count: 0,
        unmatched_count: 0,
        ranks: [
          { id: 1, label: "A", count: 3, display_color: "#059669" },
          { id: 2, label: "B", count: 0, display_color: "#2563EB" },
          { id: 3, label: "C", count: 1, display_color: "invalid" },
        ],
      },
    },
  });
  renderWithOwner(<DashboardAnalyticsPanel reload={0} />);

  const rankA = screen.getByRole("link", { name: "A 3名" });
  expect(rankA).toHaveAttribute(
    "href",
    "/rf-customers?run_id=42&rf_rank_id=1&return_to=%2Fdashboard",
  );
  expect(rankA.querySelector('[aria-hidden="true"]')).toHaveStyle({
    backgroundColor: "rgb(5, 150, 105)",
  });
  expect(
    screen
      .getByRole("link", { name: "B 0名" })
      .querySelector('[aria-hidden="true"]'),
  ).toHaveStyle({ backgroundColor: "rgb(37, 99, 235)" });
  expect(
    screen
      .getByRole("link", { name: "C 1名" })
      .querySelector('[aria-hidden="true"]'),
  ).toHaveStyle({ backgroundColor: "rgb(100, 116, 139)" });
});

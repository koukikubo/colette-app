import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import {
  ReservationComparisonChart,
  comparisonText,
} from "../components/ReservationComparisonChart";
import type { ReservationComparison } from "../types";
const comparison: ReservationComparison = {
  month: "2024-02",
  previous_month: "2023-02",
  days: [
    {
      date: "2024-02-01",
      previous_date: "2023-02-01",
      reservations: 3,
      cancellations: 2,
      previous_reservations: 2,
      previous_cancellations: 1,
      difference: 1,
      percent: 50,
    },
    {
      date: "2024-02-02",
      previous_date: "2023-02-02",
      reservations: 1,
      cancellations: 0,
      previous_reservations: 0,
      previous_cancellations: 0,
      difference: 1,
      percent: null,
    },
    {
      date: "2024-02-29",
      previous_date: null,
      reservations: 1,
      cancellations: 0,
      previous_reservations: null,
      previous_cancellations: null,
      difference: null,
      percent: null,
    },
  ],
};
it("日付選択で予約・取消・前年・比率を確認でき、取消を予約へ重複加算しない", async () => {
  const user = userEvent.setup();
  render(<ReservationComparisonChart comparison={comparison} />);
  const detail = screen.getByRole("status");
  expect(detail).toHaveTextContent("今年：予約 3件・キャンセル 2件（合計5件）");
  expect(detail).toHaveTextContent("前年：予約 2件・キャンセル 1件（合計3件）");
  expect(detail).toHaveTextContent("前年比 +50%");
  await user.selectOptions(
    screen.getByRole("combobox", { name: "詳細を見る日付" }),
    "1",
  );
  expect(detail).toHaveTextContent("前年比算出不可（前年0件）");
  await user.selectOptions(
    screen.getByRole("combobox", { name: "詳細を見る日付" }),
    "2",
  );
  expect(detail).toHaveTextContent("前年同日なし・比較不可");
  await user.click(screen.getByText("日別の数値を表で確認"));
  const table = screen.getByRole("table", {
    name: "日別の予約・キャンセル・前年との差",
  });
  expect(within(table).getAllByRole("row")).toHaveLength(4);
  expect(within(table).getAllByText("比較不可")).toHaveLength(2);
});
it("0件と比較不能を区別して説明する", () => {
  expect(
    comparisonText({
      ...comparison.days[0],
      reservations: 0,
      previous_reservations: 0,
      difference: 0,
      percent: null,
    }),
  ).toContain("前年0件");
  expect(comparisonText(comparison.days[2])).toContain("前年同日なし");
  render(
    <ReservationComparisonChart comparison={{ ...comparison, days: [] }} />,
  );
  expect(screen.getByRole("status")).toHaveTextContent(
    "日別の比較データがありません",
  );
});

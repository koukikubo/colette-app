import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { RfCalculationExecutionSection } from "@/features/rf-management/components/calculation/RfCalculationExecutionSection";
const api = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/features/staff-auth/hooks/use-auth", () => ({
  useAuth: () => ({ staff: { id: 42, staff_master: { role_code: "owner" } } }),
}));
vi.mock("@/features/rf-management/hooks/useRfSettings", () => ({
  useRfSettings: () => ({
    settings: { published_rule_set: { id: 7, name: "公開ルール", version: 1 } },
    isLoading: false,
    errorMessage: null,
  }),
}));
vi.mock("@/features/rf-management/api/rf-management-api", () => ({
  createRfCalculationRun: api.create,
}));
it("結果不明の開始操作を担当者別に復帰し、自動送信せず同じキーで再試行する", async () => {
  sessionStorage.clear();
  api.create
    .mockRejectedValueOnce(new TypeError("lost response"))
    .mockResolvedValueOnce({
      data: { calculation_run: { id: 1, enqueue_state: "registered" } },
    });
  const view = render(<RfCalculationExecutionSection />);
  await userEvent.click(screen.getByRole("button", { name: "RF計算を実行" }));
  await screen.findByRole("button", { name: "同じ計算開始を再試行" });
  const original = api.create.mock.calls[0];
  expect(screen.getByLabelText("計算基準日")).toBeDisabled();
  view.unmount();
  render(<RfCalculationExecutionSection />);
  expect(api.create).toHaveBeenCalledTimes(1);
  await userEvent.click(
    screen.getByRole("button", { name: "同じ計算開始を再試行" }),
  );
  expect(api.create.mock.calls[1]).toEqual(original);
  expect(sessionStorage.getItem("colette:rf-start:v1:42")).toBeNull();
});

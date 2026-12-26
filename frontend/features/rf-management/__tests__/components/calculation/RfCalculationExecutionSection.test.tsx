import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiClientError } from "@/lib/api/api-client";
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

it.each([400, 401, 403, 409, 422])(
  "結果不明の再試行が%sで事前拒否されても元のキーを保持する",
  async (status) => {
    sessionStorage.clear();
    api.create
      .mockReset()
      .mockRejectedValueOnce(new TypeError("lost response"))
      .mockRejectedValueOnce(new ApiClientError("事前拒否", status))
      .mockResolvedValueOnce({
        data: { calculation_run: { id: 1, enqueue_state: "registered" } },
      });
    render(<RfCalculationExecutionSection />);
    await userEvent.click(screen.getByRole("button", { name: "RF計算を実行" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "同じ計算開始を再試行" }),
    );
    expect(sessionStorage.getItem("colette:rf-start:v1:42")).not.toBeNull();
    expect(screen.getByLabelText("計算基準日")).toBeDisabled();
    await userEvent.click(
      screen.getByRole("button", { name: "同じ計算開始を再試行" }),
    );
    expect(api.create.mock.calls[1]).toEqual(api.create.mock.calls[0]);
    expect(api.create.mock.calls[2]).toEqual(api.create.mock.calls[0]);
  },
);

it("キー照合後の業務拒否は未保存が確定し条件を修正して新しい計算を開始できる", async () => {
  sessionStorage.clear();
  api.create
    .mockReset()
    .mockRejectedValueOnce(new TypeError("lost before server"))
    .mockRejectedValueOnce(
      new ApiClientError(
        "公開済みルールを指定してください",
        422,
        [],
        "rf_calculation_rejected",
      ),
    )
    .mockResolvedValueOnce({
      data: { calculation_run: { id: 2, enqueue_state: "registered" } },
    });
  render(<RfCalculationExecutionSection />);
  await userEvent.click(screen.getByRole("button", { name: "RF計算を実行" }));
  await userEvent.click(
    await screen.findByRole("button", { name: "同じ計算開始を再試行" }),
  );
  expect(sessionStorage.getItem("colette:rf-start:v1:42")).toBeNull();
  expect(screen.getByLabelText("計算基準日")).toBeEnabled();
  await userEvent.click(screen.getByRole("button", { name: "RF計算を実行" }));
  expect(api.create.mock.calls[2][1]).not.toBe(api.create.mock.calls[0][1]);
});

it("破棄した画面への遅い成功応答が新しい計算の再送キーを消さない", async () => {
  sessionStorage.clear();
  let finishOld!: (value: unknown) => void;
  let failNew!: (error: unknown) => void;
  api.create
    .mockReset()
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finishOld = resolve;
      }),
    )
    .mockResolvedValueOnce({
      data: { calculation_run: { id: 1, enqueue_state: "registered" } },
    })
    .mockReturnValueOnce(
      new Promise((_, reject) => {
        failNew = reject;
      }),
    )
    .mockResolvedValueOnce({
      data: { calculation_run: { id: 2, enqueue_state: "registered" } },
    });
  const old = render(<RfCalculationExecutionSection />);
  await userEvent.click(screen.getByRole("button", { name: "RF計算を実行" }));
  old.unmount();
  const current = render(<RfCalculationExecutionSection />);
  await userEvent.click(
    screen.getByRole("button", { name: "同じ計算開始を再試行" }),
  );
  await userEvent.click(screen.getByRole("button", { name: "RF計算を実行" }));
  const newKey = api.create.mock.calls[2][1];
  await act(async () =>
    finishOld({
      data: { calculation_run: { id: 1, enqueue_state: "registered" } },
    }),
  );
  expect(
    JSON.parse(sessionStorage.getItem("colette:rf-start:v1:42")!).key,
  ).toBe(newKey);
  await act(async () => failNew(new TypeError("new response lost")));
  current.unmount();
  render(<RfCalculationExecutionSection />);
  await userEvent.click(
    screen.getByRole("button", { name: "同じ計算開始を再試行" }),
  );
  expect(api.create.mock.calls[3][1]).toBe(newKey);
});

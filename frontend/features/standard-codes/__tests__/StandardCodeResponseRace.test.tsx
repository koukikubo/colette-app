import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { StandardCodeMasterPage } from "@/features/standard-codes/components/management/StandardCodeMasterPage";
const api = vi.hoisted(() => ({ bases: vi.fn(), items: vi.fn() }));
vi.mock("@/features/standard-codes/api/standard-code-api", () => ({
  fetchStandardCodes: api.bases,
  fetchStandardListCodes: api.items,
  createStandardCode: vi.fn(),
  updateStandardCode: vi.fn(),
  createStandardListCode: vi.fn(),
  updateStandardListCode: vi.fn(),
}));
vi.mock("@/features/staff-auth/components/session/PermissionGate", () => ({
  PermissionGate: ({ children }: { children: React.ReactNode }) => children,
}));
const base = (id: number, name: string) => ({
  id,
  name,
  display_code: String(id),
  description: "",
  active: true,
  position: id,
  system_key: null,
});
const list = (id: number, label: string) => ({
  data: {
    standard_list_masters: [
      {
        id,
        display_code: String(id),
        label,
        description: "",
        active: true,
        position: 1,
      },
    ],
  },
});
it.each([false, true])(
  "基本コード切替後に古い応答（失敗=%s）を採用しない",
  async (rejectOld) => {
    api.bases.mockReset();
    api.items.mockReset();
    api.bases.mockResolvedValue({
      data: {
        standard_masters: [base(1, "監査A"), base(2, "監査B")],
        usage_places: [],
      },
    });
    api.items.mockResolvedValueOnce(list(11, "選択肢A"));
    render(<StandardCodeMasterPage />);
    await screen.findByText("選択肢A");
    let finishA!: (value: unknown) => void, finishB!: (value: unknown) => void;
    let failB!: (reason: unknown) => void;
    const a = new Promise((resolve) => {
        finishA = resolve;
      }),
      b = new Promise((resolve, reject) => {
        finishB = resolve;
        failB = reject;
      });
    api.items.mockImplementation((id: number) => (id === 1 ? a : b));
    const user = userEvent.setup();
    await user.click(screen.getByText("監査B", { exact: true }));
    await user.click(screen.getByText("監査A", { exact: true }));
    await act(async () => finishA(list(11, "選択肢A")));
    await screen.findByText("選択肢A");
    await act(async () =>
      rejectOld
        ? failB(new Error("old request failed"))
        : finishB(list(22, "選択肢B")),
    );
    expect(
      screen.getByText("監査A に紐づく選択肢を管理します。"),
    ).toBeVisible();
    expect(screen.getByText("選択肢A")).toBeVisible();
    expect(
      screen.queryByText("選択肢コード一覧の取得に失敗しました。"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("選択肢B")).not.toBeInTheDocument();
  },
);

import { screen } from "@testing-library/react";
import { renderWithOwner as render } from "@/test-utils/auth";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api/api-client";
import { StandardCodeMasterPage } from "../components/management/StandardCodeMasterPage";
import type { CodeListConditions } from "../types";
import { pageResponse } from "./paged-codes";

const api = vi.hoisted(() => ({
  codes: vi.fn(),
  code: vi.fn(),
  item: vi.fn(),
  items: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@/features/standard-codes/api/standard-code-api", () => ({
  fetchStandardCodePage: async (conditions: CodeListConditions) =>
    pageResponse(
      "standard_masters",
      (await api.codes()).data.standard_masters,
      conditions,
    ),
  fetchStandardCode: api.code,
  fetchStandardListCodePage: async (
    id: number,
    conditions: CodeListConditions,
  ) =>
    pageResponse(
      "standard_list_masters",
      (await api.items(id)).data.standard_list_masters,
      conditions,
    ),
  fetchStandardListCode: api.item,
  updateStandardCode: api.update,
  updateStandardListCode: api.update,
  createStandardCode: vi.fn(),
  createStandardListCode: vi.fn(),
}));
it.each([0, 1])(
  "編集競合を閉じて新規追加すると過去の比較を持ち越さない（対象%s）",
  async (index) => {
    const code = {
      id: 1,
      lock_version: 0,
      system_key: null,
      name: "基本",
      description: "初期",
      active: true,
      position: 1,
      display_code: "00001",
    };
    const item = {
      id: 2,
      lock_version: 0,
      label: "選択肢",
      description: "初期",
      active: true,
      position: 1,
      display_code: "00002",
      display_color: null,
    };
    api.codes.mockResolvedValue({
      data: { standard_masters: [code], usage_places: [] },
    });
    api.items.mockResolvedValue({
      data: { standard_list_masters: [item] },
    });
    api.item.mockResolvedValue({
      data: { standard_list_master: { ...item, lock_version: 1 } },
    });
    api.code.mockResolvedValue({
      data: {
        standard_master: { ...code, lock_version: 1, description: "最新" },
      },
    });
    api.update.mockRejectedValue(new ApiClientError("競合", 409));
    render(<StandardCodeMasterPage />);
    await screen.findByText("基本");
    if (index === 1) {
      await userEvent.click(screen.getByText("基本"));
      await screen.findByText("選択肢");
    }
    await userEvent.click(screen.getAllByRole("button", { name: "編集" })[0]);
    await userEvent.click(screen.getByRole("button", { name: "更新" }));
    await userEvent.click(screen.getByRole("button", { name: "保存する" }));
    await screen.findByRole("region", { name: "最新内容との比較" });
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await userEvent.click(screen.getAllByRole("button", { name: "追加" })[0]);
    expect(
      screen.queryByRole("region", { name: "最新内容との比較" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "登録" })).toBeEnabled();
  },
);

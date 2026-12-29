import { screen, waitFor } from "@testing-library/react";
import { renderWithOwner as render } from "@/test-utils/auth";
import { describe, expect, it, vi } from "vitest";

import { StandardCodeMasterPage } from "../components/management/StandardCodeMasterPage";
import userEvent from "@testing-library/user-event";

import type { CodeListConditions } from "../types";
import { pageResponse } from "./paged-codes";

const mocks = vi.hoisted(() => ({
  fetchStandardCodes: vi.fn(),
  fetchStandardListCodes: vi.fn(),
  createStandardCode: vi.fn(),
  updateStandardCode: vi.fn(),
  createStandardListCode: vi.fn(),
  updateStandardListCode: vi.fn(),
}));

vi.mock("../api/standard-code-api", () => ({
  fetchStandardCodePage: async (conditions: CodeListConditions) =>
    pageResponse(
      "standard_masters",
      (await mocks.fetchStandardCodes()).data.standard_masters,
      conditions,
    ),
  fetchStandardListCodePage: async (
    id: number,
    conditions: CodeListConditions,
  ) =>
    pageResponse(
      "standard_list_masters",
      (await mocks.fetchStandardListCodes(id)).data.standard_list_masters,
      conditions,
    ),
  createStandardCode: mocks.createStandardCode,
  updateStandardCode: mocks.updateStandardCode,
  createStandardListCode: mocks.createStandardListCode,
  updateStandardListCode: mocks.updateStandardListCode,
}));

// 選択肢は、基本コードを選ぶと右側に表示される。
async function openOptions(name: string) {
  await userEvent.click(await screen.findByText(name));
  await screen.findByRole("dialog", { name: "選択肢コード" });
}

describe("StandardCodeMasterPage", () => {
  it("基本コードと選択肢コードを一覧に表示する", async () => {
    mocks.fetchStandardCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_masters: [
          {
            id: 1,
            lock_version: 0,
            system_key: "reservation_status",
            display_code: "RESERVATION_STATUS",
            name: "予約状態",
            description: "予約状態を管理します",
            position: 1,
            active: true,
          },
        ],
      },
    });

    mocks.fetchStandardListCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_list_masters: [
          {
            id: 9,
            lock_version: 0,
            display_code: "00009",
            label: "予約確定",
            description: "予約受付が完了している状態",
            position: 1,
            active: true,
          },
          {
            id: 10,
            lock_version: 0,
            display_code: "00010",
            label: "来店済み",
            description: "お客様が来店して着席している状態",
            position: 2,
            active: true,
          },
          {
            id: 11,
            lock_version: 0,
            display_code: "00011",
            label: "対応完了",
            description: "来店対応が完了している状態",
            position: 3,
            active: true,
          },
          {
            id: 12,
            lock_version: 0,
            display_code: "00012",
            label: "取消",
            description: "予約が取り消された状態",
            position: 4,
            active: true,
          },
        ],
      },
    });

    render(<StandardCodeMasterPage />);

    expect(await screen.findByText("予約状態")).toBeInTheDocument();

    // 選ぶまでは選択肢を取得も表示もしない
    expect(mocks.fetchStandardListCodes).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await openOptions("予約状態");

    expect(await screen.findByText("予約確定")).toBeInTheDocument();

    expect(mocks.fetchStandardCodes).toHaveBeenCalledTimes(1);
    expect(mocks.fetchStandardListCodes).toHaveBeenCalledWith(1);
  });

  it("基本コードをコードまたは名称で検索できる", async () => {
    const user = userEvent.setup();

    mocks.fetchStandardCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_masters: [
          {
            id: 1,
            lock_version: 0,
            system_key: "reservation_status",
            display_code: "RESERVATION_STATUS",
            name: "予約状態",
            description: "予約状態を管理します",
            position: 1,
            active: true,
          },
          {
            id: 2,
            lock_version: 0,
            system_key: "visit_purpose",

            display_code: "VISIT_PURPOSE",
            name: "来店目的",
            description: "来店目的を管理します",
            position: 2,
            active: true,
          },
        ],
      },
    });

    mocks.fetchStandardListCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_list_masters: [],
      },
    });

    render(<StandardCodeMasterPage />);

    expect(await screen.findByText("予約状態")).toBeInTheDocument();

    expect(screen.getByText("来店目的")).toBeInTheDocument();

    const searchInputs =
      screen.getAllByPlaceholderText("番号・名称・説明で検索");

    const standardCodeSearchInput = searchInputs[0];

    await user.type(standardCodeSearchInput, "予約");

    expect(screen.getByText("予約状態")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText("来店目的")).not.toBeInTheDocument(),
    );
  });

  it("無効フィルターを押すと、無効な基本コードだけを表示する", async () => {
    const user = userEvent.setup();

    mocks.fetchStandardCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_masters: [
          {
            id: 1,
            lock_version: 0,
            system_key: "reservation_status",
            display_code: "RESERVATION_STATUS",
            name: "予約状態",
            description: "予約状態を管理します",
            position: 1,
            active: true,
          },
          {
            id: 2,
            lock_version: 0,
            system_key: "old_status",

            display_code: "OLD_STATUS",
            name: "仮予約",
            description: "現在は使用していません",
            position: 2,
            active: false,
          },
        ],
      },
    });

    mocks.fetchStandardListCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_list_masters: [],
      },
    });

    render(<StandardCodeMasterPage />);

    expect(await screen.findByText("予約状態")).toBeInTheDocument();

    // 最初は有効なものだけを表示する
    expect(screen.queryByText("仮予約")).not.toBeInTheDocument();

    const inactiveButtons = screen.getAllByRole("button", {
      name: "無効",
    });

    await user.click(inactiveButtons[0]);

    expect(await screen.findByText("仮予約")).toBeInTheDocument();
    expect(screen.queryByText("予約状態")).not.toBeInTheDocument();
  });

  it("基本コードを選択すると、紐づく選択肢コードを再取得する", async () => {
    const user = userEvent.setup();

    mocks.fetchStandardCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_masters: [
          {
            id: 1,
            lock_version: 0,
            system_key: "reservation_status",
            display_code: "RESERVATION_STATUS",
            name: "予約状態",
            description: "予約状態を管理します",
            position: 1,
            active: true,
          },
          {
            id: 2,
            lock_version: 0,
            system_key: "visit_purpose",

            display_code: "VISIT_PURPOSE",
            name: "来店目的",
            description: "来店目的を管理します",
            position: 2,
            active: true,
          },
        ],
      },
    });

    mocks.fetchStandardListCodes
      .mockResolvedValueOnce({
        status: "success",
        data: {
          standard_list_masters: [
            {
              id: 10,
              lock_version: 0,
              display_code: "CONFIRMED",
              label: "予約確定",
              description: "確定した予約",
              position: 1,
              active: true,
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        status: "success",
        data: {
          standard_list_masters: [
            {
              id: 20,
              lock_version: 0,
              display_code: "DINNER",
              label: "会食",
              description: "会食目的の来店",
              position: 1,
              active: true,
            },
          ],
        },
      });

    render(<StandardCodeMasterPage />);

    await openOptions("予約状態");
    expect(await screen.findByText("予約確定")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "閉じる" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    // 閉じると、開いたコードへフォーカスが戻る
    expect(screen.getByRole("button", { name: /予約状態$/ })).toHaveFocus();

    const purpose = screen.getByRole("button", { name: /来店目的$/ });
    purpose.focus();
    await user.keyboard("{Enter}");

    expect(await screen.findByText("会食")).toBeInTheDocument();
    expect(screen.queryByText("予約確定")).not.toBeInTheDocument();

    expect(mocks.fetchStandardListCodes).toHaveBeenNthCalledWith(1, 1);
    expect(mocks.fetchStandardListCodes).toHaveBeenNthCalledWith(2, 2);
  });

  it("選択肢コードをコードまたは名称で検索できる", async () => {
    const user = userEvent.setup();

    // このテストで基本コード一覧APIが返すデータ
    mocks.fetchStandardCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_masters: [
          {
            id: 1,
            lock_version: 0,
            system_key: "reservation_status",
            display_code: "RESERVATION_STATUS",
            name: "予約状態",
            description: "予約状態を管理します",
            position: 1,
            active: true,
          },
        ],
      },
    });

    // このテストで選択肢コード一覧APIが返すデータ
    mocks.fetchStandardListCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_list_masters: [
          {
            id: 9,
            lock_version: 0,
            display_code: "00009",
            label: "予約確定",
            description: "予約受付が完了している状態",
            position: 1,
            active: true,
          },
          {
            id: 10,
            lock_version: 0,
            display_code: "00010",
            label: "来店済み",
            description: "お客様が来店して着席している状態",
            position: 2,
            active: true,
          },
        ],
      },
    });

    // 上でモックを設定してから、今回テストする画面を描画する
    render(<StandardCodeMasterPage />);
    await openOptions("予約状態");

    expect(await screen.findByText("予約確定")).toBeInTheDocument();
    expect(screen.getByText("来店済み")).toBeInTheDocument();

    const searchInputs =
      screen.getAllByPlaceholderText("番号・名称・説明で検索");

    // [0] は基本コード、[1] は選択肢コード側の検索欄
    await user.type(searchInputs[1], "確定");

    expect(screen.getByText("予約確定")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText("来店済み")).not.toBeInTheDocument(),
    );
  });

  it("無効フィルターを押すと、無効な選択肢コードだけを表示する", async () => {
    const user = userEvent.setup();

    mocks.fetchStandardCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_masters: [
          {
            id: 1,
            lock_version: 0,
            system_key: "reservation_status",
            display_code: "RESERVATION_STATUS",
            name: "予約状態",
            description: "予約状態を管理します",
            position: 1,
            active: true,
          },
        ],
      },
    });

    mocks.fetchStandardListCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_list_masters: [
          {
            id: 9,
            lock_version: 0,
            display_code: "00009",
            label: "予約確定",
            description: "予約受付が完了している状態",
            position: 1,
            active: true,
          },
          {
            id: 12,
            lock_version: 0,
            display_code: "00012",
            label: "仮予約",
            description: "現在は使用していません",
            position: 2,
            active: false,
          },
        ],
      },
    });

    render(<StandardCodeMasterPage />);
    await openOptions("予約状態");

    expect(await screen.findByText("予約確定")).toBeInTheDocument();
    // 最初は有効なものだけを表示する
    expect(screen.queryByText("仮予約")).not.toBeInTheDocument();

    const inactiveButtons = screen.getAllByRole("button", {
      name: "無効",
    });

    // 表示中は背後の基本コード側を操作できない
    await user.click(inactiveButtons[0]);

    expect(await screen.findByText("仮予約")).toBeInTheDocument();
    expect(screen.queryByText("予約確定")).not.toBeInTheDocument();
  });

  // 異常系
  it("基本コード一覧の取得に失敗すると、エラーを表示する", async () => {
    mocks.fetchStandardCodes.mockRejectedValue(
      new Error("基本コード一覧の取得に失敗しました。"),
    );

    render(<StandardCodeMasterPage />);

    expect(
      await screen.findByText("基本コード一覧の取得に失敗しました。"),
    ).toBeInTheDocument();
  });

  it("選択肢コード一覧の取得に失敗すると、エラーを表示する", async () => {
    mocks.fetchStandardCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_masters: [
          {
            id: 1,
            lock_version: 0,
            system_key: "reservation_status",
            display_code: "RESERVATION_STATUS",
            name: "予約状態",
            description: "予約状態を管理します",
            position: 1,
            active: true,
          },
        ],
      },
    });

    mocks.fetchStandardListCodes.mockRejectedValue(new Error("API通信エラー"));

    render(<StandardCodeMasterPage />);
    await openOptions("予約状態");

    expect(
      await screen.findByText("選択肢コード一覧の取得に失敗しました。"),
    ).toBeInTheDocument();
  });

  it("基本コード一覧の再取得に成功すると、一覧を表示する", async () => {
    const user = userEvent.setup();

    mocks.fetchStandardCodes
      .mockRejectedValueOnce(new Error("API通信エラー"))
      .mockResolvedValueOnce({
        status: "success",
        data: {
          standard_masters: [
            {
              id: 1,
              lock_version: 0,
              system_key: "reservation_status",

              display_code: "RESERVATION_STATUS",
              name: "予約状態",
              description: "予約状態を管理します",
              position: 1,
              active: true,
            },
          ],
        },
      });

    mocks.fetchStandardListCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_list_masters: [],
      },
    });

    render(<StandardCodeMasterPage />);

    expect(
      await screen.findByText("基本コード一覧の取得に失敗しました。"),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "再取得",
      }),
    );

    expect(await screen.findByText("予約状態")).toBeInTheDocument();

    expect(mocks.fetchStandardCodes).toHaveBeenCalledTimes(2);
  });

  it("選択肢コード一覧の再取得に成功すると、一覧を表示する", async () => {
    const user = userEvent.setup();

    mocks.fetchStandardCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_masters: [
          {
            id: 1,
            lock_version: 0,
            system_key: "reservation_status",
            display_code: "RESERVATION_STATUS",
            name: "予約状態",
            description: "予約状態を管理します",
            position: 1,
            active: true,
          },
        ],
      },
    });

    mocks.fetchStandardListCodes
      .mockRejectedValueOnce(new Error("API通信エラー"))
      .mockResolvedValueOnce({
        status: "success",
        data: {
          standard_list_masters: [
            {
              id: 9,
              lock_version: 0,
              display_code: "00009",
              label: "予約確定",
              description: "予約受付が完了している状態",
              position: 1,
              active: true,
            },
          ],
        },
      });

    render(<StandardCodeMasterPage />);
    await openOptions("予約状態");

    expect(
      await screen.findByText("選択肢コード一覧の取得に失敗しました。"),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "再取得",
      }),
    );

    expect(await screen.findByText("予約確定")).toBeInTheDocument();

    expect(mocks.fetchStandardListCodes).toHaveBeenCalledTimes(2);
    expect(mocks.fetchStandardListCodes).toHaveBeenNthCalledWith(1, 1);
    expect(mocks.fetchStandardListCodes).toHaveBeenNthCalledWith(2, 1);
  });

  // CRAD操作の挙動テスト
  it("基本コードの追加を押すと、追加ダイアログを表示する", async () => {
    const user = userEvent.setup();

    mocks.fetchStandardCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_masters: [
          {
            id: 1,
            lock_version: 0,
            system_key: "reservation_status",
            display_code: "RESERVATION_STATUS",
            name: "予約状態",
            description: "予約状態を管理します",
            position: 1,
            active: true,
          },
        ],
      },
    });

    mocks.fetchStandardListCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_list_masters: [],
      },
    });

    render(<StandardCodeMasterPage />);

    expect(await screen.findByText("予約状態")).toBeInTheDocument();

    const addButtons = screen.getAllByRole("button", {
      name: "追加",
    });

    // [0] は左側の基本コード追加ボタン
    await user.click(addButtons[0]);

    expect(
      screen.getByRole("heading", {
        name: "基本コードを追加",
      }),
    ).toBeInTheDocument();
  });

  it("基本コードを登録できる", async () => {
    const user = userEvent.setup();

    mocks.fetchStandardCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_masters: [
          {
            id: 1,
            lock_version: 0,
            system_key: "reservation_status",
            display_code: "RESERVATION_STATUS",
            name: "予約状態",
            description: "予約状態を管理します",
            position: 1,
            active: true,
          },
        ],
      },
    });

    mocks.fetchStandardListCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_list_masters: [],
      },
    });

    mocks.createStandardCode.mockResolvedValue({
      status: "success",
      data: {
        standard_master: {
          id: 2,
          display_code: "00002",
          name: "支払方法",
          active: true,
        },
      },
    });

    render(<StandardCodeMasterPage />);

    expect(await screen.findByText("予約状態")).toBeInTheDocument();

    const addButtons = screen.getAllByRole("button", {
      name: "追加",
    });

    // 左側の基本コード追加ボタン
    await user.click(addButtons[0]);

    expect(
      screen.getByRole("heading", {
        name: "基本コードを追加",
      }),
    ).toBeInTheDocument();

    await user.type(
      screen.getByRole("textbox", {
        name: "名称",
      }),
      "支払方法",
    );

    await user.type(
      screen.getByRole("textbox", {
        name: "説明",
      }),
      "予約時の支払方法を管理します",
    );

    await user.click(
      screen.getByRole("button", {
        name: "登録",
      }),
    );

    expect(
      screen.getByRole("heading", {
        name: "基本コードを登録しますか？",
      }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "保存する",
      }),
    );

    await waitFor(() => {
      expect(mocks.createStandardCode).toHaveBeenCalledWith({
        usage_place_id: null,
        input_type: "single",
        input_group: null,
        name: "支払方法",
        description: "予約時の支払方法を管理します",
        active: true,
      });
    });
  });

  // 登録の異常系
  it("基本コードの保存に失敗すると、エラーを表示する", async () => {
    const user = userEvent.setup();

    mocks.fetchStandardCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_masters: [
          {
            id: 1,
            lock_version: 0,
            system_key: "reservation_status",
            display_code: "RESERVATION_STATUS",
            name: "予約状態",
            description: "予約状態を管理します",
            position: 1,
            active: true,
          },
        ],
      },
    });

    mocks.fetchStandardListCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_list_masters: [],
      },
    });

    mocks.createStandardCode.mockRejectedValue(new Error("API通信エラー"));

    render(<StandardCodeMasterPage />);

    expect(await screen.findByText("予約状態")).toBeInTheDocument();

    const addButtons = screen.getAllByRole("button", {
      name: "追加",
    });

    await user.click(addButtons[0]);

    await user.type(
      screen.getByRole("textbox", {
        name: "名称",
      }),
      "支払方法",
    );

    await user.click(
      screen.getByRole("button", {
        name: "登録",
      }),
    );

    expect(
      screen.getByRole("heading", {
        name: "基本コードを登録しますか？",
      }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "保存する",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "基本コードの保存中に予期しないエラーが発生しました。",
    );

    expect(mocks.createStandardCode).toHaveBeenCalledWith({
      usage_place_id: null,
      input_type: "single",
      input_group: null,
      name: "支払方法",
      description: null,
      active: true,
    });
  });

  // 編集・更新のテスト
  it("基本コードを編集できる", async () => {
    const user = userEvent.setup();

    mocks.fetchStandardCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_masters: [
          {
            id: 1,
            lock_version: 0,
            system_key: "reservation_status",
            display_code: "RESERVATION_STATUS",
            name: "予約状態",
            description: "予約状態を管理します",
            position: 1,
            active: true,
          },
        ],
      },
    });

    mocks.fetchStandardListCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_list_masters: [],
      },
    });

    mocks.updateStandardCode.mockResolvedValue({
      status: "success",
    });

    render(<StandardCodeMasterPage />);

    expect(await screen.findByText("予約状態")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "編集",
      }),
    );

    expect(
      screen.getByRole("heading", {
        name: "基本コードを編集",
      }),
    ).toBeInTheDocument();

    const nameInput = screen.getByRole("textbox", {
      name: "名称",
    });

    expect(nameInput).toHaveValue("予約状態");

    await user.clear(nameInput);
    await user.type(nameInput, "予約ステータス");

    await user.click(
      screen.getByRole("button", {
        name: "更新",
      }),
    );

    expect(
      screen.getByRole("heading", {
        name: "基本コードを更新しますか？",
      }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "保存する",
      }),
    );

    await waitFor(() => {
      expect(mocks.updateStandardCode).toHaveBeenCalledWith(1, {
        lock_version: 0,
        usage_place_id: null,
        input_type: "single",
        input_group: null,
        name: "予約ステータス",
        description: "予約状態を管理します",
        active: true,
      });
    });
  });

  // 選択肢コード側のCRED操作のテスト
  it("選択肢コードを登録できる", async () => {
    const user = userEvent.setup();

    mocks.fetchStandardCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_masters: [
          {
            id: 1,
            lock_version: 0,
            system_key: "reservation_status",
            display_code: "RESERVATION_STATUS",
            name: "予約状態",
            description: "予約状態を管理します",
            position: 1,
            active: true,
          },
        ],
      },
    });

    mocks.fetchStandardListCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_list_masters: [],
      },
    });

    mocks.createStandardListCode.mockResolvedValue({
      status: "success",
      data: {
        standard_list_master: {
          id: 2,
          display_code: "00002",
          label: "仮予約",
          active: true,
        },
      },
    });

    render(<StandardCodeMasterPage />);
    await openOptions("予約状態");

    expect(await screen.findByText("予約状態")).toBeInTheDocument();

    const addButtons = screen.getAllByRole("button", {
      name: "追加",
    });

    await user.click(addButtons[0]);

    expect(
      screen.getByRole("heading", {
        name: "選択肢コードを追加",
      }),
    ).toBeInTheDocument();

    await user.type(
      screen.getByRole("textbox", {
        name: "表示名",
      }),
      "仮予約",
    );

    await user.type(
      screen.getByRole("textbox", {
        name: "説明",
      }),
      "予約内容を確認している状態",
    );

    await user.click(
      screen.getByRole("button", {
        name: "登録",
      }),
    );

    expect(
      screen.getByRole("heading", {
        name: "選択肢コードを登録しますか？",
      }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "保存する",
      }),
    );

    await waitFor(() => {
      expect(mocks.createStandardListCode).toHaveBeenCalledWith(1, {
        label: "仮予約",
        description: "予約内容を確認している状態",
        active: true,
      });
    });
  });

  // 異常系テスト
  it("選択肢コードの保存に失敗すると、エラーを表示する", async () => {
    const user = userEvent.setup();

    mocks.fetchStandardCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_masters: [
          {
            id: 1,
            lock_version: 0,
            system_key: "reservation_status",
            display_code: "RESERVATION_STATUS",
            name: "予約状態",
            description: "予約状態を管理します",
            position: 1,
            active: true,
          },
        ],
      },
    });

    mocks.fetchStandardListCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_list_masters: [],
      },
    });

    mocks.createStandardListCode.mockRejectedValue(new Error("API通信エラー"));

    render(<StandardCodeMasterPage />);
    await openOptions("予約状態");

    expect(await screen.findByText("予約状態")).toBeInTheDocument();

    const addButtons = screen.getAllByRole("button", {
      name: "追加",
    });

    await user.click(addButtons[0]);

    await user.type(
      screen.getByRole("textbox", {
        name: "表示名",
      }),
      "仮予約",
    );

    await user.click(
      screen.getByRole("button", {
        name: "登録",
      }),
    );

    expect(
      screen.getByRole("heading", {
        name: "選択肢コードを登録しますか？",
      }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "保存する",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "選択肢コードの保存中に予期しないエラーが発生しました。",
    );

    expect(mocks.createStandardListCode).toHaveBeenCalledWith(1, {
      label: "仮予約",
      description: null,
      active: true,
    });
  });

  it("選択肢コードを編集できる", async () => {
    const user = userEvent.setup();

    mocks.fetchStandardCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_masters: [
          {
            id: 1,
            lock_version: 0,
            system_key: "reservation_status",
            display_code: "RESERVATION_STATUS",
            name: "予約状態",
            description: "予約状態を管理します",
            position: 1,
            active: true,
          },
        ],
      },
    });

    mocks.fetchStandardListCodes.mockResolvedValue({
      status: "success",
      data: {
        standard_list_masters: [
          {
            id: 9,
            lock_version: 0,
            display_code: "00009",
            label: "予約確定",
            description: "予約受付が完了している状態",
            position: 1,
            active: true,
          },
        ],
      },
    });

    mocks.updateStandardListCode.mockResolvedValue({
      status: "success",
    });

    render(<StandardCodeMasterPage />);
    await openOptions("予約状態");

    expect(await screen.findByText("予約確定")).toBeInTheDocument();

    const editButtons = screen.getAllByRole("button", {
      name: "編集",
    });

    await user.click(editButtons[0]);

    expect(
      screen.getByRole("heading", {
        name: "選択肢コードを編集",
      }),
    ).toBeInTheDocument();

    const labelInput = screen.getByRole("textbox", {
      name: "表示名",
    });

    expect(labelInput).toHaveValue("予約確定");

    await user.clear(labelInput);
    await user.type(labelInput, "予約受付済み");

    await user.click(
      screen.getByRole("button", {
        name: "更新",
      }),
    );

    expect(
      screen.getByRole("heading", {
        name: "選択肢コードを更新しますか？",
      }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "保存する",
      }),
    );

    await waitFor(() => {
      expect(mocks.updateStandardListCode).toHaveBeenCalledWith(1, 9, {
        lock_version: 0,
        label: "予約受付済み",
        description: "予約受付が完了している状態",
        active: true,
      });
    });

    // 編集が終わると選択肢を閉じ、完了を知らせる
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "予約受付済みを更新しました。",
    );
  });
});

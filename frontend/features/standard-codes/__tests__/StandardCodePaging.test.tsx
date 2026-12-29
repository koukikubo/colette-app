import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

import { renderWithOwner as render, renderWithRole } from "@/test-utils/auth";
import { StandardCodeMasterPage } from "../components/management/StandardCodeMasterPage";
import type { CodeListConditions } from "../types";
import { pageResponse } from "./paged-codes";

const api = vi.hoisted(() => ({
  codes: vi.fn(),
  items: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  updateItem: vi.fn(),
  createItem: vi.fn(),
}));
vi.mock("@/features/standard-codes/api/standard-code-api", () => ({
  fetchStandardCodePage: api.codes,
  fetchStandardListCodePage: api.items,
  fetchStandardCode: vi.fn(),
  fetchStandardListCode: vi.fn(),
  createStandardCode: api.create,
  updateStandardCode: api.update,
  createStandardListCode: api.createItem,
  updateStandardListCode: api.updateItem,
}));

const code = (id: number, active = true) => ({
  id,
  lock_version: 0,
  system_key: null,
  display_code: String(id).padStart(5, "0"),
  name: `コード${id}`,
  description: null,
  position: id,
  active,
});
const item = (id: number, active = true) => ({
  ...code(id, active),
  label: `選択肢${id}`,
  display_color: null,
});

let codes: ReturnType<typeof code>[];
let items: ReturnType<typeof item>[];

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/standard-codes");
  codes = Array.from({ length: 41 }, (_, index) => code(index + 1));
  items = Array.from({ length: 21 }, (_, index) => item(index + 1));
  api.codes.mockImplementation(async (conditions: CodeListConditions) =>
    pageResponse("standard_masters", codes, conditions),
  );
  api.items.mockImplementation(
    async (_id: number, conditions: CodeListConditions) =>
      pageResponse("standard_list_masters", items, conditions),
  );
});

const codePanel = () =>
  document.querySelector<HTMLElement>('[data-page-guide="standard-base"]')!;
const itemPanel = () => screen.getByRole("dialog", { name: "選択肢コード" });
const next = (panel: HTMLElement) =>
  within(panel).getAllByRole("button", { name: "次へ" })[0];
async function choosePerPage(panel: HTMLElement, label: string) {
  const user = userEvent.setup();
  await user.click(
    within(panel).getAllByRole("combobox", {
      name: "1ページあたりの表示件数",
    })[0],
  );
  await user.click(await screen.findByRole("option", { name: label }));
}

it("有効なものを20件ずつ表示し、選ぶまで選択肢を出さない", async () => {
  const user = userEvent.setup();
  render(<StandardCodeMasterPage />);
  await screen.findByText("コード1");
  expect(within(codePanel()).getAllByRole("listitem")).toHaveLength(20);
  expect(screen.getAllByText("全41件・1 / 3ページ")[0]).toBeVisible();

  await user.click(next(codePanel()));
  await screen.findByText("コード21");
  expect(screen.queryByText("コード1")).not.toBeInTheDocument();
  expect(window.location.search).toBe("?page=2");
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(api.items).not.toHaveBeenCalled();
});

it("表示件数を20・50・100件から選べ、変えると1ページ目に戻す", async () => {
  window.history.replaceState(null, "", "/standard-codes?page=2");
  render(<StandardCodeMasterPage />);
  await screen.findByText("コード21");
  await choosePerPage(codePanel(), "50件");
  await screen.findByText("コード41");
  expect(within(codePanel()).getAllByRole("listitem")).toHaveLength(41);
  expect(window.location.search).toBe("?per_page=50");
});

it("選択肢もページと件数を選べ、別の基本コードを開くと最初の条件に戻す", async () => {
  const user = userEvent.setup();
  render(<StandardCodeMasterPage />);
  await user.click(await screen.findByText("コード1"));
  await screen.findByText("選択肢1");
  await user.click(next(itemPanel()));
  await screen.findByText("選択肢21");
  await choosePerPage(itemPanel(), "50件");
  await screen.findByText("選択肢1");
  expect(within(itemPanel()).getAllByRole("listitem")).toHaveLength(21);

  await user.click(screen.getByRole("button", { name: "閉じる" }));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
  );
  await user.click(screen.getByText("コード2"));
  await screen.findByText("選択肢1");
  expect(api.items).toHaveBeenLastCalledWith(
    2,
    { query: "", active: "active", page: 1, perPage: 20 },
    expect.any(AbortSignal),
  );
});

it("選択肢を追加したときは開いたまま、追加したコードを表示する", async () => {
  const user = userEvent.setup();
  const created = item(22);
  api.createItem.mockImplementation(async () => {
    items = [...items, created];
    return { data: { standard_list_master: created } };
  });
  render(<StandardCodeMasterPage />);
  await user.click(await screen.findByText("コード1"));
  await screen.findByText("選択肢1");
  await user.click(screen.getByRole("button", { name: "追加" }));
  await user.type(screen.getByLabelText("表示名"), "選択肢22");
  await user.click(screen.getByRole("button", { name: "登録" }));
  await user.click(screen.getByRole("button", { name: "保存する" }));
  await screen.findByText("00022 選択肢22を登録しました。");
  await screen.findByText("選択肢22");
  expect(itemPanel()).toBeVisible();
});

it("URLの条件で復元し、検索を変えると1ページ目に戻す", async () => {
  codes = [
    code(1),
    ...Array.from({ length: 21 }, (_, i) => code(i + 2, false)),
  ];
  window.history.replaceState(
    null,
    "",
    "/standard-codes?active=inactive&page=2",
  );
  const user = userEvent.setup();
  render(<StandardCodeMasterPage />);
  await screen.findByText("コード22");
  expect(
    within(codePanel()).getByRole("button", { name: "無効" }),
  ).toHaveAttribute("aria-pressed", "true");

  await user.type(screen.getByLabelText("基本コードを検索"), "00003");
  await screen.findByText("コード3");
  expect(window.location.search).toBe("?active=inactive&q=00003");
});

it("連続入力では最後の文字だけを検索し、変換途中では検索しない", async () => {
  render(<StandardCodeMasterPage />);
  await screen.findByText("コード1");
  const input = screen.getByLabelText("基本コードを検索");
  vi.useFakeTimers();
  try {
    api.codes.mockClear();
    fireEvent.change(input, { target: { value: "コ" } });
    fireEvent.change(input, { target: { value: "コード3" } });
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(api.codes).toHaveBeenCalledTimes(1);
    expect(api.codes.mock.calls[0][0].query).toBe("コード3");

    fireEvent.compositionStart(input);
    fireEvent.input(input, { target: { value: "よ" }, isComposing: true });
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(api.codes).toHaveBeenCalledTimes(1);
    fireEvent.compositionEnd(input);
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(api.codes).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

it("遅れて届いた前の検索結果を表示しない", async () => {
  const user = userEvent.setup();
  render(<StandardCodeMasterPage />);
  await screen.findByText("コード1");
  let release!: () => void;
  api.codes.mockImplementationOnce(
    (conditions: CodeListConditions) =>
      new Promise((resolve) => {
        release = () =>
          resolve(pageResponse("standard_masters", codes, conditions));
      }),
  );
  await user.click(next(codePanel()));
  await user.click(within(codePanel()).getByRole("button", { name: "すべて" }));
  await waitFor(() => expect(window.location.search).toBe("?active=all"));
  await act(async () => release());
  expect(screen.getByText("コード1")).toBeVisible();
  expect(screen.queryByText("コード21")).not.toBeInTheDocument();
});

it("条件に合わないときは、条件を戻して続けられる", async () => {
  const user = userEvent.setup();
  render(<StandardCodeMasterPage />);
  await screen.findByText("コード1");
  await user.type(screen.getByLabelText("基本コードを検索"), "該当なし");
  await screen.findByText("条件に合うコードがありません。");
  await user.click(screen.getByRole("button", { name: "条件を戻す" }));
  await screen.findByText("コード1");
  expect(screen.getByLabelText("基本コードを検索")).toHaveValue("");
});

it.each([true, false])(
  "追加したコード（有効=%s）を最終ページに表示して知らせる",
  async (active) => {
    const user = userEvent.setup();
    const created = code(42, active);
    api.create.mockImplementation(async () => {
      codes = [...codes, created];
      return { data: { standard_master: created } };
    });
    render(<StandardCodeMasterPage />);
    await screen.findByText("コード1");
    await user.click(screen.getAllByRole("button", { name: "追加" })[0]);
    await user.type(screen.getByLabelText("名称"), "コード42");
    if (!active) await user.click(screen.getByRole("switch"));
    await user.click(screen.getByRole("button", { name: "登録" }));
    await user.click(screen.getByRole("button", { name: "保存する" }));

    expect(
      await screen.findByText("00042 コード42を登録しました。"),
    ).toBeVisible();
    expect(await screen.findByText("コード42")).toBeVisible();
    expect(window.location.search).toBe(
      active ? "?page=3" : "?active=all&page=3",
    );
  },
);

it("最終ページの最後の1件を無効にすると、理由を知らせて前のページを表示する", async () => {
  window.history.replaceState(null, "", "/standard-codes?page=3");
  const user = userEvent.setup();
  api.update.mockImplementation(async () => {
    codes = codes.map((row) => (row.id === 41 ? code(41, false) : row));
    return { data: { standard_master: code(41, false) } };
  });
  render(<StandardCodeMasterPage />);
  await screen.findByText("コード41");
  await user.click(within(codePanel()).getByRole("button", { name: "編集" }));
  await user.click(screen.getByRole("switch"));
  await user.click(screen.getByRole("button", { name: "更新" }));
  await user.click(screen.getByRole("button", { name: "保存する" }));

  expect(
    await screen.findByText(
      "無効にしました。検索対象を「無効」にすると確認できます。",
    ),
  ).toBeVisible();
  await screen.findByText("コード40");
  expect(screen.getAllByText("全40件・2 / 2ページ")[0]).toBeVisible();
});

it("取得に失敗しても条件を残して再取得できる", async () => {
  const user = userEvent.setup();
  window.history.replaceState(null, "", "/standard-codes?q=00003");
  api.codes.mockRejectedValueOnce(new Error("失敗"));
  render(<StandardCodeMasterPage />);
  await user.click(await screen.findByRole("button", { name: "再取得" }));
  await screen.findByText("コード3");
  expect(screen.getByLabelText("基本コードを検索")).toHaveValue("00003");
});

it.each(["operator", "viewer"] as const)(
  "%sには追加・編集を表示しない",
  async (role) => {
    renderWithRole(<StandardCodeMasterPage />, role);
    await screen.findByText("コード1");
    expect(screen.queryByRole("button", { name: "追加" })).toBeNull();
    expect(screen.queryByRole("button", { name: "編集" })).toBeNull();
  },
);

it("検索したあとに追加しても古い検索語を残さず、切り替えても再検索しない", async () => {
  const user = userEvent.setup();
  const created = code(42);
  api.create.mockImplementation(async () => {
    codes = [...codes, created];
    return { data: { standard_master: created } };
  });
  render(<StandardCodeMasterPage />);
  await screen.findByText("コード1");
  const input = screen.getByLabelText("基本コードを検索");
  await user.type(input, "00003");
  await waitFor(() => expect(window.location.search).toBe("?q=00003"));
  await screen.findByText("コード3");
  await user.click(screen.getAllByRole("button", { name: "追加" })[0]);
  await user.type(screen.getByLabelText("名称"), "コード42");
  await user.click(screen.getByRole("button", { name: "登録" }));
  await user.click(screen.getByRole("button", { name: "保存する" }));

  await screen.findByText("コード42");
  expect(input).toHaveValue("");
  await user.click(within(codePanel()).getByRole("button", { name: "すべて" }));
  await waitFor(() => expect(window.location.search).toBe("?active=all"));
  expect(input).toHaveValue("");
});

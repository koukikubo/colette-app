import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { NoticeDetailPage } from "../components/NoticeDetailPage";
const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  read: vi.fn(),
  save: vi.fn(),
  change: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/features/staff-auth/components/session/PermissionGate", () => ({
  PermissionGate: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/api/api-client", async (original) => ({
  ...(await original<typeof import("@/lib/api/api-client")>()),
  apiFetch: mocks.fetch,
}));
vi.mock("../api", () => ({
  readNotice: mocks.read,
  saveNotice: mocks.save,
  changeNotice: mocks.change,
  fetchNotice: vi.fn(),
  notifyNoticesChanged: vi.fn(),
}));
const notice = {
  id: 1,
  title: "本日の連絡",
  body: "連絡本文",
  preview: "連絡本文",
  event_on: null,
  remind_at: null,
  canceled_at: null,
  created_at: "2026-12-03T10:00:00+09:00",
  updated_at: "2026-12-03T10:00:00+09:00",
  author_name: "担当者",
  updated_by_name: "担当者",
  lock_version: 0,
  unread: true,
  notification_reason: "new",
  read_token: "token-1",
};
function open() {
  const event = new CustomEvent("colette:notice-open", {
    detail: 1,
    cancelable: true,
  });
  let allowed = true;
  act(() => {
    allowed = window.dispatchEvent(event);
  });
  return allowed;
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetch.mockResolvedValue({ data: { notice } });
  mocks.read.mockResolvedValue({ data: { recorded: true } });
});
it("同じ詳細のリマインドを開くたびに新しい閲覧時刻を取得する", async () => {
  render(<NoticeDetailPage id={1} />);
  await screen.findByRole("heading", { name: "本日の連絡" });
  mocks.fetch.mockResolvedValue({
    data: { notice: { ...notice, read_token: "token-2" } },
  });
  expect(open()).toBe(true);
  await waitFor(() =>
    expect(mocks.read).toHaveBeenCalledWith(
      1,
      "token-2",
      expect.any(AbortSignal),
    ),
  );
  mocks.fetch.mockResolvedValue({
    data: { notice: { ...notice, read_token: "token-3" } },
  });
  expect(open()).toBe(true);
  await waitFor(() =>
    expect(mocks.read).toHaveBeenCalledWith(
      1,
      "token-3",
      expect.any(AbortSignal),
    ),
  );
});
it("編集中や保存応答喪失中の通知移動を止め、入力と再送キーを保持する", async () => {
  const user = userEvent.setup();
  render(
    <>
      <a href="/other" onClick={(event) => event.preventDefault()}>
        移動を中止するリンク
      </a>
      <NoticeDetailPage id={1} />
    </>,
  );
  await user.click(await screen.findByRole("button", { name: "内容を編集" }));
  await user.clear(screen.getByLabelText("件名（必須）"));
  await user.type(screen.getByLabelText("件名（必須）"), "未保存の入力");
  expect(open()).toBe(false);
  expect(screen.getByLabelText("件名（必須）")).toHaveValue("未保存の入力");
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  await user.click(screen.getByRole("link", { name: "お知らせ一覧へ" }));
  expect(confirm).toHaveBeenCalledWith("未保存の入力を破棄して移動しますか？");
  expect(screen.getByLabelText("件名（必須）")).toHaveValue("未保存の入力");
  confirm.mockReturnValueOnce(true);
  await user.click(screen.getByRole("link", { name: "移動を中止するリンク" }));
  confirm.mockClear();
  await user.click(screen.getByRole("link", { name: "お知らせ一覧へ" }));
  expect(confirm).toHaveBeenCalled();
  confirm.mockClear();
  mocks.save.mockRejectedValueOnce(new Error("応答喪失"));
  await user.click(screen.getByRole("button", { name: "保存する" }));
  await screen.findByRole("alert");
  expect(open()).toBe(false);
  await user.click(screen.getByRole("link", { name: "お知らせ一覧へ" }));
  expect(confirm).not.toHaveBeenCalled();
  expect(
    screen.getByText(/保存結果を確認できるまで移動できません/),
  ).toBeVisible();
  confirm.mockRestore();
  expect(screen.getByLabelText("件名（必須）")).toBeDisabled();
  expect(screen.getByLabelText("件名（必須）")).toHaveValue("未保存の入力");
  mocks.save.mockResolvedValueOnce({ data: { notice } });
  await user.click(screen.getByRole("button", { name: "同じ内容で再試行" }));
  expect(mocks.save.mock.calls[1]).toEqual(mocks.save.mock.calls[0]);
});

it("取消の応答喪失時も再読み込みとBackを保護し、同じキーで再試行する", async () => {
  const user = userEvent.setup();
  mocks.change.mockRejectedValueOnce(new Error("応答喪失"));
  render(<NoticeDetailPage id={1} />);
  await user.click(
    await screen.findByRole("button", { name: "お知らせを取り消す" }),
  );
  await user.click(screen.getByRole("button", { name: "確定する" }));
  await screen.findByRole("button", { name: "同じ操作を再試行" });
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
  const forward = vi
    .spyOn(window.history, "forward")
    .mockImplementation(() => {});
  act(() => window.dispatchEvent(new PopStateEvent("popstate")));
  expect(forward).toHaveBeenCalled();
  expect(
    screen.getByText(/保存結果を確認できるまで移動できません/),
  ).toBeVisible();
  forward.mockRestore();
  mocks.change.mockResolvedValueOnce({ data: { notice } });
  await user.click(screen.getByRole("button", { name: "同じ操作を再試行" }));
  await waitFor(() => expect(mocks.change).toHaveBeenCalledTimes(2));
  expect(mocks.change.mock.calls[1]).toEqual(mocks.change.mock.calls[0]);
});

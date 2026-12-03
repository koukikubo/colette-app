import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { NoticeForm } from "../components/NoticeForm";
import { ApiClientError } from "@/lib/api/api-client";
import type { NoticeDetail } from "../types";
const mocks = vi.hoisted(() => ({ save: vi.fn(), fetch: vi.fn() }));
vi.mock("../api", () => ({
  saveNotice: mocks.save,
  fetchNotice: mocks.fetch,
  notifyNoticesChanged: vi.fn(),
}));
const notice: NoticeDetail = {
  id: 1,
  title: "共有",
  body: "確認事項",
  preview: "確認事項",
  event_on: null,
  remind_at: null,
  canceled_at: null,
  created_at: "2026-12-03T00:00:00Z",
  updated_at: "2026-12-03T00:00:00Z",
  author_name: "担当者",
  updated_by_name: "担当者",
  lock_version: 0,
  unread: true,
  notification_reason: "new",
  read_token: "snapshot",
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.save.mockResolvedValue({ data: { notice } });
});
it("応答喪失後は入力と送信キーを保持し、同じ内容で再試行する", async () => {
  mocks.save.mockRejectedValueOnce(new Error("lost response"));
  const saved = vi.fn(),
    user = userEvent.setup();
  render(<NoticeForm onSaved={saved} onCancel={() => {}} />);
  await user.type(screen.getByLabelText("件名（必須）"), "共有");
  await user.type(screen.getByLabelText("内容（必須）"), "確認事項");
  await user.click(screen.getByRole("button", { name: "保存する" }));
  expect(screen.getByRole("alert")).toHaveTextContent("同じ内容で再試行");
  expect(screen.getByLabelText("件名（必須）")).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "同じ内容で再試行" }));
  expect(mocks.save.mock.calls[0]).toEqual(mocks.save.mock.calls[1]);
  expect(saved).toHaveBeenCalledExactlyOnceWith(notice);
});
it("競合後は最新内容と比較し、自分の入力を保持して新しい版へ保存する", async () => {
  mocks.save.mockRejectedValueOnce(
    new ApiClientError("他の担当者が更新しました", 409),
  );
  mocks.fetch.mockResolvedValue({
    data: {
      notice: {
        ...notice,
        title: "他の人の内容",
        lock_version: 1,
        event_on: "2026-12-05",
        remind_at: "2026-12-05T08:00:00Z",
      },
    },
  });
  const user = userEvent.setup();
  render(
    <NoticeForm initial={notice} onSaved={() => {}} onCancel={() => {}} />,
  );
  await user.clear(screen.getByLabelText("件名（必須）"));
  await user.type(screen.getByLabelText("件名（必須）"), "自分の入力");
  await user.click(screen.getByRole("button", { name: "保存する" }));
  await user.click(screen.getByRole("button", { name: "最新内容と比較" }));
  expect(await screen.findByText("他の人の内容")).toBeVisible();
  expect(screen.getByText("最新の対象日").parentElement).toHaveTextContent(
    "2026-12-05",
  );
  expect(
    screen.getByText("最新のリマインド日時（日本時間）").parentElement,
  ).toHaveTextContent("2026/12/05 17:00");
  expect(screen.getByLabelText("対象日（任意）")).toHaveValue("");
  await user.click(
    screen.getByRole("button", {
      name: "最新内容を確認して自分の入力を再編集",
    }),
  );
  expect(screen.getByLabelText("件名（必須）")).toHaveValue("自分の入力");
  await user.click(screen.getByRole("button", { name: "保存する" }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(2));
  expect(mocks.save.mock.calls[1][0]).toMatchObject({
    title: "自分の入力",
    lock_version: 1,
  });
  expect(mocks.save.mock.calls[1][1]).not.toBe(mocks.save.mock.calls[0][1]);
});
it("検証エラーでは入力を残して修正できる", async () => {
  mocks.save.mockRejectedValueOnce(
    new ApiClientError("入力が不正です", 422, { title: ["長すぎます"] }),
  );
  const user = userEvent.setup();
  render(
    <NoticeForm initial={notice} onSaved={() => {}} onCancel={() => {}} />,
  );
  await user.click(screen.getByRole("button", { name: "保存する" }));
  expect(screen.getByRole("alert")).toHaveTextContent("長すぎます");
  expect(screen.getByLabelText("件名（必須）")).toBeEnabled();
});

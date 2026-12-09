import Link from "next/link";
import { act, screen, waitFor, within } from "@testing-library/react";
import { renderWithOwner as render, renderWithRole } from "@/test-utils/auth";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PendingCheckoutList } from "../../../components/layouts/displays/PendingCheckoutList";
import { createReservation } from "../../fixtures/reservation-fixtures";

const fetchList = vi.hoisted(() => vi.fn());
const complete = vi.hoisted(() => vi.fn());
const cancel = vi.hoisted(() => vi.fn());
const noShow = vi.hoisted(() => vi.fn());
const navigation = vi.hoisted(() => ({ pathname: "/reservations" }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => navigation.pathname,
}));
beforeEach(() => {
  navigation.pathname = "/reservations";
});
vi.mock("@/features/reservations/api/reservation_api", () => ({
  fetchReservations: fetchList,
  completeReservation: complete,
  cancelReservation: cancel,
  noShowReservation: noShow,
}));

describe("退店未処理の確認", () => {
  it("詳細モーダルの背景に一覧が残っても、戻った後の新しい選択を保護する", async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, "", "/reservations?date=2026-09-08");
    vi.spyOn(history, "back").mockImplementation(() => {});
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fetchList.mockResolvedValue({
      data: { reservations: [createReservation()] },
    });
    const content = () => (
      <>
        <PendingCheckoutList targetDate="2026-09-08" />
        <Link
          href="/reservations/detail/1"
          onClick={(event) => {
            event.preventDefault();
            navigation.pathname = "/reservations/detail/1";
            window.history.pushState({}, "", navigation.pathname);
            view.rerender(content());
          }}
        >
          詳細を開く
        </Link>
      </>
    );
    const view = render(content());
    await user.click(
      screen.getByRole("button", { name: "退店未処理の予約を確認" }),
    );
    await user.click(
      await screen.findByRole("checkbox", { name: "山田 太郎を選択" }),
    );
    await user.click(screen.getByRole("link", { name: "詳細を開く" }));
    window.history.replaceState({}, "", "/reservations?date=2026-09-08");
    act(() =>
      window.dispatchEvent(new PopStateEvent("popstate", { state: {} })),
    );
    await waitFor(() =>
      expect(navigation.pathname).toBe("/reservations/detail/1"),
    );
    // モーダルのBackから同じ日付の一覧へ戻る。元の一覧コンポーネントは保持される。
    window.history.replaceState({}, "", "/reservations/detail/1");
    act(() =>
      window.dispatchEvent(new PopStateEvent("popstate", { state: {} })),
    );
    navigation.pathname = "/reservations";
    window.history.replaceState({}, "", "/reservations?date=2026-09-08");
    view.rerender(content());
    await user.click(
      screen.getByRole("button", { name: "選択を解除", exact: true }),
    );
    await user.click(screen.getByRole("checkbox", { name: "山田 太郎を選択" }));
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
  });
  it("別日取得の失敗時に前日の行を再表示せず、選択済み予約は保持する", async () => {
    const user = userEvent.setup();
    fetchList.mockImplementation((params) =>
      params.date === "2026-09-08"
        ? Promise.resolve({ data: { reservations: [createReservation()] } })
        : Promise.reject(new Error("offline")),
    );
    const { rerender } = render(
      <PendingCheckoutList targetDate="2026-09-08" />,
    );
    await user.click(
      screen.getByRole("button", { name: "退店未処理の予約を確認" }),
    );
    await user.click(
      await screen.findByRole("checkbox", { name: "山田 太郎を選択" }),
    );
    rerender(<PendingCheckoutList targetDate="2026-09-09" />);
    await screen.findByRole("alert");
    expect(
      screen.queryByRole("link", { name: /山田 太郎/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("1件選択中")).toBeInTheDocument();
  });
  it("個別変更は詳細への導線を使い、未処理一覧に単件更新ボタンを重複表示しない", async () => {
    const user = userEvent.setup();
    fetchList.mockResolvedValue({
      data: { reservations: [createReservation()] },
    });
    render(<PendingCheckoutList targetDate="2026-09-08" />);
    await user.click(
      screen.getByRole("button", { name: "退店未処理の予約を確認" }),
    );
    expect(
      await screen.findByRole("link", { name: /山田 太郎/ }),
    ).toHaveAttribute("href", "/reservations/detail/1");
    expect(
      screen.queryByRole("button", { name: /^退店済にする$/ }),
    ).not.toBeInTheDocument();
  });

  it("全選択の取得中に日付を往復しても選択操作を再開できる", async () => {
    const user = userEvent.setup();
    fetchList.mockImplementation((params, signal?: AbortSignal) => {
      if (params.per_page === 100)
        return new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        });
      return Promise.resolve({ data: { reservations: [createReservation()] } });
    });
    const { rerender } = render(
      <PendingCheckoutList targetDate="2026-09-08" />,
    );
    await user.click(
      screen.getByRole("button", { name: "退店未処理の予約を確認" }),
    );
    await screen.findByRole("checkbox", { name: "山田 太郎を選択" });
    await user.click(screen.getByRole("button", { name: "表示日分を全選択" }));
    expect(
      screen.getByRole("button", { name: "表示日分を全選択" }),
    ).toBeDisabled();
    rerender(<PendingCheckoutList targetDate="2026-09-09" />);
    await screen.findByRole("checkbox", { name: "山田 太郎を選択" });
    rerender(<PendingCheckoutList targetDate="2026-09-08" />);
    await screen.findByRole("checkbox", { name: "山田 太郎を選択" });
    expect(
      screen.getByRole("button", { name: "表示日分を全選択" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("checkbox", { name: "山田 太郎を選択" }),
    ).toBeEnabled();
  });

  it("2ページ目から別の日付へ移ると先頭ページの未処理予約を表示する", async () => {
    const user = userEvent.setup();
    fetchList.mockImplementation((params) => {
      const isFirstDate = params.date === "2026-09-08";
      const reservations = isFirstDate
        ? [createReservation({ id: params.page === 1 ? 1 : 21 })]
        : params.page === 1
          ? [createReservation({ id: 2, reservation_name: "日付B予約" })]
          : [];
      return Promise.resolve({
        data: {
          reservations,
          pagination: {
            current_page: params.page,
            per_page: 20,
            total_pages: isFirstDate ? 2 : 1,
            total_count: isFirstDate ? 21 : 1,
          },
        },
      });
    });
    const { rerender } = render(
      <PendingCheckoutList targetDate="2026-09-08" />,
    );
    await user.click(
      screen.getByRole("button", { name: "退店未処理の予約を確認" }),
    );
    await screen.findByRole("link", { name: /山田 太郎/ });
    await user.click(screen.getByRole("button", { name: "次へ" }));
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /山田 太郎/ })).toHaveAttribute(
        "href",
        "/reservations/detail/21",
      ),
    );
    rerender(<PendingCheckoutList targetDate="2026-09-09" />);
    expect(
      await screen.findByRole("link", { name: /日付B予約/ }),
    ).toHaveAttribute("href", "/reservations/detail/2");
    expect(fetchList).toHaveBeenLastCalledWith(
      { state: "pending_checkout", date: "2026-09-09", page: 1, per_page: 20 },
      expect.any(AbortSignal),
    );
  });

  it("他の予約画面で保存した後も、開いている未処理一覧を最新化する", async () => {
    const user = userEvent.setup();
    fetchList.mockResolvedValue({
      data: { reservations: [createReservation()] },
    });
    render(<PendingCheckoutList targetDate="2026-09-08" />);
    await user.click(
      screen.getByRole("button", { name: "退店未処理の予約を確認" }),
    );
    await screen.findByRole("link", { name: /山田 太郎/ });
    fetchList.mockResolvedValueOnce({ data: { reservations: [] } });
    act(() => window.dispatchEvent(new Event("colette:reservations-changed")));
    expect(
      await screen.findByText("表示日の退店未処理の予約はありません。"),
    ).toBeInTheDocument();
  });

  it("選択と処理内容の確認だけでは保存せず、確定後に選択分だけを取り消す", async () => {
    const user = userEvent.setup();
    fetchList.mockResolvedValue({
      data: {
        reservations: [
          createReservation(),
          createReservation({ id: 2, reservation_name: "鈴木 花子" }),
        ],
      },
    });
    cancel.mockResolvedValue({});
    render(<PendingCheckoutList targetDate="2026-09-08" />);
    await user.click(
      screen.getByRole("button", { name: "退店未処理の予約を確認" }),
    );
    await user.click(
      await screen.findByRole("checkbox", { name: "山田 太郎を選択" }),
    );
    await user.selectOptions(screen.getByLabelText("一括処理の内容"), "cancel");
    await user.click(
      screen.getByRole("button", { name: "選択した予約の処理を確認" }),
    );
    const dialog = screen.getByRole("alertdialog");
    expect(
      within(dialog).getByText(/1件の予約を通常キャンセル/),
    ).toBeInTheDocument();
    expect(cancel).not.toHaveBeenCalled();
    await user.click(
      within(dialog).getByRole("button", { name: "確認した内容で実行" }),
    );
    await waitFor(() => expect(cancel).toHaveBeenCalledTimes(1));
    expect(cancel.mock.calls[0][0]).toBe(1);
    expect(complete).not.toHaveBeenCalled();
  });
  it("仮予約の一括退店は確認チェックが必要で、全選択だけでは保存しない", async () => {
    const user = userEvent.setup();
    fetchList.mockResolvedValue({
      data: {
        reservations: [
          createReservation({
            reservation_status: { id: 2, code: "tentative", label: "仮予約" },
          }),
        ],
      },
    });
    render(<PendingCheckoutList targetDate="2026-09-08" />);
    await user.click(
      screen.getByRole("button", { name: "退店未処理の予約を確認" }),
    );
    await user.click(
      await screen.findByRole("button", { name: "過去分を含めて全選択" }),
    );
    await waitFor(() =>
      expect(screen.getByText("1件選択中")).toBeInTheDocument(),
    );
    expect(complete).not.toHaveBeenCalled();
    await user.selectOptions(
      screen.getByLabelText("一括処理の内容"),
      "checkout",
    );
    await user.click(
      screen.getByRole("button", { name: "選択した予約の処理を確認" }),
    );
    expect(
      screen.getByRole("button", { name: "確認した内容で実行" }),
    ).toBeDisabled();
    await user.click(
      screen.getByRole("checkbox", { name: /仮予約1件を予約確定/ }),
    );
    expect(
      screen.getByRole("button", { name: "確認した内容で実行" }),
    ).toBeEnabled();
  });
  it("viewerにはチェックボックスと一括処理を表示しない", async () => {
    const user = userEvent.setup();
    fetchList.mockResolvedValue({
      data: { reservations: [createReservation()] },
    });
    renderWithRole(<PendingCheckoutList targetDate="2026-09-08" />, "viewer");
    await user.click(
      screen.getByRole("button", { name: "退店未処理の予約を確認" }),
    );
    await screen.findByRole("link", { name: /山田 太郎/ });
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("一括処理の内容")).not.toBeInTheDocument();
  });
  it("表示日だけの未処理一覧を取得し、ページ切替をAPIへ渡す", async () => {
    const user = userEvent.setup();
    fetchList.mockResolvedValue({
      data: {
        reservations: [createReservation()],
        pagination: {
          current_page: 1,
          per_page: 20,
          total_pages: 2,
          total_count: 21,
        },
      },
    });
    render(<PendingCheckoutList targetDate="2026-09-08" />);
    expect(fetchList).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole("button", { name: "退店未処理の予約を確認" }),
    );
    expect(
      await screen.findByRole("link", { name: /山田 太郎/ }),
    ).toHaveAttribute("href", "/reservations/detail/1");
    expect(fetchList).toHaveBeenCalledWith(
      { state: "pending_checkout", date: "2026-09-08", page: 1, per_page: 20 },
      expect.any(AbortSignal),
    );
    await user.click(screen.getByRole("button", { name: /次へ/ }));
    await waitFor(() =>
      expect(fetchList).toHaveBeenLastCalledWith(
        {
          state: "pending_checkout",
          date: "2026-09-08",
          page: 2,
          per_page: 20,
        },
        expect.any(AbortSignal),
      ),
    );
  });
});

it("未処理予約の選択を破棄して移動すると保護履歴を解消してからリンクを再開する", async () => {
  window.history.replaceState({}, "", "/reservations?date=2026-09-08");
  const back = vi.spyOn(history, "back").mockImplementation(() => {});
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const follow = vi.fn((event: React.MouseEvent<HTMLAnchorElement>) =>
    event.preventDefault(),
  );
  fetchList.mockResolvedValue({
    data: { reservations: [createReservation()] },
  });
  render(
    <>
      <PendingCheckoutList targetDate="2026-09-08" />
      <Link href="/customers" onClick={follow}>
        別画面へ移動
      </Link>
    </>,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "退店未処理の予約を確認" }),
  );
  await userEvent.click(
    await screen.findByRole("checkbox", { name: "山田 太郎を選択" }),
  );
  await userEvent.click(screen.getByRole("link", { name: "別画面へ移動" }));
  expect(back).toHaveBeenCalledTimes(1);
  expect(follow).not.toHaveBeenCalled();
  window.history.replaceState({}, "", "/reservations?date=2026-09-08");
  act(() => window.dispatchEvent(new PopStateEvent("popstate")));
  await waitFor(() => expect(follow).toHaveBeenCalledOnce());
  // 他のハンドラが移動を中止した場合も選択を保護し直す。
  await waitFor(() =>
    expect(window.history.state.coletteMutationGuard).toBeTruthy(),
  );
  expect(
    screen.getByRole("checkbox", { name: "山田 太郎を選択" }),
  ).toBeChecked();
});

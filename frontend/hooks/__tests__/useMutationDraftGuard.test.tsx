import { StrictMode, type ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useMutationDraftGuard } from "../useMutationDraftGuard";
import { useCustomerDetailDraftGuard } from "@/features/customers/components/detail/useCustomerDetailDraftGuard";

it("後から積まれた日付から自分の保護履歴へ戻っても離脱扱いにしない", () => {
  window.history.replaceState({}, "", "/reservations?date=2026-09-08");
  const back = vi.spyOn(history, "back").mockImplementation(() => {});
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  const view = renderHook(
    ({ date, pending }) =>
      useMutationDraftGuard(true, pending, { retainedScopeKey: date }),
    {
      initialProps: { date: "2026-09-08", pending: false },
    },
  );
  const sentinel = window.history.state;
  window.history.pushState({}, "", "/reservations?date=2026-09-09");
  view.rerender({ date: "2026-09-09", pending: false });
  window.history.replaceState(sentinel, "", "/reservations?date=2026-09-08");
  act(() =>
    window.dispatchEvent(new PopStateEvent("popstate", { state: sentinel })),
  );
  expect(back).not.toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();
  view.rerender({ date: "2026-09-08", pending: true });
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
});

it("Back承認後も同じ画面が別日付で残れば新しい保存結果不明を保護する", () => {
  window.history.replaceState({}, "", "/reservations?date=2026-09-09");
  const back = vi.spyOn(history, "back").mockImplementation(() => {});
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const view = renderHook(
    ({ date, pending }) =>
      useMutationDraftGuard(true, pending, {
        retainedScopeKey: date,
      }),
    { initialProps: { date: "2026-09-09", pending: false } },
  );
  window.history.replaceState({}, "", "/reservations?date=2026-09-09");
  act(() => window.dispatchEvent(new PopStateEvent("popstate", { state: {} })));
  expect(back).toHaveBeenCalledTimes(1);
  window.history.replaceState({}, "", "/reservations?date=2026-09-08");
  act(() => window.dispatchEvent(new PopStateEvent("popstate", { state: {} })));
  view.rerender({ date: "2026-09-08", pending: false });
  expect(window.history.state.coletteMutationGuard).toBeTruthy();
  view.rerender({ date: "2026-09-08", pending: true });
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
  const forward = vi.spyOn(history, "forward").mockImplementation(() => {});
  act(() => window.dispatchEvent(new PopStateEvent("popstate", { state: {} })));
  expect(forward).toHaveBeenCalledOnce();
  expect(view.result.current.message).toContain(
    "保存結果を確認できるまで移動できません",
  );
});

it("ダイアログ終了時に自分の保護履歴だけを解消する", () => {
  window.history.replaceState({}, "", "/customers");
  const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
  const view = renderHook(
    ({ dirty }) => useMutationDraftGuard(dirty, false, { dialog: true }),
    { initialProps: { dirty: false } },
  );
  view.rerender({ dirty: true });
  expect(window.history.state.coletteMutationGuard).toBeTruthy();
  view.unmount();
  expect(back).toHaveBeenCalledTimes(1);
  window.dispatchEvent(new PopStateEvent("popstate"));
});
it("別ページへ移動済みなら履歴を戻さない", () => {
  const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
  const view = renderHook(() =>
    useMutationDraftGuard(true, false, { dialog: true }),
  );
  window.history.replaceState({}, "", "/dashboard");
  view.unmount();
  expect(back).not.toHaveBeenCalled();
});
it("既存のお知らせページ用ガードの終了では履歴を操作しない", () => {
  const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
  const view = renderHook(() => useMutationDraftGuard(true, false));
  view.unmount();
  expect(back).not.toHaveBeenCalled();
});

it("ダイアログの履歴解消で顧客詳細の後続入力保護を解除しない", () => {
  const parent = renderHook(({ dirty }) => useCustomerDetailDraftGuard(dirty), {
    initialProps: { dirty: true },
  });
  parent.rerender({ dirty: false });
  const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
  const dialog = renderHook(() =>
    useMutationDraftGuard(true, false, { dialog: true }),
  );
  dialog.unmount();
  window.dispatchEvent(new PopStateEvent("popstate"));
  expect(back).toHaveBeenCalledTimes(1);
  parent.rerender({ dirty: true });
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
  vi.spyOn(window, "confirm").mockReturnValue(false);
  const forward = vi
    .spyOn(window.history, "forward")
    .mockImplementation(() => {});
  window.dispatchEvent(new PopStateEvent("popstate"));
  expect(forward).toHaveBeenCalledTimes(1);
});

it("ダイアログでBackを中止しても親の後続編集を保護する", () => {
  const parent = renderHook(({ dirty }) => useCustomerDetailDraftGuard(dirty), {
    initialProps: { dirty: true },
  });
  parent.rerender({ dirty: false });
  const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
  const forward = vi
    .spyOn(window.history, "forward")
    .mockImplementation(() => {});
  vi.spyOn(window, "confirm").mockReturnValue(false);
  const dialog = renderHook(() =>
    useMutationDraftGuard(true, false, { dialog: true }),
  );
  window.dispatchEvent(new PopStateEvent("popstate"));
  expect(back).not.toHaveBeenCalled();
  expect(forward).toHaveBeenCalledTimes(1);
  window.dispatchEvent(new PopStateEvent("popstate"));
  dialog.unmount();
  window.dispatchEvent(new PopStateEvent("popstate"));
  parent.rerender({ dirty: true });
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
});

it("子のBack承認後は親の保護履歴も読み飛ばして元のページへ戻る", () => {
  const parent = renderHook(({ dirty }) => useCustomerDetailDraftGuard(dirty), {
    initialProps: { dirty: true },
  });
  parent.rerender({ dirty: false });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const back = vi.spyOn(history, "back").mockImplementation(() => {});
  renderHook(() => useMutationDraftGuard(true, false, { dialog: true }));
  window.dispatchEvent(new PopStateEvent("popstate"));
  expect(back).toHaveBeenCalledTimes(1);
  window.dispatchEvent(new PopStateEvent("popstate"));
  expect(back).toHaveBeenCalledTimes(2);
});

it("予約操作が確定すると保護履歴を解消し、解消中の次の操作を再び保護する", async () => {
  window.history.replaceState({}, "", "/reservations/detail/1");
  const back = vi.spyOn(history, "back").mockImplementation(() => {});
  const push = vi.spyOn(history, "pushState");
  const view = renderHook(
    ({ pending }) =>
      useMutationDraftGuard(false, pending, { cleanupWhenSettled: true }),
    { initialProps: { pending: true } },
  );
  expect(push).toHaveBeenCalledTimes(1);
  view.rerender({ pending: false });
  expect(back).toHaveBeenCalledTimes(1);
  view.rerender({ pending: true });
  expect(push).toHaveBeenCalledTimes(1);
  window.history.replaceState({}, "", "/reservations/detail/1");
  window.dispatchEvent(new PopStateEvent("popstate"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(push).toHaveBeenCalledTimes(2);
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
});

it("確定済み履歴の解消中に保存成功の移動が来ても履歴を二重に戻さない", async () => {
  window.history.replaceState({}, "", "/reservations/new");
  const back = vi.spyOn(history, "back").mockImplementation(() => {});
  const view = renderHook(
    ({ pending }) =>
      useMutationDraftGuard(false, pending, { cleanupWhenSettled: true }),
    { initialProps: { pending: true } },
  );
  view.rerender({ pending: false });
  const navigate = vi.fn();
  view.result.current.release(navigate);
  expect(back).toHaveBeenCalledTimes(1);
  expect(navigate).not.toHaveBeenCalled();
  window.history.replaceState({}, "", "/reservations/new");
  window.dispatchEvent(new PopStateEvent("popstate"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(back).toHaveBeenCalledTimes(1);
});

it("StrictModeで結果不明のガードが再設定されてもBackを拒否する", () => {
  // 前ケースでbackをモックした際の、非同期cleanupイベントを完了する。
  window.dispatchEvent(new PopStateEvent("popstate"));
  const forward = vi
    .spyOn(window.history, "forward")
    .mockImplementation(() => {});
  const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
  renderHook(() => useMutationDraftGuard(false, true), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <StrictMode>{children}</StrictMode>
    ),
  });
  window.dispatchEvent(new PopStateEvent("popstate"));
  expect(forward).toHaveBeenCalledTimes(1);
  expect(back).not.toHaveBeenCalled();
});

it("確定後の履歴解消中にクリックしたリンクは解消後に一度だけ再開する", async () => {
  window.history.replaceState({}, "", "/reservations/detail/1");
  vi.spyOn(history, "back").mockImplementation(() => {});
  const view = renderHook(
    ({ pending }) =>
      useMutationDraftGuard(false, pending, { cleanupWhenSettled: true }),
    { initialProps: { pending: true } },
  );
  view.rerender({ pending: false });
  const link = document.createElement("a");
  link.href = "/reservations/edit/1";
  const navigate = vi.fn();
  link.addEventListener("click", (event) => {
    event.preventDefault();
    navigate();
  });
  document.body.append(link);
  const click = new MouseEvent("click", { bubbles: true, cancelable: true });
  link.dispatchEvent(click);
  expect(click.defaultPrevented).toBe(true);
  expect(navigate).not.toHaveBeenCalled();
  window.history.replaceState({}, "", "/reservations/detail/1");
  window.dispatchEvent(new PopStateEvent("popstate"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(navigate).toHaveBeenCalledTimes(1);
  link.remove();
});

it("保存成功で所有者を閉じる通知は保護履歴の解消後に実行する", async () => {
  const back = vi.spyOn(history, "back").mockImplementation(() => {});
  const done = vi.fn();
  const view = renderHook(() =>
    useMutationDraftGuard(false, true, { cleanupWhenSettled: true }),
  );
  act(() => view.result.current.settle(done));
  expect(back).toHaveBeenCalledTimes(1);
  expect(done).not.toHaveBeenCalled();
  window.dispatchEvent(new PopStateEvent("popstate"));
  await waitFor(() => expect(done).toHaveBeenCalledOnce());
  view.unmount();
  expect(back).toHaveBeenCalledTimes(1);
});

it("リンク破棄承認時は保護履歴を消費し、他のハンドラが中止しても再保護する", async () => {
  window.history.replaceState({}, "", "/reservations/new");
  const back = vi.spyOn(history, "back").mockImplementation(() => {});
  vi.spyOn(window, "confirm").mockReturnValue(true);
  renderHook(() =>
    useMutationDraftGuard(true, false, { cleanupBeforeNavigation: true }),
  );
  const anchor = document.createElement("a");
  anchor.href = "/customers";
  const cancel = vi.fn((event: Event) => event.preventDefault());
  anchor.addEventListener("click", cancel);
  document.body.append(anchor);
  act(() => anchor.click());
  expect(back).toHaveBeenCalledTimes(1);
  expect(cancel).not.toHaveBeenCalled();
  window.history.replaceState({}, "", "/reservations/new");
  act(() => window.dispatchEvent(new PopStateEvent("popstate")));
  await waitFor(() => expect(cancel).toHaveBeenCalledOnce());
  await waitFor(() =>
    expect(window.history.state.coletteMutationGuard).toBeTruthy(),
  );
  const unload = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(unload);
  expect(unload.defaultPrevented).toBe(true);
  anchor.remove();
});

it("リンク承認後の履歴解消中に保存が始まったら移動を中止して要求を保護する", async () => {
  window.history.replaceState({}, "", "/reservations/new");
  vi.spyOn(history, "back").mockImplementation(() => {});
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const view = renderHook(
    ({ pending }) =>
      useMutationDraftGuard(true, pending, { cleanupBeforeNavigation: true }),
    { initialProps: { pending: false } },
  );
  const anchor = document.createElement("a");
  anchor.href = "/customers";
  const follow = vi.fn((event: Event) => event.preventDefault());
  anchor.addEventListener("click", follow);
  document.body.append(anchor);
  act(() => anchor.click());
  view.rerender({ pending: true });
  window.history.replaceState({}, "", "/reservations/new");
  act(() => window.dispatchEvent(new PopStateEvent("popstate")));
  await waitFor(() =>
    expect(window.history.state.coletteMutationGuard).toBeTruthy(),
  );
  expect(follow).not.toHaveBeenCalled();
  expect(view.result.current.message).toContain(
    "保存結果を確認できるまで移動できません",
  );
  anchor.remove();
});

it("自動の履歴解消中に加えた入力もリンク再開前に破棄確認する", async () => {
  window.history.replaceState({}, "", "/reservations/new");
  vi.spyOn(history, "back").mockImplementation(() => {});
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  const view = renderHook(
    ({ dirty, pending }) =>
      useMutationDraftGuard(dirty, pending, {
        cleanupWhenSettled: true,
        cleanupBeforeNavigation: true,
      }),
    { initialProps: { dirty: false, pending: true } },
  );
  view.rerender({ dirty: false, pending: false });
  view.rerender({ dirty: true, pending: false });
  const anchor = document.createElement("a");
  anchor.href = "/customers";
  const follow = vi.fn((event: Event) => event.preventDefault());
  anchor.addEventListener("click", follow);
  document.body.append(anchor);
  act(() => anchor.click());
  window.history.replaceState({}, "", "/reservations/new");
  act(() => window.dispatchEvent(new PopStateEvent("popstate")));
  await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
  expect(follow).not.toHaveBeenCalled();
  await waitFor(() =>
    expect(window.history.state.coletteMutationGuard).toBeTruthy(),
  );
  anchor.remove();
});

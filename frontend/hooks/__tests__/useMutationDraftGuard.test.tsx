import { StrictMode, type ReactNode } from "react";
import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useMutationDraftGuard } from "../useMutationDraftGuard";
import { useCustomerDetailDraftGuard } from "@/features/customers/components/detail/useCustomerDetailDraftGuard";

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

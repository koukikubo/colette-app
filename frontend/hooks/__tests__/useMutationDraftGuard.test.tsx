import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useMutationDraftGuard } from "../useMutationDraftGuard";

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

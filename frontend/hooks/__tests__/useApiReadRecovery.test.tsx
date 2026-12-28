import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useApiRead } from "../useApiRead";
import { ApiClientError } from "@/lib/api/api-client";
import { SESSION_RESUMED_EVENT } from "@/lib/api/session-events";
const api = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/api/api-client", async (original) => ({
  ...(await original<typeof import("@/lib/api/api-client")>()),
  apiFetch: api.fetch,
}));
beforeEach(() => {
  api.fetch.mockReset();
});
const resume = () =>
  act(() => {
    window.dispatchEvent(new Event(SESSION_RESUMED_EVENT));
  });

it("401で失敗した読取だけを同じ画面の再認証後に回復する", async () => {
  api.fetch
    .mockRejectedValueOnce(new ApiClientError("ログインが必要です", 401))
    .mockResolvedValue({ data: { value: 1 } });
  const view = renderHook(() =>
    useApiRead<{ value: number }>("/api/v1/notices"),
  );
  await waitFor(() => expect(view.result.current.error).toContain("ログイン"));
  resume();
  await waitFor(() => expect(view.result.current.data).toEqual({ value: 1 }));
  expect(api.fetch).toHaveBeenCalledTimes(2);
  resume();
  expect(api.fetch).toHaveBeenCalledTimes(2);
});
it.each([403, 502])("%sは再認証イベントで自動再取得しない", async (status) => {
  api.fetch.mockRejectedValue(new ApiClientError("取得失敗", status));
  const view = renderHook(() => useApiRead("/api/v1/notices"));
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  resume();
  expect(api.fetch).toHaveBeenCalledTimes(1);
});
it("条件変更で古い401を無効にし、遅れた成功応答も採用しない", async () => {
  let old!: (value: unknown) => void;
  api.fetch
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          old = resolve;
        }),
    )
    .mockResolvedValue({ data: { value: 2 } });
  const view = renderHook(({ path }) => useApiRead(path), {
    initialProps: { path: "/api/v1/notices?page=1" },
  });
  view.rerender({ path: "/api/v1/notices?page=2" });
  await waitFor(() => expect(view.result.current.data).toEqual({ value: 2 }));
  await act(async () => old({ data: { value: 1 } }));
  expect(view.result.current.data).toEqual({ value: 2 });
  resume();
  expect(api.fetch).toHaveBeenCalledTimes(2);
});
it("アンマウント後の再認証では取得しない", async () => {
  api.fetch.mockRejectedValue(new ApiClientError("ログイン", 401));
  const view = renderHook(() => useApiRead("/api/v1/notices"));
  await waitFor(() => expect(view.result.current.error).toBe("ログイン"));
  view.unmount();
  resume();
  expect(api.fetch).toHaveBeenCalledTimes(1);
});

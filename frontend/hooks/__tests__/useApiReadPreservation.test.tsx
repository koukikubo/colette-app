import { act, renderHook, waitFor } from "@testing-library/react";
import { type ReactNode } from "react";
import { AuthContext } from "@/features/staff-auth/providers/AuthProvider";
import { expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api/api-client";
import { useApiRead } from "../useApiRead";

const api = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/api/api-client", async (original) => ({
  ...(await original<object>()),
  apiFetch: api.fetch,
}));

it("同じ条件の更新中と一時障害では前回値を残し、条件が変われば即座に隠す", async () => {
  let reject!: (error: Error) => void;
  api.fetch
    .mockResolvedValueOnce({ data: { value: 1 } })
    .mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = fail;
        }),
    )
    .mockImplementation(() => new Promise(() => {}));
  const view = renderHook(
    ({ path, reload }) =>
      useApiRead<{ value: number }>(path, reload, { keepPreviousData: true }),
    { initialProps: { path: "/api/v1/dashboard", reload: 0 } },
  );
  await waitFor(() => expect(view.result.current.data).toEqual({ value: 1 }));
  view.rerender({ path: "/api/v1/dashboard", reload: 1 });
  expect(view.result.current.refreshing).toBe(true);
  expect(view.result.current.data).toEqual({ value: 1 });
  await act(async () => reject(new Error("offline")));
  expect(view.result.current.data).toEqual({ value: 1 });
  expect(view.result.current.error).toContain("取得できません");
  view.rerender({ path: "/api/v1/dashboard?date=2026-12-01", reload: 1 });
  expect(view.result.current.data).toBeNull();
});

it.each([401, 403, 404, 422])(
  "%sの拒否では古い表示を残さない",
  async (status) => {
    api.fetch
      .mockResolvedValueOnce({ data: { value: 1 } })
      .mockRejectedValueOnce(new ApiClientError("拒否", status));
    const view = renderHook(
      ({ reload }) =>
        useApiRead("/api/v1/dashboard", reload, { keepPreviousData: true }),
      { initialProps: { reload: 0 } },
    );
    await waitFor(() => expect(view.result.current.data).toEqual({ value: 1 }));
    view.rerender({ reload: 1 });
    await waitFor(() => expect(view.result.current.loading).toBe(false));
    expect(view.result.current.data).toBeNull();
  },
);

it("担当者が変わった瞬間に前の担当者の値を隠す", async () => {
  let staffId = 1;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AuthContext.Provider
      value={{
        staff: {
          id: staffId,
          login_enabled: true,
          failed_attempts: 0,
          last_logged_in_at: null,
          staff_master: {
            id: staffId,
            code: "S1",
            name: "合成担当者",
            role_code: "owner",
          },
        },
        status: "authenticated",
        isAuthenticated: true,
        authError: null,
        refreshCurrentStaff: async () => undefined,
        logout: async () => undefined,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
  api.fetch
    .mockResolvedValueOnce({ data: { value: 1 } })
    .mockImplementation(() => new Promise(() => {}));
  const view = renderHook(
    () => useApiRead("/api/v1/dashboard", 0, { keepPreviousData: true }),
    { wrapper },
  );
  await waitFor(() => expect(view.result.current.data).toEqual({ value: 1 }));
  staffId = 2;
  view.rerender();
  expect(view.result.current.data).toBeNull();
});

import { act, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { AuthContext } from "@/features/staff-auth/providers/AuthProvider";
import { NoticeBell } from "../components/NoticeBell";
const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("@/lib/api/api-client", async (original) => ({
  ...(await original<typeof import("@/lib/api/api-client")>()),
  apiFetch: mocks.fetch,
}));
const staff = {
  id: 1,
  login_enabled: true,
  failed_attempts: 0,
  last_logged_in_at: null,
  staff_master: { id: 1, code: "TEST", name: "担当者", role_code: "viewer" },
};
function bell(id = 1) {
  return (
    <AuthContext.Provider
      value={{
        staff: { ...staff, id },
        status: "authenticated",
        isAuthenticated: true,
        authError: null,
        refreshCurrentStaff: async () => {},
        logout: async () => {},
      }}
    >
      <NoticeBell />
    </AuthContext.Provider>
  );
}
beforeEach(() => {
  mocks.fetch.mockReset();
  mocks.fetch.mockResolvedValue({ data: { unread_count: 1, notices: [] } });
});
it("取得失敗を未読0件へ置き換えない", async () => {
  render(bell());
  await screen.findByRole("button", { name: "お知らせ 未読1件" });
  mocks.fetch.mockRejectedValueOnce(new Error("offline"));
  act(() => window.dispatchEvent(new Event("colette:notices-changed")));
  expect(
    await screen.findByRole("button", { name: "お知らせ 通知の取得に失敗" }),
  ).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "お知らせ 未読0件" }),
  ).not.toBeInTheDocument();
});
it("担当者切替では前の担当者の件数を表示しない", async () => {
  const view = render(bell());
  await screen.findByRole("button", { name: "お知らせ 未読1件" });
  mocks.fetch.mockImplementationOnce(() => new Promise(() => {}));
  view.rerender(bell(2));
  expect(
    screen.getByRole("button", { name: "お知らせ 未読を確認中" }),
  ).toBeVisible();
  expect(
    screen.queryByRole("button", { name: "お知らせ 未読1件" }),
  ).not.toBeInTheDocument();
});

import { beforeEach, expect, it, vi } from "vitest";
import { fetchStandardCodes } from "../api/standard-code-api";
import { apiFetch } from "@/lib/api/api-client";
vi.mock("@/lib/api/api-client", () => ({ apiFetch: vi.fn() }));
beforeEach(() => {
  vi.clearAllMocks();
});
it("管理画面の全件取得を維持する", () => {
  fetchStandardCodes();
  expect(apiFetch).toHaveBeenCalledWith(
    "/api/v1/standard_masters",
    expect.any(Object),
  );
});
it("必要なsystem_keyだけを配列クエリで渡す", () => {
  fetchStandardCodes(undefined, [
    "reservation_status",
    "restaurant_master_type",
  ]);
  const path = vi.mocked(apiFetch).mock.calls[0][0];
  expect(
    new URL(path, "http://localhost").searchParams.getAll("system_keys[]"),
  ).toEqual(["reservation_status", "restaurant_master_type"]);
});

it("空配列を誤って全件取得にしない", () => {
  expect(() => fetchStandardCodes(undefined, [])).toThrow();
  expect(apiFetch).not.toHaveBeenCalled();
});

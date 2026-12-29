import { beforeEach, expect, it, vi } from "vitest";
import {
  fetchStandardCodePage,
  fetchStandardCodes,
  fetchStandardListCodePage,
} from "../api/standard-code-api";
import { apiFetch } from "@/lib/api/api-client";
vi.mock("@/lib/api/api-client", () => ({ apiFetch: vi.fn() }));
beforeEach(() => {
  vi.clearAllMocks();
});
it("条件なしの全件取得を維持する", () => {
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

it("管理画面の一覧はページと検索条件を渡し、「すべて」では有効・無効を指定しない", () => {
  fetchStandardCodePage({
    query: " 10% ",
    active: "inactive",
    page: 2,
    perPage: 50,
  });
  fetchStandardListCodePage(5, {
    query: "",
    active: "all",
    page: 1,
    perPage: 20,
  });
  const paths = vi.mocked(apiFetch).mock.calls.map(([path]) => path);
  expect(paths).toEqual([
    "/api/v1/standard_masters?page=2&per_page=50&query=10%25&active=false",
    "/api/v1/standard_masters/5/items?page=1&per_page=20",
  ]);
});

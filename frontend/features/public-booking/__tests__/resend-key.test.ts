import { beforeEach, expect, it, vi } from "vitest";

const STORAGE_KEY = "colette:public-booking:resend";
const body = JSON.stringify({
  booking: {
    date: "2026-12-25",
    time: "18:00",
    guest_count: 2,
    name: "予約テスト",
    phone: "09000000000",
  },
});

// 再読み込みを、画面内の値を失ったモジュールの読み直しとして再現する。
async function freshPage() {
  vi.resetModules();
  return import("../resend-key");
}

beforeEach(() => {
  window.sessionStorage.clear();
});

it("再読み込み後も同じ申込み内容には同じ再送キーを使う", async () => {
  const first = await (await freshPage()).resendKeyFor(body);
  const afterReload = await (await freshPage()).resendKeyFor(body);

  expect(afterReload).toBe(first);
  expect(first).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
});

it("内容を変えた申込みと受付確定後の申込みには新しいキーを使う", async () => {
  const page = await freshPage();
  const first = await page.resendKeyFor(body);
  const changed = await page.resendKeyFor(body.replace("18:00", "19:30"));
  expect(changed).not.toBe(first);

  page.forgetResendKey();
  expect(window.sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  expect(await page.resendKeyFor(body.replace("18:00", "19:30"))).not.toBe(
    changed,
  );
});

it("氏名と電話番号をブラウザの保存領域に残さない", async () => {
  await (await freshPage()).resendKeyFor(body);
  const saved = window.sessionStorage.getItem(STORAGE_KEY) ?? "";

  expect(saved).not.toContain("予約テスト");
  expect(saved).not.toContain("09000000000");
  expect(JSON.parse(saved)).toEqual({
    digest: expect.stringMatching(/^[0-9a-f]{64}$/),
    key: expect.any(String),
  });
});

it("保存領域を使えない環境でも同じ画面内の再送は同じキーにする", async () => {
  const page = await freshPage();
  const setItem = vi
    .spyOn(Storage.prototype, "setItem")
    .mockImplementation(() => {
      throw new Error("quota");
    });
  try {
    const first = await page.resendKeyFor(body);
    expect(await page.resendKeyFor(body)).toBe(first);
  } finally {
    setItem.mockRestore();
  }
});

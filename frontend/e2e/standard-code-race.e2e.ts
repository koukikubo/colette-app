import { expect, test } from "@playwright/test";
import { loginOwner } from "./support/login";

test("基本コードをA→B→Aと選び直しても遅いBの応答を表示しない", async ({
  page,
}) => {
  await loginOwner(page);
  const response = await page.request.get("/api/v1/standard_masters");
  expect(response.status()).toBe(200);
  const [a, b] = (await response.json()).data.standard_masters.filter(
    (row: { items: unknown[] }) => row.items.length > 0,
  );
  expect(a).toBeTruthy();
  expect(b).toBeTruthy();
  await page.goto("/standard-codes");
  await page.getByText(a.name, { exact: true }).click();
  await expect(
    page.getByText(`${a.name} に紐づく選択肢を管理します。`, { exact: true }),
  ).toBeVisible();
  const closeOptions = async () => {
    await page.getByRole("button", { name: "閉じる", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  await closeOptions();
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  let arrived!: () => void;
  const requested = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  let delivered!: () => void;
  const handled = new Promise<void>((resolve) => {
    delivered = resolve;
  });
  const marker = "遅延した別カテゴリの選択肢";
  await page.route(
    `**/api/v1/standard_masters/${b.id}/items*`,
    async (route) => {
      const actual = await route.fetch();
      const json = await actual.json();
      json.data.standard_list_masters[0].label = marker;
      arrived();
      await hold;
      // 選び直した時点で画面側が要求を取り消すため、届けられなくてもよい。
      await route.fulfill({ response: actual, json }).catch(() => undefined);
      delivered();
    },
  );
  await page.getByText(b.name, { exact: true }).click();
  await requested;
  await closeOptions();
  await page.getByText(a.name, { exact: true }).click();
  await expect(
    page.getByText(a.items[0].label, { exact: true }).first(),
  ).toBeVisible();
  release();
  await handled;
  await expect(page.getByText(marker, { exact: true })).toHaveCount(0);
  await expect(
    page.getByText(`${a.name} に紐づく選択肢を管理します。`, { exact: true }),
  ).toBeVisible();
});

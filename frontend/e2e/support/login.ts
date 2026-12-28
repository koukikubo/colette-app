import { expect, type Page } from "@playwright/test";

// 試行制限は維持し、独立したブラウザ受入だけが必要に応じて待ってログインする。
export async function loginOwner(page: Page) {
  await page.goto("/login");
  await page.getByRole("combobox", { name: "担当者", exact: true }).click();
  await page.getByRole("option", { name: /E2E管理者/ }).click();
  await page
    .getByLabel("パスワード", { exact: true })
    .fill(process.env.E2E_PASSWORD!);
  await expect(async () => {
    const response = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/v1/staff/login" &&
        r.request().method() === "POST",
    );
    await page.getByRole("button", { name: "ログイン", exact: true }).click();
    expect((await response).status()).toBe(200);
  }).toPass({ intervals: [1000, 5000, 10000], timeout: 75000 });
  await expect(page).toHaveURL(/\/dashboard$/);
}

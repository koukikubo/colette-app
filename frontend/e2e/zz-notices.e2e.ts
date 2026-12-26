import { expect, test, type Page } from "@playwright/test";
async function login(page: Page, name: string, returnTo?: string) {
  await page.goto(
    returnTo ? `/login?return_to=${encodeURIComponent(returnTo)}` : "/login",
  );
  await page.getByRole("combobox", { name: "担当者", exact: true }).click();
  await page.getByRole("option", { name: new RegExp(name) }).click();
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
  if (returnTo)
    await expect(page).toHaveURL(
      new URL(returnTo, process.env.E2E_BASE_URL).href,
    );
  else await expect(page).toHaveURL(/\/dashboard$/);
}
// 合成データ専用DBで、保存応答喪失・別担当者の既読・更新・取消までを実サービスで照合する。
test("社内お知らせを再送・共有し、本人別の未読とカレンダーと取消を維持する", async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page, "E2E管理者");
  await page.getByRole("link", { name: "お知らせ", exact: true }).click();
  await page.getByRole("link", { name: "お知らせを登録", exact: true }).click();
  const title = `E2E共有${Date.now()}`;
  const today = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Asia/Tokyo",
  });
  const tomorrow = new Date(Date.now() + 86400000).toLocaleDateString("sv-SE", {
    timeZone: "Asia/Tokyo",
  });
  await page.getByLabel("件名（必須）").fill(title);
  await page
    .getByLabel("内容（必須）")
    .fill("社長は午後不在です。\n<script>window.bad=1</script>");
  await page.getByLabel("対象日（任意）").fill(today);
  await page
    .getByLabel("リマインド日時（日本時間・任意）")
    .fill(`${tomorrow}T17:00`);
  let lost = false;
  await page.route("**/api/v1/notices", async (route) => {
    if (route.request().method() === "POST" && !lost) {
      lost = true;
      await route.fetch();
      await route.abort("failed");
    } else await route.continue();
  });
  await page.getByRole("button", { name: "保存する", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "保存結果を確認できません" }),
  ).toContainText("保存結果を確認できません");
  await expect(page.getByLabel("件名（必須）")).toBeDisabled();
  await page.getByRole("link", { name: "お知らせ", exact: true }).click();
  await expect(page).toHaveURL(/\/notices\/new$/);
  await expect(
    page.getByText(/保存結果を確認できるまで移動できません/),
  ).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/notices\/new$/);
  await expect(page.getByLabel("件名（必須）")).toBeDisabled();
  await page
    .getByRole("button", { name: "同じ内容で再試行", exact: true })
    .click();
  await expect(page).toHaveURL(/\/notices\/\d+\?saved=1$/);
  const id = Number(new URL(page.url()).pathname.split("/").pop());
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("article").locator("script")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "お知らせ 未読0件", exact: true }),
  ).toBeVisible();
  // 読取だけを401にし、画面上の再認証後に同じ詳細のGETが回復することを確認する。
  let readAttempts = 0;
  await page.route(`**/api/v1/notices/${id}`, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    readAttempts += 1;
    if (readAttempts === 1)
      return route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({
          status: "error",
          message: "ログインが必要です",
          errors: [],
        }),
      });
    await route.continue();
  });
  await page.reload();
  const reauthentication = page
    .getByRole("dialog")
    .filter({ hasText: "セッションの再認証" });
  await reauthentication
    .getByLabel("パスワード")
    .fill(process.env.E2E_PASSWORD!);
  // 同じ担当者の実際のログイン制限は維持し、429の場合だけ解除を待つ。
  await expect(async () => {
    const loginResponse = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/v1/staff/login" &&
        response.request().method() === "POST",
    );
    await reauthentication
      .getByRole("button", { name: "再認証して戻る" })
      .click();
    expect((await loginResponse).status()).toBe(200);
  }).toPass({ intervals: [1000, 5000, 10000], timeout: 75000 });
  await expect(reauthentication).not.toBeVisible();
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  expect(readAttempts).toBeGreaterThanOrEqual(2);
  await page.unroute(`**/api/v1/notices/${id}`);
  const audit = await page.request.get(`/api/v1/notices/${id}/history`);
  expect((await audit.json()).data.pagination.total_count).toBe(1);
  await page.screenshot({
    path: "test-results/notices-detail-desktop.png",
    animations: "disabled",
  });
  await page.goto(`/reservations/calendar?date=${today}`);
  await expect(
    page.getByRole("link", { name: title, exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: title, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/notices/${id}$`));

  const reader = await browser.newContext({
    baseURL: process.env.E2E_BASE_URL,
    viewport: { width: 390, height: 844 },
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
  });
  try {
    const other = await reader.newPage();
    await login(other, "E2E閲覧担当者");
    await other
      .getByRole("button", { name: "お知らせ 未読1件", exact: true })
      .press("Enter");
    await other
      .getByRole("menuitem", { name: new RegExp(title) })
      .press("Enter");
    await expect(
      other.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
    await expect(
      other.getByRole("button", { name: "お知らせ 未読0件", exact: true }),
    ).toBeVisible();
    await expect(
      other.getByRole("button", { name: "内容を編集", exact: true }),
    ).toHaveCount(0);
    expect(
      await other.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    await other.screenshot({
      path: "test-results/notices-detail-mobile.png",
      animations: "disabled",
    });

    await page.getByRole("button", { name: "内容を編集", exact: true }).click();
    await page.getByLabel("内容（必須）").fill("更新した本日の注意事項");
    await page.getByRole("button", { name: "保存する", exact: true }).click();
    await expect(page.getByRole("article")).toContainText(
      "更新した本日の注意事項",
    );
    await other.getByRole("button", { name: /お知らせ 未読/ }).click();
    await expect(other.getByText("更新あり", { exact: true })).toBeVisible();
    await other.getByRole("menuitem", { name: new RegExp(title) }).click();
    // 通知の版が変わったら、同じ詳細画面でも新しい本文を自動取得する。
    await expect(other.getByRole("article")).toContainText(
      "更新した本日の注意事項",
    );
    await expect(
      other.getByRole("button", { name: "お知らせ 未読0件", exact: true }),
    ).toBeVisible();

    await page
      .getByRole("button", { name: "お知らせを取り消す", exact: true })
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "確定する", exact: true })
      .click();
    await expect(
      page.getByText("このお知らせは取り消されています。", { exact: true }),
    ).toBeVisible();
    await other.goto("/notices?state=canceled");
    await expect(
      other.getByRole("link", { name: new RegExp(title) }),
    ).toBeVisible();
    await expect(
      other.getByRole("link", { name: "お知らせを登録", exact: true }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "取消を戻す", exact: true }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "確定する", exact: true })
      .click();
    await expect(
      page.getByText("このお知らせは取り消されています。", { exact: true }),
    ).toHaveCount(0);
    // ログインページを経由しても、お知らせ詳細のクエリと位置を保持する。
    await page.context().clearCookies();
    await login(page, "E2E管理者", `/notices/${id}?state=published#body`);
    await expect(
      page.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
  } finally {
    await reader.close();
  }
});

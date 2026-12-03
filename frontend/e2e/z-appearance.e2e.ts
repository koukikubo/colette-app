import { expect, test, type Page } from "@playwright/test";

const storageKey = "colette-accent-v1";
const colors = [
  ["blue", "青（標準）"],
  ["teal", "青緑"],
  ["green", "緑"],
  ["violet", "紫"],
  ["rose", "ローズ"],
  ["amber", "琥珀"],
] as const;

// 色名や見本だけでなく、実際のCSSを解決した文字と背景のコントラストを測る。
async function tokenContrast(
  page: Page,
  foreground: string,
  background: string,
) {
  return page.evaluate(
    ({ foreground, background }) => {
      const probe = document.createElement("span");
      probe.style.color = `var(${foreground})`;
      probe.style.backgroundColor = `var(${background})`;
      document.body.append(probe);
      const style = getComputedStyle(probe);
      function luminance(value: string) {
        const rgb = value
          .match(/[\d.]+/g)!
          .slice(0, 3)
          .map(Number)
          .map((v) => {
            const channel = v / 255;
            return channel <= 0.04045
              ? channel / 12.92
              : ((channel + 0.055) / 1.055) ** 2.4;
          });
        return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
      }
      const a = luminance(style.color),
        b = luminance(style.backgroundColor);
      probe.remove();
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    },
    { foreground, background },
  );
}

async function openSettings(page: Page) {
  await page.getByRole("button", { name: /E2E管理者/ }).click();
  await page.getByRole("menuitem", { name: "表示設定", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "表示設定" })).toBeVisible();
}

test("配色を選択・復元し、ログアウトでも保持して入力・意味のある色を維持する", async ({
  page,
  context,
}) => {
  const hydrationErrors: string[] = [];
  page.on("console", (message) => {
    if (/hydrat|did not match/i.test(message.text()))
      hydrationErrors.push(message.text());
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/login");
  await page.getByRole("combobox", { name: "担当者", exact: true }).click();
  await page.getByRole("option", { name: /E2E管理者/ }).click();
  await page
    .getByLabel("パスワード", { exact: true })
    .fill(process.env.E2E_PASSWORD!);
  // 追加の受入確認でもログイン制限を緩めず、必要なら待って再試行する。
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
  await page
    .getByRole("heading", { name: "予約・キャンセルの前年比較" })
    .waitFor();
  const dangerBefore = await page
    .locator("html")
    .evaluate((el) => getComputedStyle(el).getPropertyValue("--destructive"));
  await openSettings(page);
  for (const [id, label] of colors) {
    await page.getByRole("radio", { name: label, exact: true }).check();
    await expect(page.locator("html")).toHaveAttribute("data-accent", id);
    for (const dark of [false, true]) {
      await page
        .locator("html")
        .evaluate((el, dark) => el.classList.toggle("dark", dark), dark);
      expect(
        await tokenContrast(page, "--primary-foreground", "--primary"),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        await tokenContrast(
          page,
          "--sidebar-accent-foreground",
          "--sidebar-accent",
        ),
      ).toBeGreaterThanOrEqual(4.5);
    }
  }
  await page.locator("html").evaluate((el) => el.classList.remove("dark"));
  await page.getByRole("radio", { name: "紫", exact: true }).check();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "violet");
  await page.screenshot({
    path: "test-results/appearance-desktop.png",
    animations: "disabled",
  });
  await page.getByRole("button", { name: "閉じる", exact: true }).click();
  await expect(page.getByRole("button", { name: /E2E管理者/ })).toBeFocused();
  expect(
    await page
      .locator("html")
      .evaluate((el) => getComputedStyle(el).getPropertyValue("--destructive")),
  ).toBe(dangerBefore);
  await expect(
    page
      .getByRole("list", { name: "日別グラフの凡例" })
      .locator("span")
      .first(),
  ).toHaveCSS("background-color", "rgb(104, 68, 154)");
  const dataBefore = await (
    await page.request.get("/api/v1/dashboard_analytics")
  ).json();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "violet");
  expect(
    await (await page.request.get("/api/v1/dashboard_analytics")).json(),
  ).toEqual(dataBefore);

  // 実タッチ入力で日別グラフの選択を検証する。幅変更だけのモバイル確認とは分ける。
  const touchContext = await context.browser()!.newContext({
    baseURL: process.env.E2E_BASE_URL,
    storageState: await context.storageState(),
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
  });
  try {
    const touchPage = await touchContext.newPage();
    await touchPage.goto("/dashboard");
    const dateSelect = touchPage.getByRole("combobox", {
      name: "詳細を見る日付",
    });
    await expect(dateSelect).toBeVisible();
    const lastIndex = (await dateSelect.locator("option").count()) - 1;
    await dateSelect.selectOption(String(lastIndex));
    const firstDay = touchPage.getByText("1日", { exact: true });
    await firstDay.scrollIntoViewIfNeeded();
    const tick = await firstDay.boundingBox();
    const plot = await touchPage.getByRole("application").first().boundingBox();
    expect(tick).not.toBeNull();
    expect(plot).not.toBeNull();
    await touchPage.touchscreen.tap(
      tick!.x + tick!.width / 2,
      plot!.y + plot!.height / 2,
    );
    await expect(dateSelect).toHaveValue("0");
    await touchPage.screenshot({
      path: "test-results/appearance-touch-chart.png",
      animations: "disabled",
    });
  } finally {
    await touchContext.close();
  }

  // 同じブラウザの別タブに反映。別端末向けのアカウント設定にはしない。
  const other = await context.newPage();
  await other.goto("/customers");
  await expect(other.locator("html")).toHaveAttribute("data-accent", "violet");
  await openSettings(page);
  await page.getByRole("radio", { name: "青緑", exact: true }).check();
  await expect(other.locator("html")).toHaveAttribute("data-accent", "teal");
  await page.keyboard.press("Escape");
  await other.close();

  await page.goto("/customers");
  const input = page.getByRole("searchbox", { name: "顧客検索キーワード" });
  await input.fill("未保存の検索入力");
  await openSettings(page);
  await page.getByRole("radio", { name: "琥珀", exact: true }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(
    page.getByRole("radio", { name: "ローズ", exact: true }),
  ).toBeChecked();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: "test-results/appearance-mobile.png",
    animations: "disabled",
  });
  await page.getByRole("button", { name: "標準に戻す" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-accent", "blue");
  await page.keyboard.press("Escape");
  await expect(input).toHaveValue("未保存の検索入力");
  // モバイルでも、サイドメニューから同じ表示設定を開ける。
  await page
    .getByRole("button", { name: "メニューを開閉", exact: true })
    .click();
  await openSettings(page);
  await expect(
    page.getByRole("radio", { name: "青（標準）", exact: true }),
  ).toBeChecked();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1280, height: 900 });
  await openSettings(page);
  await page.getByRole("radio", { name: "青緑", exact: true }).check();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /E2E管理者/ }).click();
  await page.getByRole("button", { name: "ログアウト", exact: true }).click();
  // 元画面のreturn_toを保持する既存認証仕様も許容する。
  await expect.poll(() => new URL(page.url()).pathname).toBe("/login");
  await expect(page.locator("html")).toHaveAttribute("data-accent", "teal");
  expect(hydrationErrors).toEqual([]);
});

test("保存色をアプリのJS実行前に復元する", async ({ page, context }) => {
  await context.addInitScript(
    (key) => localStorage.setItem(key, "teal"),
    storageKey,
  );
  // アプリのJSを止めても、HTML内の初期化で色が復元される。
  await page.route(/\.js(?:\?|$)/, (route) => route.abort());
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await expect(page.locator("html")).toHaveAttribute("data-accent", "teal");
});

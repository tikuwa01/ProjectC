// 公開の準備(2026-12-10、Q-40〜Q-45): 連絡先・BacDive・プライバシー(出典とライセンスの窓)、404 のページ、頭の情報。

import { expect, test } from "@playwright/test";
import { focus, open, settle } from "./helpers.js";

test("「出典とライセンス」の窓の最初に連絡先: Issues のリンクとアカウントの一言。Esc で閉じても地図は動かない", async ({
  page,
}) => {
  const opened = await open(page);
  await settle(page);
  const before = await focus(page);
  // 右下の行は「出典とライセンス」と版だけ(窓口を右下に足すと狭い画面で縮尺と重なるため、窓の中に置いた)
  await expect(page.getByTestId("build-info").getByRole("button")).toHaveCount(1);

  await page.getByTestId("credits-open").click();
  const credits = page.getByTestId("credits");
  await expect(credits).toBeVisible();
  await expect(page.getByTestId("about")).toBeInViewport();
  const issues = page.getByTestId("about-issues");
  await expect(issues).toHaveAttribute("href", "https://github.com/tikuwa01/ProjectC/issues");
  await expect(issues).toHaveAttribute("target", "_blank");
  await expect(page.getByTestId("about-account-note")).toContainText("GitHub のアカウント");

  await page.getByTestId("credits-close").click();
  await expect(credits).toBeHidden();

  await page.getByTestId("credits-open").click();
  await expect(credits).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(credits).toBeHidden();
  expect(await focus(page)).toBe(before);
  expect(opened.errors).toEqual([]);
});

test("「出典とライセンス」に BacDive とプライバシーの節がある", async ({ page }) => {
  await open(page);
  await page.getByTestId("credits-open").click();
  const credits = page.getByTestId("credits");
  await expect(credits).toBeVisible();
  await expect(credits.getByRole("heading", { name: "BacDive" })).toBeVisible();
  await expect(credits).toContainText("CC BY 4.0");
  await expect(credits).toContainText("10.1093/nar/gkae959");
  await expect(page.getByTestId("credits-privacy")).toBeVisible();
  await expect(credits).toContainText("localStorage");
});

test("頭の情報: 説明文・アイコン・共有の画像", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /ズームイン/);
  await expect(page.locator('link[rel="icon"][type="image/svg+xml"]')).toHaveAttribute("href", "/favicon.svg");
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /\/og\.png$/);
  for (const path of ["/favicon.svg", "/favicon.ico", "/apple-touch-icon.png", "/og.png", "/robots.txt"]) {
    const res = await page.request.get(path);
    expect(res.status(), path).toBe(200);
  }
});

// 本番(Cloudflare)は知らないパスでこのページを 404 で返す。vite preview はアプリを返すので、ページそのものを開いて確かめる。
test("404 のページ: 見出しとトップへのリンク", async ({ page }) => {
  await page.goto("/404.html");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("ページが見つかりません");
  await expect(page.getByTestId("notfound-home")).toHaveAttribute("href", "/");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("詳細パネルが開いている間は右下の行(出典とライセンス・版)を隠し、閉じると戻す", async ({ page }) => {
  // パネルをスクロールすると文字に重なるため(SPEC.md 7章、2026-12-14 ユーザー決定)
  const opened = await open(page, "/?strain=ecoli-k12-mg1655&gene=b2231");
  await expect(page.getByTestId("gene-panel")).toBeVisible();
  await expect(page.getByTestId("build-info")).toBeHidden();

  await page.getByTestId("gene-panel-close").click();
  await expect(page.getByTestId("gene-panel")).toBeHidden();
  await expect(page.getByTestId("build-info")).toBeVisible();
  await expect(page.getByTestId("credits-open")).toBeVisible();
  expect(opened.errors).toEqual([]);
});

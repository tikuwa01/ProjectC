import { expect, test } from "@playwright/test";

test("ページが開き、キャンバスが画面いっぱいに出る", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/");
  await expect(page).toHaveTitle("細菌ゲノム・プラスミド探索ビューア(仮)");

  const canvas = page.getByTestId("map");
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  const viewport = page.viewportSize();
  expect(box && viewport).toBeTruthy();
  expect(Math.round(box!.width)).toBe(viewport!.width);
  expect(Math.round(box!.height)).toBe(viewport!.height);

  // キャンバスの画素数が、画面の大きさ × 画素密度になっている
  const size = await canvas.evaluate((c: HTMLCanvasElement) => ({
    w: c.width,
    h: c.height,
    cw: c.clientWidth,
    ch: c.clientHeight,
    dpr: window.devicePixelRatio,
  }));
  expect(size.w).toBe(Math.round(size.cw * size.dpr));
  expect(size.h).toBe(Math.round(size.ch * size.dpr));

  await expect(page.getByTestId("build-info")).toHaveText(/@/);
  expect(errors).toEqual([]);
});

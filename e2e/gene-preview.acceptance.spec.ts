// 株の視点で遺伝子名を押したとき、1回目は詳細だけ(下見)、2回目でフォーカス(SPEC.md 3章・5章 F-03)。
// パソコン、スマートフォン縦、スマートフォン横の3通りで流す(playwright.config.ts)。

import { expect, type Page, test } from "@playwright/test";
import { bodyCenter, camera, focus, type LabelInfo, labels, MG, open, press, settle } from "./helpers.js";

const SYN = "synechocystis-pcc6803";
const panel = (page: Page) => page.getByTestId("gene-panel");
const focusButton = (page: Page) => page.getByTestId("gene-panel-focus");
const symbol = (page: Page) => page.locator(".gene-panel-symbol");
/** 太字(注目中・下見中)で描いているラベルの遺伝子名。なければ null */
const focusedSymbols = (page: Page) =>
  page
    .locator('[data-testid="gene-labels"] li[data-kind="label"][data-focused="true"]')
    .evaluateAll((lis: HTMLElement[]) => lis[0]?.dataset.symbols ?? null);

async function toStrain(page: Page, strain = MG) {
  await open(page);
  await settle(page);
  await press(page, await bodyCenter(page, strain));
  await expect.poll(() => focus(page)).toBe(`strain:${strain}`);
  await settle(page);
}

/** 詳細パネルが出ても隠れない所にある、1つだけの遺伝子のラベル(パソコン・横向きは右、縦長は下にパネルが出る) */
async function freeLabels(page: Page): Promise<LabelInfo[]> {
  const vp = page.viewportSize()!;
  const side = vp.width >= 768;
  const list = (await labels(page)).filter(
    (l) =>
      l.symbols.length === 1 &&
      l.origin === "detailed" &&
      (side ? l.box.x + l.box.w < vp.width - 380 : l.box.y + l.box.h < vp.height * 0.55 - 20),
  );
  expect(list.length).toBeGreaterThanOrEqual(2);
  return list;
}

test.describe("遺伝子の下見(株の視点で1回目は詳細だけ、2回目で寄る)", () => {
  test.use({ reducedMotion: "reduce" });

  test("1回目は詳細だけ出て、カメラ・URL・履歴は変わらない。同じ名前をもう一度押すと寄る", async ({ page }) => {
    await toStrain(page);
    const [l] = await freeLabels(page);
    const cam = await camera(page);
    const url = page.url();
    const history = await page.evaluate(() => window.history.length);

    await press(page, l!);
    await expect(panel(page)).toBeVisible();
    await expect(symbol(page)).toHaveText(l!.symbols[0]!);
    await expect(focusButton(page)).toBeVisible();
    await settle(page);
    expect(await camera(page)).toEqual(cam);
    expect(page.url()).toBe(url);
    expect(await page.evaluate(() => window.history.length)).toBe(history);
    expect(await focus(page)).toBe(`strain:${MG}`);
    // 下見中の名前は太字(注目中と同じ扱い)
    await expect.poll(() => focusedSymbols(page)).toBe(l!.symbols[0]);

    // 2回目: 同じ名前で寄る。URL に gene が入り、履歴が1つ増える
    await press(page, l!);
    await expect.poll(() => focus(page)).toMatch(/^gene:/);
    await expect(page).toHaveURL(/&gene=/);
    await expect(focusButton(page)).toHaveCount(0);
    await expect(panel(page)).toBeVisible();
    await settle(page);
    expect((await camera(page)).k).toBeGreaterThan(cam.k * 10);

    // 「戻る」で株の視点へ
    await page.getByTestId("back").click();
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await expect(panel(page)).toHaveCount(0);
  });

  test("「この遺伝子へ寄る」でも寄る", async ({ page }) => {
    await toStrain(page);
    const [l] = await freeLabels(page);
    await press(page, l!);
    await focusButton(page).click();
    await expect.poll(() => focus(page)).toMatch(/^gene:/);
    await expect(page).toHaveURL(/&gene=/);
  });

  test("別の名前を押すと、寄らずに下見が切り替わる", async ({ page }) => {
    await toStrain(page);
    const [a, b] = await freeLabels(page);
    const cam = await camera(page);
    await press(page, a!);
    await expect(symbol(page)).toHaveText(a!.symbols[0]!);
    await press(page, b!);
    await expect(symbol(page)).toHaveText(b!.symbols[0]!);
    await settle(page);
    expect(await focus(page)).toBe(`strain:${MG}`);
    expect(await camera(page)).toEqual(cam);
  });

  test("×・Esc・ラベルでない所を押すと、下見を閉じる(注目点は株のまま)", async ({ page }) => {
    await toStrain(page);
    const [l] = await freeLabels(page);

    await press(page, l!);
    await expect(panel(page)).toBeVisible();
    await page.getByTestId("gene-panel-close").click();
    await expect(panel(page)).toHaveCount(0);

    await press(page, l!);
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    expect(await focus(page)).toBe(`strain:${MG}`);

    await press(page, l!);
    await expect(panel(page)).toBeVisible();
    // 菌の体(環の内側。ラベルのない所)
    await press(page, await bodyCenter(page, MG));
    await expect(panel(page)).toHaveCount(0);
    expect(await focus(page)).toBe(`strain:${MG}`);
    await expect.poll(() => focusedSymbols(page)).toBeNull();
  });

  test("Esc は、タグの一覧 → 下見 → 「戻る」の順に効く", async ({ page }) => {
    await toStrain(page);
    const [l] = await freeLabels(page);
    await press(page, l!);
    await expect(panel(page)).toBeVisible();
    await page.getByTestId("tag-button").click();
    await expect(page.getByTestId("tag-panel")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.getByTestId("tag-panel")).toHaveCount(0);
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    expect(await focus(page)).toBe(`strain:${MG}`);
    await page.keyboard.press("Escape");
    await expect.poll(() => focus(page)).toBe("list");
  });

  test("次の菌へ移ると、下見を閉じる", async ({ page }) => {
    await toStrain(page);
    const [l] = await freeLabels(page);
    await press(page, l!);
    await expect(panel(page)).toBeVisible();
    await page.getByTestId("strain-next").click();
    await expect.poll(() => focus(page)).toBe(`strain:${SYN}`);
    await expect(panel(page)).toHaveCount(0);
  });

  test("下見中にタグで絞り込んでも、下見は閉じない", async ({ page }) => {
    await toStrain(page);
    const [l] = await freeLabels(page);
    await press(page, l!);
    await expect(symbol(page)).toHaveText(l!.symbols[0]!);
    await page.getByTestId("tag-button").click();
    await page.locator('.tag-chip[data-tag="ラクトース分解"]').click();
    await page.getByTestId("tag-close").click();
    await expect(symbol(page)).toHaveText(l!.symbols[0]!);
    expect(await focus(page)).toBe(`strain:${MG}`);
  });
});

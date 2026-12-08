// 引いたときの注目点(Q-20 案B。SPEC.md 4章): 手で引いて境目を越えたら注目点を親へ戻す。
// 寄っても進めない・パンでは変えない・カメラは動かさない。パソコン、スマートフォン縦・横の3通りで流す。

import { expect, type Page, test } from "@playwright/test";
import {
  bodyCenter,
  camera,
  drag,
  focus,
  MG,
  open,
  press,
  pressGene,
  settle,
  showBySearch,
  waitLabel,
  zoomAt,
} from "./helpers.js";

const panel = (page: Page) => page.getByTestId("gene-panel");
/** 地図の見えている部分の真ん中(縦長はパネルの上、パソコンはパネルの左) */
function mapCenter(page: Page) {
  const vp = page.viewportSize()!;
  return vp.width >= 768 ? { x: (vp.width - 360) / 2, y: vp.height / 2 } : { x: vp.width / 2, y: vp.height * 0.3 };
}
/** 1px あたりの塩基数が今の何倍になるまで引くか(遺伝子の視点からの倍率で指定) */
async function zoomOutBy(page: Page, factor: number) {
  await zoomAt(page, mapCenter(page), 1 / factor);
}
/** 引く操作のあと、ズームの終わり(ホイールが止まって少しあと)の判定を待つ */
async function idle(page: Page) {
  await page.waitForTimeout(400);
}

async function toGeneByClicks(page: Page) {
  await open(page);
  await settle(page);
  await press(page, await bodyCenter(page, MG));
  await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
  await settle(page);
  // 株の視点は「探す」かタグで選ぶまで遺伝子が出ない(P5-1b)。探す文字は URL に入らない
  await showBySearch(page, "gyrA");
  await pressGene(page, await waitLabel(page, "gyrA"));
  await settle(page);
  await expect(panel(page)).toBeVisible();
}

test.describe("Q-20: 引いたら注目点を親へ戻す", () => {
  test.use({ reducedMotion: "reduce" });

  test("遺伝子から少し引いても変わらない。灰色の遺伝子が消えてさらに引くと株になり、ブラウザの「戻る」で一覧へ", async ({
    page,
  }) => {
    await toGeneByClicks(page);
    await zoomOutBy(page, 2);
    await idle(page);
    expect(await focus(page)).toMatch(/^gene:/);
    await expect(panel(page)).toBeVisible();

    await zoomOutBy(page, 30);
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await expect(panel(page)).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}$`));
    await expect(page.getByTestId("back")).toHaveText(/一覧/);
    // カメラは引いた所のまま(株の視点へ動かない)
    const cam = await camera(page);
    await page.waitForTimeout(300);
    expect(await camera(page)).toEqual(cam);

    // 履歴を1つ戻しているので、ブラウザの「戻る」で一覧へ(株が2回続かない)
    await page.goBack();
    await expect.poll(() => focus(page)).toBe("list");
  });

  test("一気に引くと一覧まで戻る。「タグ」「名前:」も消える", async ({ page }) => {
    await toGeneByClicks(page);
    await zoomAt(page, mapCenter(page), 1e-6);
    await expect.poll(() => focus(page)).toBe("list");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("tag-button")).toHaveCount(0);
    await expect(page.getByTestId("display-button")).toHaveCount(0);
    await expect(panel(page)).toHaveCount(0);
  });

  test("URL から開いた遺伝子でも、引くと株になる(履歴は増えない)", async ({ page }) => {
    await open(page, `/?strain=${MG}&gene=b2231`);
    await settle(page);
    const before = await page.evaluate(() => window.history.length);
    await zoomOutBy(page, 60);
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}$`));
    expect(await page.evaluate(() => window.history.length)).toBe(before);
  });

  test("株の視点から少し引いても株のまま。1.5倍を越えて引くと一覧", async ({ page }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    await zoomOutBy(page, 1.3);
    await idle(page);
    expect(await focus(page)).toBe(`strain:${MG}`);
    await zoomOutBy(page, 1.5);
    await expect.poll(() => focus(page)).toBe("list");
  });

  test("寄っても進めない。パンでは変えない", async ({ page }) => {
    await open(page);
    await settle(page);
    await zoomAt(page, await bodyCenter(page, MG), 6);
    await idle(page);
    expect(await focus(page)).toBe("list");

    await open(page, `/?strain=${MG}`);
    await settle(page);
    const vp = page.viewportSize()!;
    await drag(page, { x: vp.width / 2, y: vp.height / 2 }, vp.width * 0.4, 0);
    await idle(page);
    expect(await focus(page)).toBe(`strain:${MG}`);
  });

  test("「戻る」ボタンのアニメーションでは、途中で境目を越えても1段だけ戻る", async ({ page }) => {
    await toGeneByClicks(page);
    await page.getByTestId("back").click();
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await settle(page);
    await idle(page);
    expect(await focus(page)).toBe(`strain:${MG}`);
  });
});

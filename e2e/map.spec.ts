// 細菌一覧(L0)と、自由なパン・ズーム(F-02)の画面のテスト。パソコンとスマートフォン(タッチ)の両方で流す。

import { expect, type Page, test } from "@playwright/test";
import {
  bodyRect as body,
  camera,
  chromosome,
  isMobile,
  MANY_STRAINS,
  open as openPage,
  pixel,
  swipe,
  pinch,
} from "./helpers.js";

const MESSAGE = "この細菌のデータは準備中です";
/** 準備中の枠は、本物の一覧からは外した(P5-2 の3株が入ったため。2026-12-08)。作りは残すので、
 * 架空の10株のテスト専用ページ(tests/fixtures/many-strains.json の s10)で確かめ続ける */
const PLACEHOLDER = "test-fictional-s10";
const openPlaceholder = async (page: Page) => (await openPage(page, MANY_STRAINS)).errors;

/** 縦の短い範囲に、環の線(暗い色)があるか */
async function darkLineNear(page: Page, x: number, y: number, range = 4): Promise<boolean> {
  for (let dy = -range; dy <= range; dy += 0.5) {
    const [r, g, b] = await pixel(page, x, y + dy);
    if (r! + g! + b! < 450) return true;
  }
  return false;
}

const open = async (page: Page) => (await openPage(page)).errors;

test("一覧(L0): 5株が画面に収まり、どの体も描かれる(準備中の枠はもうない)", async ({ page }) => {
  const errors = await open(page);
  const vp = page.viewportSize()!;
  const strains = [
    "ecoli-k12-mg1655",
    "synechocystis-pcc6803",
    "bsubtilis-168",
    "saureus-nctc8325",
    "synechococcus-pcc7942",
  ];
  await expect(page.locator('[data-testid="bacteria"] li')).toHaveCount(strains.length);
  const background = await pixel(page, 2, 2);
  for (const s of strains) {
    const [x, y, w, h] = await body(page, s);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(x! + w!).toBeLessThanOrEqual(vp.width);
    expect(y! + h!).toBeLessThanOrEqual(vp.height);
    // 体の中(環から外れた、体の右寄りの位置)は背景と違う色
    expect(await pixel(page, x! + w! * 0.75, y! + h! * 0.2)).not.toEqual(background);
  }
  // MG1655 の環の線が描かれている(環の上端)
  const { cx, cy, r } = await chromosome(page);
  expect(await darkLineNear(page, cx, cy - r)).toBe(true);
  expect(errors).toEqual([]);
});

test("ドラッグ(スマートフォンは1本指)でパンできる(F-02)", async ({ page }) => {
  await open(page);
  const vp = page.viewportSize()!;
  const before = await body(page, "ecoli-k12-mg1655");
  const from = { x: vp.width / 2, y: vp.height * 0.85 };
  const [dx, dy] = [120, -60];
  if (isMobile(page)) {
    await swipe(page, from, dx, dy);
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + dx, from.y + dy, { steps: 10 });
    await page.mouse.up();
  }
  await expect.poll(async () => (await body(page, "ecoli-k12-mg1655"))[0]! - before[0]!).toBeCloseTo(dx, 0);
  const after = await body(page, "ecoli-k12-mg1655");
  expect(after[1]! - before[1]!).toBeCloseTo(dy, 0);
  expect(after[2]).toBeCloseTo(before[2]!, 6); // 大きさは変わらない
});

test("ホイール(スマートフォンは2本指のピンチ)で、指やカーソルの位置を中心にズームできる(F-02)", async ({ page }) => {
  await open(page);
  const vp = page.viewportSize()!;
  const at = { x: Math.round(vp.width * 0.3), y: Math.round(vp.height * 0.5) };
  const c0 = await camera(page);
  const world = { x: (at.x - c0.x) / c0.k, y: (at.y - c0.y) / c0.k };
  if (isMobile(page)) {
    await pinch(page, at, 60, 240);
  } else {
    await page.mouse.move(at.x, at.y);
    await page.mouse.wheel(0, -500);
  }
  await expect.poll(async () => (await camera(page)).k / c0.k).toBeGreaterThan(1.5);
  const c1 = await camera(page);
  // ズームの中心にあったワールドの点は、ほぼ同じ画面の位置にある
  expect(Math.abs(world.x * c1.k + c1.x - at.x)).toBeLessThan(2);
  expect(Math.abs(world.y * c1.k + c1.y - at.y)).toBeLessThan(2);
});

test("1万倍・最大倍率(3万倍)まで拡大しても、環の線が正しい位置に描かれる", async ({ page }) => {
  await open(page);
  const rel = async () => {
    const c = await camera(page);
    return c.k / c.fitK;
  };
  const zoomOnRing = async () => {
    // 環の上端にカーソルを置き直してから拡大する(カーソルは整数の px なので、毎回置き直す)
    const { cx, cy, r } = await chromosome(page);
    await page.mouse.move(Math.round(cx), Math.round(cy - r));
    const k = (await camera(page)).k;
    await page.mouse.wheel(0, -1000);
    await expect.poll(async () => (await camera(page)).k).not.toBe(k);
  };
  const checkRing = async () => {
    const { cx, cy, r } = await chromosome(page);
    const vp = page.viewportSize()!;
    // 画面の左・真ん中・右で、円の式から計算した位置に線がある(曲がり具合も含めて)
    for (const x of [vp.width * 0.1, vp.width * 0.5, vp.width * 0.9]) {
      const dx = x - cx;
      const y = cy - Math.sqrt(r * r - dx * dx);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(vp.height);
      expect(await darkLineNear(page, x, y)).toBe(true);
    }
    // 線から離れた場所には線がない(体の塗りの色)
    expect(await darkLineNear(page, cx, cy - r + 40, 2)).toBe(false);
  };

  while ((await rel()) < 10_000) await zoomOnRing();
  expect(await rel()).toBeGreaterThanOrEqual(10_000);
  await checkRing();

  for (let i = 0; i < 4 && (await rel()) < 30_000 - 1; i++) await zoomOnRing().catch(() => undefined);
  expect(await rel()).toBeCloseTo(30_000, 0);
  await checkRing();
});

test("準備中の枠に触れると「この細菌のデータは準備中です」と出る。ズームはしない", async ({ page }) => {
  await openPlaceholder(page);
  const [x, y, w, h] = await body(page, PLACEHOLDER);
  const center = { x: x! + w! / 2, y: y! + h! / 2 };
  const k = (await camera(page)).k;
  if (isMobile(page)) await page.touchscreen.tap(center.x, center.y);
  else await page.mouse.click(center.x, center.y);
  await expect(page.getByTestId("map-message")).toHaveText(MESSAGE);
  expect((await camera(page)).k).toBe(k);
  // 少しして消える
  await expect(page.getByTestId("map-message")).toHaveCount(0, { timeout: 5000 });
});

test("パソコン: 準備中の枠にマウスを乗せるとメッセージが出る", async ({ page }) => {
  test.skip(isMobile(page), "マウスのない端末");
  await openPlaceholder(page);
  const [x, y, w, h] = await body(page, PLACEHOLDER);
  await page.mouse.move(x! + w! / 2, y! + h! / 2);
  await expect(page.getByTestId("map-message")).toHaveText(MESSAGE);
});

test("スマートフォン: 準備中の枠の上からなぞったときは、メッセージを出さない", async ({ page }) => {
  test.skip(!isMobile(page), "タッチの端末だけ");
  await openPlaceholder(page);
  const [x, y, w, h] = await body(page, PLACEHOLDER);
  const before = await body(page, PLACEHOLDER);
  await swipe(page, { x: x! + w! / 2, y: y! + h! / 2 }, 80, 0);
  await expect.poll(async () => (await body(page, PLACEHOLDER))[0]! - before[0]!).toBeCloseTo(80, 0);
  await page.waitForTimeout(400);
  await expect(page.getByTestId("map-message")).toHaveCount(0);
});

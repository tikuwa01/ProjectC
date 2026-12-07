// 遺伝子のレベル(L2)と詳細パネルの画面のテスト(PLAN.md P2 T6、F-03、Q-13)。パソコンとスマートフォンの両方で流す。

import { expect, type Page, test } from "@playwright/test";
import {
  bodyCenter,
  camera as cameraOf,
  chromosome,
  focus,
  isMobile,
  labels,
  MG,
  MG_LENGTH as LENGTH,
  open,
  pixel as pixelAt,
  pointOnChromosome as pointAt,
  press,
  pressGene,
  settle,
  showBySearch,
  waitLabel,
} from "./helpers.js";

const cameraText = async (page: Page) => JSON.stringify(await cameraOf(page));
const body = (page: Page) => bodyCenter(page);
const pixel = (page: Page, p: { x: number; y: number }) => pixelAt(page, p.x, p.y);

const dark = (rgb: number[]) => rgb[0]! + rgb[1]! + rgb[2]! < 360;

/** 株の視点へ寄る(最初は一覧)。gene を渡すと、その名前を「探す」で出す(P5-1b: 株の視点は選ぶまで遺伝子が出ない) */
async function toStrain(page: Page, gene?: string) {
  await press(page, await body(page));
  await settle(page);
  if (gene) await showBySearch(page, gene);
}

test("F-03: 遺伝子の名前を押すと、その遺伝子へ寄り、詳細パネルが出る。遺伝子はパネルに隠れない", async ({ page }) => {
  const { errors } = await open(page);
  await toStrain(page, "gyrA");
  await expect(page.getByTestId("gene-panel")).toHaveCount(0);
  await pressGene(page, await waitLabel(page, "gyrA"));
  await expect(page).toHaveURL(/gene=b2231/);
  await settle(page);

  const panel = page.getByTestId("gene-panel");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("gyrA");
  await expect(panel).toContainText("DNAジャイレース サブユニットA");
  await expect(panel).toContainText("キノロン系抗菌薬");
  await expect(panel).toContainText("b2231");
  await expect(panel).toContainText("2,336,793–2,339,420 / −鎖 / 2,628 bp");
  await expect(panel).toContainText("P0AES4");
  await expect(page.getByTestId("gene-panel-origin")).toHaveText("手書きの説明");
  await expect(panel.getByRole("button", { name: "詳細を閉じる" })).toBeVisible();

  // 遺伝子の中心が画面の中にあり、パネルの外にある
  const g = await pointAt(page, (2_336_793 + 2_339_420) / 2);
  const box = (await panel.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(g.x).toBeGreaterThan(0);
  expect(g.y).toBeGreaterThan(0);
  if (isMobile(page)) {
    expect(box.y).toBeGreaterThan(vp.height / 2);
    expect(g.y).toBeLessThan(box.y - 24);
  } else {
    expect(box.x).toBeGreaterThan(vp.width / 2);
    expect(g.x).toBeLessThan(box.x - 24);
  }
  // 注目している遺伝子のラベルの印
  await expect(page.locator('[data-testid="gene-labels"] li[data-focused="true"]')).toHaveAttribute(
    "data-symbols",
    "gyrA",
  );
  expect(errors).toEqual([]);
});

test("周辺の遺伝子: L1 では読まず出さない(探すまで)。L2 では灰色で出て、押すとその遺伝子へ移る(P3 タスク3から)", async ({
  page,
}) => {
  const { errors, neighborRequests } = await open(page);
  await toStrain(page);
  // 最初の表示と株の視点では、軽いファイルを取りに行かず、遺伝子のラベルもない
  expect(neighborRequests).toEqual([]);
  await expect(page.locator('[data-testid="gene-labels"] li[data-kind="label"]')).toHaveCount(0);

  // 「探す」で出して寄る(探すときに、軽いファイルを読む。同じファイルは1回だけ)
  await showBySearch(page, "gyrA");
  await pressGene(page, await waitLabel(page, "gyrA"));
  await settle(page);
  expect(neighborRequests.filter((u) => u.endsWith("/neighbors/NC_000913.3.json"))).toHaveLength(1);
  expect(new Set(neighborRequests).size).toBe(neighborRequests.length);
  // 探す文字を解除すると(絞り込みがなくなり)、寄った所の遺伝子が全部出る
  await page.getByTestId("search-clear").click();
  await settle(page);
  // gyrA のまわりに、初期データにない遺伝子の名前(灰色)が並ぶ
  await expect.poll(async () => (await labels(page)).filter((l) => l.origin === "neighbor").length).toBeGreaterThan(1);
  // 詳細パネル(パソコンは右、スマホは下)と左上の部品に隠れていない名前
  const vp = page.viewportSize()!;
  const free = vp.width >= 768 ? vp.width - 360 : vp.width;
  const bottom = vp.width >= 768 ? vp.height - 20 : vp.height - Math.min(vp.height * 0.45, 360) - 20;
  const neighbor = (await labels(page)).find(
    (l) => l.origin === "neighbor" && l.x > 20 && l.x < free - 20 && l.y > 120 && l.y < bottom,
  )!;
  expect(neighbor).toBeDefined();

  // 周辺の遺伝子の名前を押すと、その遺伝子へフォーカスし、URL もその遺伝子の番号になる(SPEC.md 7章)
  await press(page, neighbor);
  await expect.poll(() => focus(page)).toMatch(/^gene:ncbi:b\d+$/);
  await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}&gene=b\\d+$`));
  await expect(page.locator(".gene-panel-symbol")).toHaveText(neighbor.symbols[0]!);
  expect(errors).toEqual([]);
});

test.describe("パネルの開け閉め", () => {
  test.use({ reducedMotion: "reduce" });

  test("× で閉じてもカメラと URL は変わらない。同じ名前を押すとまた開く。「戻る」で閉じる", async ({ page }) => {
    await open(page);
    await toStrain(page, "gyrA");
    await pressGene(page, await waitLabel(page, "gyrA"));
    await settle(page);
    const panel = page.getByTestId("gene-panel");
    await expect(panel).toBeVisible();
    const cam = await cameraText(page);
    const url = page.url();

    await page.getByTestId("gene-panel-close").click();
    await expect(panel).toHaveCount(0);
    await page.waitForTimeout(200);
    expect(await cameraText(page)).toBe(cam);
    expect(page.url()).toBe(url);
    expect(await focus(page)).toMatch(/^gene:/);

    // 遺伝子の視点なので、1回で開く
    await press(page, await waitLabel(page, "gyrA"));
    await expect(panel).toBeVisible();
    expect(page.url()).toBe(url);

    await page.getByTestId("back").click();
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await expect(panel).toHaveCount(0);
    // ブラウザの「進む」で遺伝子へ戻ると、また開く
    await page.goForward();
    await expect.poll(() => focus(page)).toMatch(/^gene:/);
    await expect(panel).toBeVisible();
  });

  test("URL から遺伝子を開くと、詳細パネルが出る", async ({ page }) => {
    const { errors } = await open(page, `/?strain=${MG}&gene=b0344`);
    await expect(page.getByTestId("gene-panel")).toContainText("lacZ");
    await expect(page.getByTestId("gene-panel")).toContainText("363,231–366,305 / −鎖 / 3,075 bp");
    expect(errors).toEqual([]);
  });
});

test.describe("鎖の向きの矢印", () => {
  test.use({ reducedMotion: "reduce" });

  /**
   * 注目している遺伝子の帯(太さ 12px。+鎖は環の外側、−鎖は内側)の両端の少し内側を、
   * 帯の太さの真ん中から ±3.5px の所で調べる。矢じりの側は細くなるので塗られず、反対の端は塗られている。
   */
  async function ends(page: Page, start: number, end: number, strand: "+" | "-") {
    const mid = strand === "+" ? 6 : -6;
    const c = await chromosome(page);
    const inset = (2 / (2 * Math.PI * c.r)) * LENGTH; // 2px ぶんの塩基
    const at = async (bp: number) => [
      dark(await pixel(page, await pointAt(page, bp, mid - 3.5))),
      dark(await pixel(page, await pointAt(page, bp, mid + 3.5))),
    ];
    return { startSide: await at(start + inset), endSide: await at(end + 1 - inset) };
  }

  test("lacZ(−鎖)は座標の小さい側、dnaE(+鎖)は大きい側が矢じり", async ({ page }) => {
    await open(page, `/?strain=${MG}&gene=b0344`);
    await settle(page);
    const lacZ = await ends(page, 363_231, 366_305, "-");
    expect(lacZ.startSide).toEqual([false, false]);
    expect(lacZ.endSide).toEqual([true, true]);

    await page.goto(`/?strain=${MG}&gene=b0184`);
    await settle(page);
    const dnaE = await ends(page, 205_126, 208_608, "+");
    expect(dnaE.startSide).toEqual([true, true]);
    expect(dnaE.endSide).toEqual([false, false]);
  });
});

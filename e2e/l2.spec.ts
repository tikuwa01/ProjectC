// 遺伝子のレベル(L2)と詳細パネルの画面のテスト(PLAN.md P2 T6、F-03、Q-13)。パソコンとスマートフォンの両方で流す。

import { expect, type Page, test } from "@playwright/test";

const MG = "ecoli-k12-mg1655";
const LENGTH = 4_641_652;

const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1000) < 600;

async function open(page: Page, url = "/") {
  const errors: string[] = [];
  const neighborRequests: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => r.url().includes("/neighbors/") && neighborRequests.push(r.url()));
  await page.goto(url);
  await expect(page.getByTestId("map")).toHaveAttribute("data-camera", /,/);
  return { errors, neighborRequests };
}

async function settle(page: Page) {
  await expect(page.getByTestId("map")).not.toHaveAttribute("data-animating", /.*/, { timeout: 5000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

const focus = (page: Page) => page.getByTestId("map").getAttribute("data-focus");
const cameraText = (page: Page) => page.getByTestId("map").getAttribute("data-camera");

async function body(page: Page) {
  const [x, y, w, h] = await page
    .locator(`li[data-strain="${MG}"]`)
    .evaluate((li: HTMLElement) => (li.dataset.body ?? "").split(",").map(Number));
  return { x: x! + w! / 2, y: y! + h! / 2 };
}

async function chromosome(page: Page) {
  const [cx, cy, r] = await page
    .locator(`li[data-strain="${MG}"]`)
    .evaluate((li: HTMLElement) => (li.dataset.chromosome ?? "").split(",").map(Number));
  return { cx: cx!, cy: cy!, r: r! };
}

interface Label {
  symbols: string[];
  origin: string;
  x: number;
  y: number;
}

async function labels(page: Page): Promise<Label[]> {
  return page.locator('[data-testid="gene-labels"] li[data-kind="label"]').evaluateAll((lis: HTMLElement[]) =>
    lis.map((li) => {
      const [x, y, w, h] = (li.dataset.box ?? "").split(",").map(Number);
      return {
        symbols: (li.dataset.symbols ?? "").split(","),
        origin: li.dataset.origin ?? "",
        x: x! + w! / 2,
        y: y! + h! / 2,
      };
    }),
  );
}

async function waitLabel(page: Page, symbol: string) {
  await expect
    .poll(async () => (await labels(page)).some((l) => l.symbols.length === 1 && l.symbols[0] === symbol))
    .toBe(true);
  return (await labels(page)).find((l) => l.symbols.length === 1 && l.symbols[0] === symbol)!;
}

async function press(page: Page, p: { x: number; y: number }) {
  if (isMobile(page)) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

/** 環の上の塩基 bp の位置(画面座標)。radiusOffset は環から外側への px */
async function pointAt(page: Page, bp: number, radiusOffset = 0) {
  const c = await chromosome(page);
  const a = ((bp - 1) / LENGTH) * 2 * Math.PI;
  return { x: c.cx + (c.r + radiusOffset) * Math.sin(a), y: c.cy - (c.r + radiusOffset) * Math.cos(a) };
}

async function pixel(page: Page, p: { x: number; y: number }): Promise<number[]> {
  return page.getByTestId("map").evaluate(
    (c: HTMLCanvasElement, [px, py]) => {
      const dpr = window.devicePixelRatio || 1;
      const d = c.getContext("2d")!.getImageData(Math.round(px! * dpr), Math.round(py! * dpr), 1, 1).data;
      return [d[0]!, d[1]!, d[2]!];
    },
    [p.x, p.y],
  );
}

const dark = (rgb: number[]) => rgb[0]! + rgb[1]! + rgb[2]! < 360;

/** 株の視点へ寄る(最初は一覧) */
async function toStrain(page: Page) {
  await press(page, await body(page));
  await settle(page);
}

test("F-03: 遺伝子の名前を押すと、その遺伝子へ寄り、詳細パネルが出る。遺伝子はパネルに隠れない", async ({ page }) => {
  const { errors } = await open(page);
  await toStrain(page);
  await expect(page.getByTestId("gene-panel")).toHaveCount(0);
  await press(page, await waitLabel(page, "gyrA"));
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
  await expect(panel).toContainText("初期データ");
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

test("周辺の遺伝子: L1 では読まず出さない。L2 では灰色で出て、押してもフォーカスしない", async ({ page }) => {
  const { errors, neighborRequests } = await open(page);
  await toStrain(page);
  // 最初の表示と株の視点では、軽いファイルを取りに行かず、周辺の遺伝子のラベルもない
  expect(neighborRequests).toEqual([]);
  await expect(page.locator('[data-testid="gene-labels"] li[data-origin="neighbor"]')).toHaveCount(0);

  await press(page, await waitLabel(page, "gyrA"));
  await settle(page);
  expect(neighborRequests).toHaveLength(1);
  // gyrA のまわりに、初期データにない遺伝子の名前(灰色)が並ぶ
  await expect.poll(async () => (await labels(page)).filter((l) => l.origin === "neighbor").length).toBeGreaterThan(1);
  const neighbor = (await labels(page)).find(
    (l) => l.origin === "neighbor" && l.x > 10 && l.y > 60 && l.x < page.viewportSize()!.width - 10,
  )!;
  expect(neighbor).toBeDefined();

  // 周辺の遺伝子の名前を押しても、フォーカスも URL も変わらない
  const url = page.url();
  const before = await focus(page);
  await press(page, neighbor);
  await page.waitForTimeout(300);
  expect(await focus(page)).toBe(before);
  await expect(page).toHaveURL(url);
  await expect(page.getByTestId("map")).not.toHaveAttribute("data-animating", /.*/);
  expect(errors).toEqual([]);
});

test.describe("パネルの開け閉め", () => {
  test.use({ reducedMotion: "reduce" });

  test("× で閉じてもカメラと URL は変わらない。同じ名前を押すとまた開く。「戻る」で閉じる", async ({ page }) => {
    await open(page);
    await toStrain(page);
    await press(page, await waitLabel(page, "gyrA"));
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

// 細菌一覧(L0)と、自由なパン・ズーム(F-02)の画面のテスト。パソコンとスマートフォン(タッチ)の両方で流す。

import { type CDPSession, expect, type Page, test } from "@playwright/test";

const MESSAGE = "この細菌のデータは準備中です";

interface Cam {
  x: number;
  y: number;
  k: number;
  fitK: number;
}

async function camera(page: Page): Promise<Cam> {
  return page.getByTestId("map").evaluate((c: HTMLCanvasElement) => {
    const [x, y, k] = (c.dataset.camera ?? "").split(",").map(Number);
    return { x: x!, y: y!, k: k!, fitK: Number(c.dataset.fitK) };
  });
}

/** 細菌の体の画面上の矩形 [x, y, w, h] */
async function body(page: Page, strain: string): Promise<number[]> {
  return page
    .locator(`li[data-strain="${strain}"]`)
    .evaluate((li: HTMLElement) => (li.dataset.body ?? "").split(",").map(Number));
}

/** 染色体の環の画面上の中心と半径 [cx, cy, r] */
async function chromosome(page: Page): Promise<number[]> {
  return page
    .locator('li[data-strain="ecoli-k12-mg1655"]')
    .evaluate((li: HTMLElement) => (li.dataset.chromosome ?? "").split(",").map(Number));
}

/** キャンバスの1点(CSS px)の色 [r, g, b] */
async function pixel(page: Page, x: number, y: number): Promise<number[]> {
  return page.getByTestId("map").evaluate(
    (c: HTMLCanvasElement, [px, py]) => {
      const dpr = window.devicePixelRatio || 1;
      const d = c.getContext("2d")!.getImageData(Math.round(px! * dpr), Math.round(py! * dpr), 1, 1).data;
      return [d[0]!, d[1]!, d[2]!];
    },
    [x, y],
  );
}

/** 縦の短い範囲に、環の線(暗い色)があるか */
async function darkLineNear(page: Page, x: number, y: number, range = 4): Promise<boolean> {
  for (let dy = -range; dy <= range; dy += 0.5) {
    const [r, g, b] = await pixel(page, x, y + dy);
    if (r! + g! + b! < 450) return true;
  }
  return false;
}

async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByTestId("map")).toHaveAttribute("data-camera", /,/);
  return errors;
}

async function touch(
  cdp: CDPSession,
  type: "touchStart" | "touchMove" | "touchEnd",
  points: { x: number; y: number }[],
) {
  await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((p, id) => ({ ...p, id })) });
}

/** 1本指でなぞる */
async function swipe(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  await touch(cdp, "touchStart", [from]);
  for (let i = 1; i <= 10; i++)
    await touch(cdp, "touchMove", [{ x: from.x + (dx * i) / 10, y: from.y + (dy * i) / 10 }]);
  await touch(cdp, "touchEnd", []);
}

/** 2本指のピンチ(center を中心に、指の間隔を from から to へ) */
async function pinch(page: Page, center: { x: number; y: number }, from: number, to: number) {
  const cdp = await page.context().newCDPSession(page);
  const pts = (d: number) => [
    { x: center.x - d / 2, y: center.y },
    { x: center.x + d / 2, y: center.y },
  ];
  await touch(cdp, "touchStart", pts(from));
  for (let i = 1; i <= 10; i++) await touch(cdp, "touchMove", pts(from + ((to - from) * i) / 10));
  await touch(cdp, "touchEnd", []);
}

const isMobile = (page: Page) => page.context().browser() !== null && (page.viewportSize()?.width ?? 1000) < 600;

test("一覧(L0): 3匹が画面に収まり、MG1655 と準備中の枠が描かれる", async ({ page }) => {
  const errors = await open(page);
  const vp = page.viewportSize()!;
  const strains = ["ecoli-k12-mg1655", "placeholder-1", "placeholder-2"];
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
  const [cx, cy, r] = await chromosome(page);
  expect(await darkLineNear(page, cx!, cy! - r!)).toBe(true);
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
    const [cx, cy, r] = await chromosome(page);
    await page.mouse.move(Math.round(cx!), Math.round(cy! - r!));
    const k = (await camera(page)).k;
    await page.mouse.wheel(0, -1000);
    await expect.poll(async () => (await camera(page)).k).not.toBe(k);
  };
  const checkRing = async () => {
    const [cx, cy, r] = await chromosome(page);
    const vp = page.viewportSize()!;
    // 画面の左・真ん中・右で、円の式から計算した位置に線がある(曲がり具合も含めて)
    for (const x of [vp.width * 0.1, vp.width * 0.5, vp.width * 0.9]) {
      const dx = x - cx!;
      const y = cy! - Math.sqrt(r! * r! - dx * dx);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(vp.height);
      expect(await darkLineNear(page, x, y)).toBe(true);
    }
    // 線から離れた場所には線がない(体の塗りの色)
    expect(await darkLineNear(page, cx!, cy! - r! + 40, 2)).toBe(false);
  };

  while ((await rel()) < 10_000) await zoomOnRing();
  expect(await rel()).toBeGreaterThanOrEqual(10_000);
  await checkRing();

  for (let i = 0; i < 4 && (await rel()) < 30_000 - 1; i++) await zoomOnRing().catch(() => undefined);
  expect(await rel()).toBeCloseTo(30_000, 0);
  await checkRing();
});

test("準備中の枠に触れると「この細菌のデータは準備中です」と出る。ズームはしない", async ({ page }) => {
  await open(page);
  const [x, y, w, h] = await body(page, "placeholder-1");
  const center = { x: x! + w! / 2, y: y! + h! / 2 };
  const k = (await camera(page)).k;
  if (isMobile(page)) await page.touchscreen.tap(center.x, center.y);
  else await page.mouse.click(center.x, center.y);
  await expect(page.getByTestId("placeholder-message")).toHaveText(MESSAGE);
  expect((await camera(page)).k).toBe(k);
  // 少しして消える
  await expect(page.getByTestId("placeholder-message")).toHaveCount(0, { timeout: 5000 });
});

test("パソコン: 準備中の枠にマウスを乗せるとメッセージが出る", async ({ page }) => {
  test.skip(isMobile(page), "マウスのない端末");
  await open(page);
  const [x, y, w, h] = await body(page, "placeholder-2");
  await page.mouse.move(x! + w! / 2, y! + h! / 2);
  await expect(page.getByTestId("placeholder-message")).toHaveText(MESSAGE);
});

test("スマートフォン: 準備中の枠の上からなぞったときは、メッセージを出さない", async ({ page }) => {
  test.skip(!isMobile(page), "タッチの端末だけ");
  await open(page);
  const [x, y, w, h] = await body(page, "placeholder-1");
  const before = await body(page, "placeholder-1");
  await swipe(page, { x: x! + w! / 2, y: y! + h! / 2 }, 80, 0);
  await expect.poll(async () => (await body(page, "placeholder-1"))[0]! - before[0]!).toBeCloseTo(80, 0);
  await page.waitForTimeout(400);
  await expect(page.getByTestId("placeholder-message")).toHaveCount(0);
});

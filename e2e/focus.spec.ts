// 注目点とクリックでのズーム、URL・「戻る」との連動の画面のテスト(PLAN.md P2 T5、F-01)。
// パソコン(マウス)とスマートフォン(タッチ)の両方で流す。

import { expect, type Page, test } from "@playwright/test";

const MG = "ecoli-k12-mg1655";
const PLACEHOLDER = "placeholder-1";

const isMobile = (page: Page) => (page.viewportSize()?.width ?? 1000) < 600;

async function open(page: Page, url = "/"): Promise<string[]> {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await expect(page.getByTestId("map")).toHaveAttribute("data-camera", /,/);
  return errors;
}

async function camera(page: Page) {
  return page.getByTestId("map").evaluate((c: HTMLCanvasElement) => {
    const [x, y, k] = (c.dataset.camera ?? "").split(",").map(Number);
    return { x: x!, y: y!, k: k!, fitK: Number(c.dataset.fitK) };
  });
}

/** アニメーションが終わり、描き直し(次のコマ)が済むまで待つ */
async function settle(page: Page) {
  await expect(page.getByTestId("map")).not.toHaveAttribute("data-animating", /.*/, { timeout: 5000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function focus(page: Page) {
  return page.getByTestId("map").getAttribute("data-focus");
}

async function body(page: Page, strain: string) {
  const [x, y, w, h] = await page
    .locator(`li[data-strain="${strain}"]`)
    .evaluate((li: HTMLElement) => (li.dataset.body ?? "").split(",").map(Number));
  return { x: x! + w! / 2, y: y! + h! / 2 };
}

async function chromosome(page: Page) {
  const [cx, cy, r] = await page
    .locator(`li[data-strain="${MG}"]`)
    .evaluate((li: HTMLElement) => (li.dataset.chromosome ?? "").split(",").map(Number));
  return { cx: cx!, cy: cy!, r: r! };
}

/** 遺伝子のラベル(symbols で探す)の中心 */
async function labelCenter(page: Page, match: (symbols: string[]) => boolean) {
  const labels = await page
    .locator('[data-testid="gene-labels"] li[data-kind="label"]')
    .evaluateAll((lis: HTMLElement[]) =>
      lis.map((li) => ({ symbols: (li.dataset.symbols ?? "").split(","), box: (li.dataset.box ?? "").split(",") })),
    );
  const l = labels.find((x) => match(x.symbols));
  if (!l) return null;
  const [x, y, w, h] = l.box.map(Number);
  return { x: x! + w! / 2, y: y! + h! / 2 };
}

/** ラベルが描かれるまで待って、その中心を返す(描き直しは次のコマなので、少し遅れる) */
async function waitLabel(page: Page, match: (symbols: string[]) => boolean) {
  await expect.poll(async () => (await labelCenter(page, match)) !== null).toBe(true);
  return (await labelCenter(page, match))!;
}

/** 押す(スマートフォンはタップ) */
async function press(page: Page, p: { x: number; y: number }) {
  if (isMobile(page)) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

/** 2回続けて押す(ダブルクリック・ダブルタップ) */
async function pressTwice(page: Page, p: { x: number; y: number }) {
  if (isMobile(page)) {
    await page.touchscreen.tap(p.x, p.y);
    await page.touchscreen.tap(p.x, p.y);
  } else {
    await page.mouse.dblclick(p.x, p.y);
  }
}

/**
 * 環が、詳細パネルが覆う分を除いた画面の中心を通っているか(遺伝子の視点では、その遺伝子がそこに来る。T6)。
 * パネルはパソコン(幅 768px 以上)で右 360px、スマートフォンで下(高さの 45%、最大 360px)
 */
async function ringThroughCenter(page: Page) {
  const vp = page.viewportSize()!;
  const right = vp.width >= 768 ? 360 : 0;
  const bottom = vp.width >= 768 ? 0 : Math.min(vp.height * 0.45, 360);
  const c = await chromosome(page);
  return Math.abs(Math.hypot((vp.width - right) / 2 - c.cx, (vp.height - bottom) / 2 - c.cy) - c.r);
}

test("F-01: 一覧で菌を押す → 環へ寄る → 遺伝子の名前を押す → 遺伝子へ寄る。画面遷移はない", async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
  expect(await focus(page)).toBe("list");
  await expect(page.getByTestId("back")).toHaveCount(0);

  await press(page, await body(page, MG));
  expect(await focus(page)).toBe(`strain:${MG}`);
  await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}$`));
  await expect(page.getByTestId("map")).toHaveAttribute("data-animating", "true");
  await settle(page);
  // 株の視点: 染色体が L1 の大きさ、目盛りとラベルが出ている
  expect((await chromosome(page)).r).toBeGreaterThanOrEqual(80);
  await expect(page.locator('[data-testid="gene-labels"] li[data-kind="label"]').first()).toBeAttached();
  await expect(page.getByTestId("back")).toHaveText(/一覧/);

  await press(page, await waitLabel(page, (s) => s.length === 1 && s[0] === "gyrA"));
  await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}&gene=b2231$`));
  expect(await focus(page)).toMatch(/^gene:/);
  await settle(page);
  // 遺伝子の視点: 環が画面の中心を通り、縮尺は kbp 以下
  expect(await ringThroughCenter(page)).toBeLessThan(3);
  await expect(page.getByTestId("scale-bar")).toHaveText(/^\d+ (bp|kbp)/);
  await expect(page.getByTestId("back")).toHaveText(/MG1655/);

  // ページの読み込み直し(画面遷移)は起きていない
  expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
  expect(errors).toEqual([]);
});

test.describe("履歴と「戻る」", () => {
  test.use({ reducedMotion: "reduce" });

  async function toGene(page: Page) {
    await open(page);
    await press(page, await body(page, MG));
    await settle(page);
    await press(page, await waitLabel(page, (s) => s.length === 1 && s[0] === "gyrA"));
    await expect(page).toHaveURL(/gene=b2231/);
    await settle(page);
  }

  test("ブラウザの「戻る」で 遺伝子 → 株 → 一覧 と1段ずつ戻り、「進む」で戻ってくる", async ({ page }) => {
    await toGene(page);
    const geneK = (await camera(page)).k;
    await page.goBack();
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}$`));
    await settle(page);
    expect((await chromosome(page)).r).toBeGreaterThanOrEqual(80);
    await page.goBack();
    await expect.poll(() => focus(page)).toBe("list");
    await expect(page).toHaveURL(/\/$/);
    await settle(page);
    const c = await camera(page);
    expect(c.k / c.fitK).toBeCloseTo(1, 3);
    await page.goForward();
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await page.goForward();
    await expect.poll(() => focus(page)).toMatch(/^gene:/);
    await expect(page).toHaveURL(/gene=b2231/);
    await settle(page);
    expect((await camera(page)).k).toBeCloseTo(geneK, 3);
  });

  test("画面の「戻る」ボタンと Esc も、1段ずつ戻る", async ({ page }) => {
    await toGene(page);
    await page.getByTestId("back").click();
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}$`));
    if (!isMobile(page)) {
      await page.keyboard.press("Escape");
    } else {
      await page.getByTestId("back").click();
    }
    await expect.poll(() => focus(page)).toBe("list");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("back")).toHaveCount(0);
  });

  test("URL を直接開くと、その遺伝子へ寄る。「戻る」ボタンは株 → 一覧へ(サイトの外へは出ない)", async ({ page }) => {
    await open(page, `/?strain=${MG}&gene=b0344`);
    await expect.poll(() => focus(page)).toMatch(/^gene:/);
    await settle(page);
    expect(await ringThroughCenter(page)).toBeLessThan(3);
    await expect(page.getByTestId("back")).toHaveText(/MG1655/);
    await page.getByTestId("back").click();
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}$`));
    await page.getByTestId("back").click();
    await expect.poll(() => focus(page)).toBe("list");
    await expect(page).toHaveURL(/\/$/);
  });

  test("見つからない遺伝子は株のレベルで知らせ、見つからない株は一覧にする", async ({ page }) => {
    await open(page, `/?strain=${MG}&gene=b9999`);
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await expect(page.getByTestId("map-message")).toHaveText("この遺伝子は見つかりませんでした");
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}$`));
    // カメラも株のレベルまで寄っている
    await settle(page);
    expect((await chromosome(page)).r).toBeGreaterThanOrEqual(80);

    await open(page, "/?strain=nope&gene=b0344");
    expect(await focus(page)).toBe("list");
    await expect(page).toHaveURL(/\/$/);

    await open(page, `/?strain=${PLACEHOLDER}`);
    expect(await focus(page)).toBe("list");
  });

  test("「lac ×3」を押すと、URL は変えずに3つに分かれるところまで寄る", async ({ page }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    await press(page, await waitLabel(page, (s) => s.length > 1 && s.includes("lacZ")));
    await settle(page);
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}$`));
    expect(await focus(page)).toBe(`strain:${MG}`);
    for (const s of ["lacY", "lacZ", "lacI"]) await waitLabel(page, (x) => x.length === 1 && x[0] === s);
  });

  test("ダブルクリック・ダブルタップ: 何もない所では2倍、菌の上では2倍にせず株へ寄るだけ", async ({ page }) => {
    await open(page);
    const c0 = await camera(page);
    // 何もない所(画面の上の端の近く)
    const vp = page.viewportSize()!;
    await pressTwice(page, { x: vp.width / 2, y: 12 });
    await expect.poll(async () => (await camera(page)).k / c0.k).toBeCloseTo(2, 3);
    expect(await focus(page)).toBe("list");

    // 菌の上: 1回押したときと同じ視点
    await open(page);
    await press(page, await body(page, MG));
    await settle(page);
    const once = await camera(page);
    await open(page);
    await pressTwice(page, await body(page, MG));
    await settle(page);
    await page.waitForTimeout(300);
    expect(await focus(page)).toBe(`strain:${MG}`);
    expect((await camera(page)).k).toBeCloseTo(once.k, 3);
  });

  test("準備中の枠は、押しても寄らない", async ({ page }) => {
    await open(page);
    const k = (await camera(page)).k;
    await press(page, await body(page, PLACEHOLDER));
    await expect(page.getByTestId("map-message")).toHaveText("この細菌のデータは準備中です");
    expect(await focus(page)).toBe("list");
    expect((await camera(page)).k).toBe(k);
  });

  test("動きを減らす設定では、アニメーションなしですぐに移る", async ({ page }) => {
    await open(page, `/?strain=${MG}&gene=b0344`);
    await expect.poll(() => focus(page)).toMatch(/^gene:/);
    // アニメーション中の印が付かず、最初から遺伝子の視点
    await expect(page.getByTestId("map")).not.toHaveAttribute("data-animating", /.*/);
    expect(await ringThroughCenter(page)).toBeLessThan(3);
  });
});

test("アニメーション中にドラッグ(スマートフォンはなぞる)すると、そこで止まる", async ({ page }) => {
  await open(page);
  await press(page, await body(page, MG));
  await expect(page.getByTestId("map")).toHaveAttribute("data-animating", "true");
  await page.waitForTimeout(120);
  const vp = page.viewportSize()!;
  const from = { x: Math.round(vp.width * 0.5), y: Math.round(vp.height * 0.15) };
  if (isMobile(page)) {
    const cdp = await page.context().newCDPSession(page);
    const t = (type: "touchStart" | "touchMove" | "touchEnd", pts: { x: number; y: number }[]) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map((p, id) => ({ ...p, id })) });
    await t("touchStart", [from]);
    for (let i = 1; i <= 5; i++) await t("touchMove", [{ x: from.x + i * 8, y: from.y }]);
    await t("touchEnd", []);
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 40, from.y, { steps: 5 });
    await page.mouse.up();
  }
  await expect(page.getByTestId("map")).not.toHaveAttribute("data-animating", /.*/);
  const k1 = (await camera(page)).k;
  await page.waitForTimeout(500);
  expect((await camera(page)).k).toBe(k1);
  // 注目点は株のまま(自由なパン・ズームでは変えない)
  expect(await focus(page)).toBe(`strain:${MG}`);
});

test.describe("URL から開いたとき(アニメーションあり)", () => {
  test("見つからない遺伝子の URL でも、メッセージを出して株のレベルまで寄る", async ({ page }) => {
    // 比べる相手: 株の URL を開いたときの視点
    await open(page, `/?strain=${MG}`);
    await settle(page);
    const strainView = await camera(page);

    const errors = await open(page, `/?strain=${MG}&gene=b9999`);
    await expect(page.getByTestId("map-message")).toHaveText("この遺伝子は見つかりませんでした");
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}$`));
    expect(await focus(page)).toBe(`strain:${MG}`);
    await settle(page);
    const c = await camera(page);
    expect(c.k / c.fitK).toBeGreaterThan(1.5);
    expect(c.k).toBeCloseTo(strainView.k, 3);
    expect(c.x).toBeCloseTo(strainView.x, 1);
    expect(c.y).toBeCloseTo(strainView.y, 1);
    expect((await chromosome(page)).r).toBeGreaterThanOrEqual(80);
    await expect(page.locator('[data-testid="gene-labels"] li[data-kind="label"]').first()).toBeAttached();
    await expect(page.getByTestId("back")).toHaveText(/一覧/);
    expect(errors).toEqual([]);
  });

  test("遺伝子の URL を開くと、一覧からその遺伝子まで寄る", async ({ page }) => {
    await open(page, `/?strain=${MG}&gene=b0344`);
    await expect(page.getByTestId("map")).toHaveAttribute("data-animating", "true");
    await settle(page);
    expect(await focus(page)).toMatch(/^gene:/);
    expect(await ringThroughCenter(page)).toBeLessThan(3);
    await expect(page.getByTestId("scale-bar")).toHaveText(/^\d+ (bp|kbp)/);
  });
});

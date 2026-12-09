// 画面のテストの共通の手助け(PLAN.md P2 T7 でまとめた)。
// タッチの端末かどうかは、画面の幅ではなく Playwright の設定(hasTouch)で見る(スマートフォン横向きでも正しく判断するため)。

import { type CDPSession, expect, type Page, test } from "@playwright/test";

export const MG = "ecoli-k12-mg1655";
export const MG_LENGTH = 4_641_652;
export const HARNESS = "http://localhost:4175/plasmids.html";
/** 架空の10株のテスト専用ページ(P5-1。DESIGN.md 4.7) */
export const MANY_STRAINS = "http://localhost:4175/many-strains.html";
/** 体の形の確かめ用の架空の7株(弧菌・らせん菌。段階 (2)) */
export const SHAPES = "http://localhost:4175/shapes.html";

/** タッチ操作の端末(スマートフォン)か。page は呼び出しをそろえるためだけに受け取る */
export function isMobile(page?: Page): boolean {
  void page;
  return !!test.info().project.use.hasTouch;
}

export interface Opened {
  /** コンソールのエラーとページのエラー */
  errors: string[];
  /** 周辺の遺伝子の軽いファイルへのリクエスト(Q-13) */
  neighborRequests: string[];
}

/** 画面のテストのビルドで使う偽の保存先(playwright.config.ts の E2E_SUPABASE_URL と同じ) */
export const E2E_SUPABASE = "https://supabase.e2e.invalid";

/**
 * ページを開き、最初の描画(カメラの記録)まで待つ。
 * 保存先(Supabase)への通信は、既定では「訪問者の追加も詳細も0件」と答える(本物にはつながない)。
 * 自分で答えを差し替えるテストは、先に page.route を足し、supabase: "own" を渡す
 */
export async function open(page: Page, url = "/", opts: { supabase?: "empty" | "own" } = {}): Promise<Opened> {
  if ((opts.supabase ?? "empty") === "empty") {
    await page.route(`${E2E_SUPABASE}/**`, (r) => r.fulfill({ json: [] }));
  }
  const opened: Opened = { errors: [], neighborRequests: [] };
  page.on("console", (m) => m.type() === "error" && opened.errors.push(m.text()));
  page.on("pageerror", (e) => opened.errors.push(e.message));
  page.on("request", (r) => r.url().includes("/neighbors/") && opened.neighborRequests.push(r.url()));
  await page.goto(url);
  await expect(page.getByTestId("map")).toHaveAttribute("data-camera", /,/);
  return opened;
}

export interface Cam {
  x: number;
  y: number;
  k: number;
  fitK: number;
}

export async function camera(page: Page): Promise<Cam> {
  return page.getByTestId("map").evaluate((c: HTMLCanvasElement) => {
    const [x, y, k] = (c.dataset.camera ?? "").split(",").map(Number);
    return { x: x!, y: y!, k: k!, fitK: Number(c.dataset.fitK) };
  });
}

/** アニメーションが終わり、描き直し(次のコマ)が済むまで待つ */
export async function settle(page: Page) {
  await expect(page.getByTestId("map")).not.toHaveAttribute("data-animating", /.*/, { timeout: 5000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** 注目点の印(list / strain:<id> / gene:<id>) */
export async function focus(page: Page) {
  return page.getByTestId("map").getAttribute("data-focus");
}

/** 細菌の体の画面上の矩形 [x, y, w, h] */
export async function bodyRect(page: Page, strain = MG): Promise<number[]> {
  return page
    .locator(`li[data-strain="${strain}"]`)
    .evaluate((li: HTMLElement) => (li.dataset.body ?? "").split(",").map(Number));
}

/** 細菌の体の中心 */
export async function bodyCenter(page: Page, strain = MG) {
  const [x, y, w, h] = await bodyRect(page, strain);
  return { x: x! + w! / 2, y: y! + h! / 2 };
}

/** 染色体の環の画面上の中心と半径 */
export async function chromosome(page: Page, strain = MG) {
  const [cx, cy, r] = await page
    .locator(`li[data-strain="${strain}"]`)
    .evaluate((li: HTMLElement) => (li.dataset.chromosome ?? "").split(",").map(Number));
  return { cx: cx!, cy: cy!, r: r! };
}

/** 染色体の上の塩基 bp の画面上の位置。radiusOffset は環から外側への px */
export async function pointOnChromosome(page: Page, bp: number, radiusOffset = 0, length = MG_LENGTH) {
  const c = await chromosome(page);
  const a = ((bp - 1) / length) * 2 * Math.PI;
  return { x: c.cx + (c.r + radiusOffset) * Math.sin(a), y: c.cy - (c.r + radiusOffset) * Math.cos(a) };
}

export interface LabelInfo {
  text: string;
  replicon: string;
  symbols: string[];
  starts: number[];
  origin: string;
  /** ラベルの中心 */
  x: number;
  y: number;
  box: { x: number; y: number; w: number; h: number };
  ringCenter: { x: number; y: number };
  /** 遺伝子の目盛りの位置(環の上) */
  tick: { x: number; y: number };
  /** 注目中・下見中(太字) */
  focused: boolean;
}

/** 地図の上のラベル(読み上げ用の見えない一覧から) */
export async function labels(page: Page): Promise<LabelInfo[]> {
  return page.locator('[data-testid="gene-labels"] li[data-kind="label"]').evaluateAll((lis: HTMLElement[]) =>
    lis.map((li) => {
      const d = li.dataset;
      const [x, y, w, h] = (d.box ?? "").split(",").map(Number);
      const [cx, cy] = (d.ringCenter ?? "").split(",").map(Number);
      const [tx, ty] = (d.tick ?? "").split(",").map(Number);
      return {
        text: d.text ?? "",
        replicon: d.replicon ?? "",
        symbols: (d.symbols ?? "").split(","),
        starts: (d.starts ?? "").split(",").map(Number),
        origin: d.origin ?? "",
        x: x! + w! / 2,
        y: y! + h! / 2,
        box: { x: x!, y: y!, w: w!, h: h! },
        ringCenter: { x: cx!, y: cy! },
        tick: { x: tx!, y: ty! },
        focused: d.focused === "true",
      };
    }),
  );
}

/** 描いた目盛りの遺伝子の id(置けなくて名前を出さなかった遺伝子も、目盛りはここに入る) */
export async function markIds(page: Page): Promise<string[]> {
  const v = await page.getByTestId("map").getAttribute("data-marks");
  return v ? v.split(",") : [];
}

/** 置けなくて地図に出さなかったラベルの遺伝子名(読み上げ用の一覧にだけある) */
export async function hiddenLabelSymbols(page: Page): Promise<string[]> {
  return page
    .locator('[data-testid="gene-labels"] li[data-kind="label-hidden"]')
    .evaluateAll((lis: HTMLElement[]) => lis.flatMap((li) => (li.dataset.symbols ?? "").split(",")));
}

/** 条件に合うラベルが描かれるまで待って返す(描き直しは次のコマなので、少し遅れる) */
export async function waitLabel(page: Page, match: string | ((symbols: string[]) => boolean)) {
  const m = typeof match === "string" ? (s: string[]) => s.length === 1 && s[0] === match : match;
  // 見つけたその時のラベルを返す(探し直すと、描き直しの合間で一瞬いないことがある)
  let found: LabelInfo | undefined;
  await expect
    .poll(async () => {
      found = (await labels(page)).find((l) => m(l.symbols));
      return found !== undefined;
    })
    .toBe(true);
  return found!;
}

/** 押す(スマートフォンはタップ) */
export async function press(page: Page, p: { x: number; y: number }) {
  if (isMobile(page)) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

/**
 * 遺伝子名を押して、その遺伝子へフォーカスする(SPEC.md 3章)。
 * 株の視点では1回目が下見(詳細だけ)なので、もう一度押す。名前が詳細パネルに隠れていれば「この遺伝子へ寄る」を押す。
 * 遺伝子の視点では1回で移るので、そのまま。
 */
export async function pressGene(page: Page, p: { x: number; y: number }) {
  const before = await focus(page);
  await press(page, p);
  const button = page.getByTestId("gene-panel-focus");
  // 下見になったか(ボタンが出た)、注目点が変わったか
  await expect.poll(async () => (await button.count()) > 0 || (await focus(page)) !== before).toBe(true);
  if ((await button.count()) === 0) return;
  // 下見で地図が少しずれることがある(パネルに隠れるとき。SPEC.md 3章)ので、太字のラベルを探し直す
  await settle(page);
  const now = (await labels(page)).find((l) => l.focused);
  if (now) p = now;
  const panel = await page.getByTestId("gene-panel").boundingBox();
  const hidden =
    panel && p.x >= panel.x && p.x <= panel.x + panel.width && p.y >= panel.y && p.y <= panel.y + panel.height;
  if (hidden) await button.click();
  else await press(page, p);
  await expect.poll(() => focus(page)).toMatch(/^gene:/);
}

/** 2回続けて押す(ダブルクリック・ダブルタップ) */
export async function pressTwice(page: Page, p: { x: number; y: number }) {
  if (isMobile(page)) {
    await page.touchscreen.tap(p.x, p.y);
    await page.touchscreen.tap(p.x, p.y);
  } else {
    await page.mouse.dblclick(p.x, p.y);
  }
}

/** キャンバスの1点(CSS px)の色 [r, g, b] */
export async function pixel(page: Page, x: number, y: number): Promise<number[]> {
  return page.getByTestId("map").evaluate(
    (c: HTMLCanvasElement, [px, py]) => {
      const dpr = window.devicePixelRatio || 1;
      const d = c.getContext("2d")!.getImageData(Math.round(px! * dpr), Math.round(py! * dpr), 1, 1).data;
      return [d[0]!, d[1]!, d[2]!];
    },
    [x, y],
  );
}

async function touch(
  cdp: CDPSession,
  type: "touchStart" | "touchMove" | "touchEnd",
  points: { x: number; y: number }[],
) {
  await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((p, id) => ({ ...p, id })) });
}

/** 1本指でなぞる */
export async function swipe(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  await touch(cdp, "touchStart", [from]);
  for (let i = 1; i <= 10; i++)
    await touch(cdp, "touchMove", [{ x: from.x + (dx * i) / 10, y: from.y + (dy * i) / 10 }]);
  await touch(cdp, "touchEnd", []);
}

/** 2本指のピンチ(center を中心に、指の間隔を from から to へ) */
export async function pinch(page: Page, center: { x: number; y: number }, from: number, to: number) {
  const cdp = await page.context().newCDPSession(page);
  const pts = (d: number) => [
    { x: center.x - d / 2, y: center.y },
    { x: center.x + d / 2, y: center.y },
  ];
  await touch(cdp, "touchStart", pts(from));
  for (let i = 1; i <= 10; i++) await touch(cdp, "touchMove", pts(from + ((to - from) * i) / 10));
  await touch(cdp, "touchEnd", []);
}

/** ドラッグ(スマートフォンは1本指でなぞる) */
export async function drag(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
  if (isMobile(page)) return swipe(page, from, dx, dy);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 10 });
  await page.mouse.up();
}

/** at を中心に拡大(factor > 1)・縮小(factor < 1)。パソコンはホイール、スマートフォンはピンチ */
export async function zoomAt(page: Page, at: { x: number; y: number }, factor: number) {
  if (isMobile(page)) {
    // ピンチ1回は、指の間隔の比の倍率。大きな倍率は数回に分ける
    let left = factor;
    while (Math.abs(Math.log(left)) > 1e-3) {
      const step = Math.min(4, Math.max(1 / 4, left));
      await pinch(page, at, step >= 1 ? 50 : 200, step >= 1 ? 50 * step : 200 * step);
      left /= step;
    }
    return;
  }
  await page.mouse.move(at.x, at.y);
  // d3-zoom のホイール: 1 目盛り(deltaY)あたり 2^(-deltaY × 0.002) 倍
  let delta = -Math.log2(factor) / 0.002;
  while (Math.abs(delta) > 1) {
    const d = Math.max(-600, Math.min(600, delta));
    await page.mouse.wheel(0, d);
    delta -= d;
  }
}

/**
 * 詳細パネルが覆う分を除いた、画面の部分(T6)。パソコン(幅 768px 以上)は右 360px、
 * スマートフォン縦は下(高さの 45%、最大 360px)をパネルが覆う。
 */
export function freeArea(page: Page) {
  const vp = page.viewportSize()!;
  const right = vp.width >= 768 ? 360 : 0;
  const bottom = vp.width >= 768 ? 0 : Math.min(vp.height * 0.45, 360);
  return { width: vp.width - right, height: vp.height - bottom };
}

/** ページの読み込み直し(画面遷移)が起きていないことを見る目印を置く */
export async function markNoReload(page: Page) {
  await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
}

/** 目印が残っていて、ページの読み込みの記録が最初の1回だけか */
export async function noReloadHappened(page: Page): Promise<boolean> {
  return page.evaluate(
    () =>
      (window as unknown as { __noReload?: boolean }).__noReload === true &&
      performance.getEntriesByType("navigation").length === 1,
  );
}

/** タグの一覧を開いて、タグ(ID)を選ぶ(P5-1b: 株の視点で遺伝子を出す入口)。close なら選んだあと一覧を閉じる */
export async function chooseTag(page: Page, tagId: string, opts: { close?: boolean } = {}) {
  const panel = page.getByTestId("tag-panel");
  if (!(await panel.isVisible())) await page.getByTestId("tag-button").click();
  const chip = panel.locator(`[data-tag-id="${tagId}"]`);
  await expect(chip).toBeVisible();
  await expect(page.getByTestId("tag-loading")).toHaveCount(0);
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  if (opts.close ?? true) {
    // 狭い画面では、選ぶと一覧が閉じることがある(SPEC.md 4章)
    if (await panel.isVisible()) await page.getByTestId("tag-close").click();
    await expect(panel).toHaveCount(0);
  }
  await settle(page);
}

/** その遺伝子が出る小さいタグ(P5-1b のテスト用。どれも50個以下なので、名前は重なっても出る) */
export const SMALL_TAG: Record<string, string> = {
  // MG1655
  lacZ: "lactose-catabolism",
  lacY: "lactose-catabolism",
  lacI: "lactose-catabolism",
  araB: "arabinose-metabolism",
  galK: "galactose-metabolism",
  gyrA: "dna-topology",
  dnaA: "dna-replication",
  katG: "oxidative-stress-response",
  rpoB: "transcription",
  // PCC 6803
  kaiC: "circadian-clock",
  rpaA: "circadian-clock",
  recD2: "dna-repair",
  chrA: "metal-resistance",
  atpA: "energy-metabolism",
  psaA: "photosystem-i",
  darT: "toxin-antitoxin",
};

/**
 * 「探す」に文字を入れて閉じ、その文字の絞り込みで遺伝子を出す(P5-1b。探す文字は URL に入らないので、
 * URL を確かめるテストで使う)。閉じると、ヒットに合わせて寄る
 */
export async function showBySearch(page: Page, query: string) {
  await page.getByTestId("search-button").click();
  await page.getByTestId("search-input").fill(query);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("search-input")).toHaveCount(0);
  await settle(page);
}

/** 株の視点の手がかりの一言が出ているか(狭い画面は「タグ」の段の短い文) */
export async function hintVisible(page: Page): Promise<boolean> {
  const narrow = page.viewportSize()!.width <= 560;
  return page.getByTestId(narrow ? "gene-hint-narrow" : "gene-hint").isVisible();
}

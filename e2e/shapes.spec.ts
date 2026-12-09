// 体の形の型 段階 (2): 弧菌(体に沿う環)とらせん菌(円の環 + 座布団)を、架空の7株のテスト専用ページで確かめる
// (tests/fixtures/shapes.json。docs/DESIGN.md 2.6・4.7)。パソコン 1280×800 とスマートフォン縦 390×844。

import { expect, type Page, test } from "@playwright/test";
import { focus, labels, open, press, SHAPES, settle, showBySearch } from "./helpers.js";

const ID = (s: string) => `test-fictional-shape-${s}`;
const VIBRIOS = ["v1", "v2", "v3"] as const;

test.use({
  // 合格の基準の画面の大きさ(計画 3章)
  viewport: async ({ isMobile }, use) => use(isMobile ? { width: 390, height: 844 } : { width: 1280, height: 800 }),
  reducedMotion: "reduce",
});

type P = { x: number; y: number };
type Box = { x: number; y: number; w: number; h: number };

/** 体に沿う環の画面の線(data-track。8点ごと) */
async function track(page: Page, strain: string): Promise<P[]> {
  const v = await page.locator(`li[data-strain="${ID(strain)}"]`).getAttribute("data-track");
  return (v ?? "")
    .split(";")
    .filter(Boolean)
    .map((q) => {
      const [x, y] = q.split(",").map(Number);
      return { x: x!, y: y! };
    });
}

/** 株の環(data-rings: id, cx, cy, r) */
async function rings(page: Page, strain: string) {
  const v = await page.locator(`li[data-strain="${ID(strain)}"]`).getAttribute("data-rings");
  return (v ?? "").split(";").map((s) => {
    const [id, cx, cy, r] = s.split(",");
    return { id: id!, cx: Number(cx), cy: Number(cy), r: Number(r) };
  });
}

/** 地図の上のラベルの箱と引き出し線(data-leader) */
async function drawn(page: Page) {
  return page.locator('[data-testid="gene-labels"] li[data-kind="label"]').evaluateAll((lis: HTMLElement[]) =>
    lis.map((li) => {
      const [x, y, w, h] = (li.dataset.box ?? "").split(",").map(Number);
      const leader = (li.dataset.leader ?? "")
        .split(";")
        .filter(Boolean)
        .map((q) => q.split(",").map(Number) as [number, number]);
      return { replicon: li.dataset.replicon ?? "", box: { x: x!, y: y!, w: w!, h: h! }, leader };
    }),
  );
}

const distToSeg = (p: P, a: P, b: P) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
};
const distToClosed = (p: P, pts: P[]) => Math.min(...pts.map((a, i) => distToSeg(p, a, pts[(i + 1) % pts.length]!)));

/** 箱どうしが重なるか(縁が触れるだけは数えない) */
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

const orient = (p: number[], q: number[], r: number[]) =>
  Math.sign((q[0]! - p[0]!) * (r[1]! - p[1]!) - (q[1]! - p[1]!) * (r[0]! - p[0]!));
const segCross = (a: number[], b: number[], c: number[], d: number[]) =>
  orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0;
/** 線分が箱を横切るか(箱を 0.5px 縮めて、端が縁に触れるだけは数えない) */
function segHitsBox(a: number[], b: number[], box: Box): boolean {
  const x0 = box.x + 0.5;
  const y0 = box.y + 0.5;
  const x1 = box.x + box.w - 0.5;
  const y1 = box.y + box.h - 0.5;
  const inside = (p: number[]) => p[0]! > x0 && p[0]! < x1 && p[1]! > y0 && p[1]! < y1;
  if (inside(a) || inside(b)) return true;
  const corners = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  return corners.some((c, i) => segCross(a, b, c, corners[(i + 1) % 4]!));
}

/** 弧菌の場面のラベルの判定: 箱の重なり・引き出し線が他の箱を横切る・引き出し線どうしの交差の数 */
async function labelProblems(page: Page) {
  const ls = await drawn(page);
  const path = ls.filter((l) => l.leader.length > 1);
  let boxOverlap = 0;
  let leaderOverBox = 0;
  let leaderCross = 0;
  for (let i = 0; i < ls.length; i++)
    for (let j = i + 1; j < ls.length; j++) if (overlap(ls[i]!.box, ls[j]!.box)) boxOverlap++;
  for (const l of path)
    for (const o of ls) {
      if (o === l) continue;
      for (let k = 1; k < l.leader.length; k++) if (segHitsBox(l.leader[k - 1]!, l.leader[k]!, o.box)) leaderOverBox++;
    }
  for (let i = 0; i < path.length; i++)
    for (let j = i + 1; j < path.length; j++) {
      const a = path[i]!.leader;
      const b = path[j]!.leader;
      for (let s = 1; s < a.length; s++)
        for (let t = 1; t < b.length; t++) if (segCross(a[s - 1]!, a[s]!, b[t - 1]!, b[t]!)) leaderCross++;
    }
  return { labels: ls.length, pathLabels: path.length, boxOverlap, leaderOverBox, leaderCross };
}

/** 株の視点へ: 体に沿う環の株は環の線の上(くぼみを押さないように)、ほかは体の真ん中を押す */
async function openStrain(page: Page, strain: string) {
  const t = await track(page, strain);
  let p: P;
  if (t.length > 0) p = t[0]!;
  else {
    const [x, y, w, h] = (await page.locator(`li[data-strain="${ID(strain)}"]`).getAttribute("data-body"))!
      .split(",")
      .map(Number);
    p = { x: x! + w! / 2, y: y! + h! / 2 };
  }
  await press(page, p);
  await expect.poll(() => focus(page)).toBe(`strain:${ID(strain)}`);
  await settle(page);
}

/** 弧菌の環の内側の幅(閉曲線の向かい合う線どうしの最小の距離。周の 15% より近い点どうしは除く) */
function innerWidth(t: P[]): number {
  const n = t.length;
  const skip = Math.round(n * 0.15);
  let best = Infinity;
  for (let i = 0; i < n; i++)
    for (let j = i + skip; j < i + n - skip; j++) {
      const q = t[j % n]!;
      best = Math.min(best, Math.hypot(t[i]!.x - q.x, t[i]!.y - q.y));
    }
  return best;
}

test.describe("体の形の型 段階 (2): 弧菌・らせん菌(架空の7株)", () => {
  test("一覧: 7株の名前が出て、弧菌は体に沿う環・ほかは円。エラーなし", async ({ page }) => {
    const opened = await open(page, SHAPES);
    await settle(page);
    for (const v of VIBRIOS) expect((await track(page, v)).length).toBeGreaterThan(100);
    for (const s of ["s1", "s2", "r1", "c1"]) {
      await expect(page.locator(`li[data-strain="${ID(s)}"]`)).not.toHaveAttribute("data-track", /./);
    }
    const names = await page
      .locator('[data-testid="bacteria"] li')
      .evaluateAll((lis: HTMLElement[]) => lis.map((li) => li.dataset.name ?? ""));
    expect(names.filter((n) => n !== "")).toHaveLength(7);
    expect(opened.errors).toEqual([]);
  });

  test("どの型でも、プラスミドの円と染色体の環の線の隙間 ≥ 環の半径 × 0.3(一覧と株の視点。段階 (3))", async ({
    page,
    isMobile,
  }) => {
    // 隙間に入るもの: 両方の環の外向きの目盛り(8px)と線の太さの半分(1 + 0.75px)。株の視点では目盛りが出るので、これより広いこと
    const INTRUSION = 8 * 2 + 1 + 0.75;
    const sizes = isMobile
      ? [
          { width: 390, height: 844 },
          { width: 320, height: 568 },
        ]
      : [{ width: 1280, height: 800 }];
    const measured: Record<string, number> = {};
    for (const size of sizes) {
      await page.setViewportSize(size);
      for (const s of ["v1", "v3", "s1", "s2", "r1"]) {
        for (const view of ["list", "strain"] as const) {
          await open(page, SHAPES);
          await settle(page);
          if (view === "strain") await openStrain(page, s);
          const [chr, ...plasmids] = await rings(page, s);
          const t = await track(page, s);
          expect(plasmids.length, s).toBeGreaterThan(0);
          for (const p of plasmids) {
            const gap =
              t.length > 0
                ? distToClosed({ x: p.cx, y: p.cy }, t) - p.r
                : Math.hypot(p.cx - chr!.cx, p.cy - chr!.cy) - p.r - chr!.r;
            const label = `${size.width} ${view} ${s} ${p.id}`;
            measured[label] = Math.round((gap / chr!.r) * 1000) / 1000;
            // 体に沿う環の線は 8 点ごとの折れ線なので、少しの誤差を許す
            expect(gap, label).toBeGreaterThan(chr!.r * 0.3 * 0.97);
            // 目盛りが濃さ 0.5 以上で出る(環の半径 60px 以上)なら、目盛りと線が隙間の中で触れない。
            // それより小さい環(スマートフォンのプラスミド4本の弧菌など)は、触れうる場面として数を記録する
            if (view === "strain") {
              measured[`${label} 環の半径px`] = Math.round(chr!.r * 10) / 10;
              measured[`${label} 隙間px`] = Math.round(gap * 10) / 10;
              if (chr!.r >= 60) expect(gap, label).toBeGreaterThan(INTRUSION);
            }
          }
        }
      }
    }
    test.info().annotations.push({ type: "測定(隙間 ÷ 環の半径)", description: JSON.stringify(measured) });
  });

  test("弧菌の株の視点: 環の内側の幅、40 ヒットのラベルの数と重なり・交差 0", async ({ page, isMobile }) => {
    const opened = await open(page, SHAPES);
    await settle(page);
    await openStrain(page, "v1");
    const width = innerWidth(await track(page, "v1"));
    if (isMobile) expect(width, "スマートフォン縦の環の内側の幅").toBeGreaterThanOrEqual(42);
    await showBySearch(page, "v1g");
    await expect.poll(async () => (await labels(page)).length).toBeGreaterThan(0);
    await settle(page);
    const own = (await labels(page)).filter((l) => l.replicon === `${ID("v1")}:chr`);
    const shown = own.reduce((n, l) => n + l.symbols.length, 0);
    const problems = await labelProblems(page);
    test.info().annotations.push({
      type: "測定",
      description: JSON.stringify({ width: Math.round(width * 10) / 10, shown, ...problems }),
    });
    // パソコンは 40 ヒットすべてが「重なっても出す」数の内だが、体に沿う環では重ねて出さない(重なり・交差 0 を優先。
    // 2026-12-09 ユーザーの追加の条件)。くぼみの側で置けない名前は、読み上げ用の一覧にだけ残る(測定 37)
    // スマートフォン縦は段階 (2) の 19 から 17 に減った(段階 (3) でプラスミドとの隙間を環の半径 × 0.3 に広げ、
    // 閉曲線が短くなったため。重なり・交差 0 は同じ。docs/BODY_SHAPES_PLAN.md 8章 段階 (3))
    expect(shown).toBeGreaterThanOrEqual(isMobile ? 17 : 37);
    expect(problems).toMatchObject({ boxOverlap: 0, leaderOverBox: 0, leaderCross: 0 });
    expect(problems.pathLabels).toBe(problems.labels);
    expect(opened.errors).toEqual([]);
  });

  for (const v of ["v2", "v3"] as const)
    test(`弧菌 ${v} の株の視点(5 ヒット): 重なり・交差 0、縮尺は染色体`, async ({ page }) => {
      await open(page, SHAPES);
      await settle(page);
      await openStrain(page, v);
      await showBySearch(page, `${v}g`);
      await expect.poll(async () => (await labels(page)).length).toBeGreaterThan(0);
      await settle(page);
      expect(await labelProblems(page)).toMatchObject({ boxOverlap: 0, leaderOverBox: 0, leaderCross: 0 });
      await expect(page.getByTestId("scale-bar")).toHaveAttribute("data-ring", "染色体");
    });

  test("弧菌の遺伝子の視点・遺伝子強調モード: 寄れて、重なり・交差 0、縮尺は染色体", async ({ page }) => {
    const opened = await open(page, SHAPES);
    await settle(page);
    await openStrain(page, "v3");
    await showBySearch(page, "v3g04");
    const l = (await labels(page)).find((x) => x.symbols.includes("v3g04"))!;
    expect(l).toBeTruthy();
    await press(page, l);
    const button = page.getByTestId("gene-panel-focus");
    await expect(button).toBeVisible();
    await button.click();
    await expect.poll(() => focus(page)).toMatch(/^gene:.*v3g04/);
    await settle(page);
    expect(await labelProblems(page)).toMatchObject({ boxOverlap: 0, leaderOverBox: 0, leaderCross: 0 });
    await expect(page.getByTestId("scale-bar")).toHaveAttribute("data-ring", "染色体");
    // 遺伝子強調モード(F-10)
    await page.getByTestId("mode-emphasis").click();
    await expect(page.getByTestId("map")).toHaveAttribute("data-emphasis", "on");
    await settle(page);
    expect(await labelProblems(page)).toMatchObject({ boxOverlap: 0, leaderOverBox: 0, leaderCross: 0 });
    expect(opened.errors).toEqual([]);
  });

  test("らせん菌: 体の輪郭の外でも、座布団を押すと株の視点へ寄る。株の視点のラベル", async ({ page, isMobile }) => {
    const opened = await open(page, SHAPES);
    await settle(page);
    const [chr] = await rings(page, "s1");
    const [x, y, w, h] = (await page.locator(`li[data-strain="${ID("s1")}"]`).getAttribute("data-body"))!
      .split(",")
      .map(Number);
    // 座布団の上端の少し内側(環の直径は体の高さより大きいので、ここは体の外)
    const p = { x: chr!.cx, y: chr!.cy - chr!.r * 1.02 };
    expect(p.y).toBeLessThan(y! + h! * 0.5);
    expect(p.x).toBeGreaterThan(x!);
    expect(p.x).toBeLessThan(x! + w!);
    await press(page, p);
    await expect.poll(() => focus(page)).toBe(`strain:${ID("s1")}`);
    await settle(page);
    await showBySearch(page, "s1g");
    await expect.poll(async () => (await labels(page)).length).toBeGreaterThan(0);
    const own = (await labels(page)).filter((l) => l.replicon === `${ID("s1")}:chr`);
    const shown = own.reduce((n, l) => n + l.symbols.length, 0);
    test.info().annotations.push({ type: "測定", description: JSON.stringify({ spiralShown: shown }) });
    expect(shown).toBeGreaterThanOrEqual(isMobile ? 19 : 40);
    expect(opened.errors).toEqual([]);
  });
});

// P5-1: 株を増やしても崩れないこと。架空の10株(tests/fixtures/many-strains.json、準備中1つを含む)を
// テスト専用ページで描いて確かめる。一覧は1行に最大5株で折り返す(6株目から2行目。DESIGN.md 2.6)。

import { expect, type Page, test } from "@playwright/test";
import fixture from "../tests/fixtures/many-strains.json" with { type: "json" };
import { bodyCenter, bodyRect, focus, labels, markIds, MANY_STRAINS, open, pressGene, settle } from "./helpers.js";

const ids = fixture.strains.map((s) => s.id);
const S = (n: number) => `test-fictional-s${String(n).padStart(2, "0")}`;

const SIZES = [
  { width: 1920, height: 1080 },
  { width: 800, height: 445 },
  { width: 412, height: 839 },
  { width: 812, height: 375 },
  { width: 500, height: 900 },
  // スマートフォン横(Pixel 7 横に近い、高さ 360px。左上の「探す」が体にかかった。P5-1)
  { width: 800, height: 360 },
];

type Box = { id: string; x: number; y: number; w: number; h: number };
const hit = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

async function bodies(page: Page): Promise<Box[]> {
  const out: Box[] = [];
  for (const id of ids) {
    const [x, y, w, h] = await bodyRect(page, id);
    out.push({ id: `体 ${id}`, x: x!, y: y!, w: w!, h: h! });
  }
  return out;
}

async function names(page: Page): Promise<Box[]> {
  return page.locator('[data-testid="bacteria"] li').evaluateAll((lis: HTMLElement[]) =>
    lis
      .filter((li) => li.dataset.nameBox)
      .map((li) => {
        const [x, y, w, h] = li.dataset.nameBox!.split(",").map(Number);
        return { id: `名前 ${li.dataset.name}`, x: x!, y: y!, w: w!, h: h! };
      }),
  );
}

async function uiParts(page: Page): Promise<Box[]> {
  return page.locator("[data-map-avoid]").evaluateAll((els: HTMLElement[]) =>
    els
      .filter((e) => e.offsetParent !== null || getComputedStyle(e).position === "fixed")
      .map((e, i) => {
        const r = e.getBoundingClientRect();
        return { id: `部品 ${e.dataset.testid ?? i}`, x: r.x, y: r.y, w: r.width, h: r.height };
      })
      .filter((b) => b.w > 0 && b.h > 0),
  );
}

test.describe("架空の10株(P5-1)", () => {
  test.use({ reducedMotion: "reduce" });

  test("一覧は折り返す: 1行目が s01〜s05、2行目が s06〜s10。各行は中央にそろう", async ({ page }) => {
    const opened = await open(page, MANY_STRAINS);
    await settle(page);
    const bs = await bodies(page);
    const tops = [...new Set(bs.map((b) => Math.round(b.y + b.h / 2)))].sort((a, b) => a - b);
    expect(tops, "体の縦の中心は2種類(2行)").toHaveLength(2);
    const rowOf = (b: Box) => (Math.round(b.y + b.h / 2) === tops[0] ? 0 : 1);
    expect(bs.slice(0, 5).map(rowOf)).toEqual([0, 0, 0, 0, 0]);
    expect(bs.slice(5).map(rowOf)).toEqual([1, 1, 1, 1, 1]);
    // 6株目(s06)は2行目の左端
    const row2 = bs.slice(5);
    expect(Math.min(...row2.map((b) => b.x + b.w / 2))).toBeCloseTo(row2[0]!.x + row2[0]!.w / 2, 0);
    // 各行の中心は同じ(中央にそろう)。株は同じ幅の枠に入るので、枠の中心(体の中心)の両端で見る
    const mid = (row: Box[]) => (row[0]!.x + row[0]!.w / 2 + row[4]!.x + row[4]!.w / 2) / 2;
    expect(Math.abs(mid(bs.slice(0, 5)) - mid(row2))).toBeLessThan(2);
    // 体どうしは重ならない
    for (let i = 0; i < bs.length; i++)
      for (let j = i + 1; j < bs.length; j++) expect(hit(bs[i]!, bs[j]!), `${bs[i]!.id} と ${bs[j]!.id}`).toBe(false);
    expect(opened.errors).toEqual([]);
  });

  test("1行目の名前の下端と、2行目の体の上端の間が 8px 以上ある(どの画面でも。スマートフォン縦がいちばん狭い)", async ({
    page,
  }) => {
    await open(page, MANY_STRAINS);
    await settle(page);
    const bs = await bodies(page);
    const row2Top = Math.min(...bs.slice(5).map((b) => b.y));
    // 1行目の株の名前(出ているもの。2行目の体より上にあるもの)
    const row1 = (await names(page)).filter((n) => n.y < row2Top);
    expect(row1.length, "1行目の名前が1つ以上出ている").toBeGreaterThan(0);
    for (const n of row1) expect(row2Top - (n.y + n.h), n.id).toBeGreaterThanOrEqual(8);
  });

  test("株の切り替えで s01 → s09 を順に回れる(準備中の s10 は飛ばす)。2行目の株にも寄る", async ({ page }) => {
    await open(page, `${MANY_STRAINS}?strain=${S(1)}`);
    await settle(page);
    for (let n = 2; n <= 9; n++) {
      await page.getByTestId("strain-next").click();
      await expect.poll(() => focus(page)).toBe(`strain:${S(n)}`);
      await settle(page);
      // 寄った株の体が画面の真ん中あたりにある
      const c = await bodyCenter(page, S(n));
      const vp = page.viewportSize()!;
      expect(Math.abs(c.x - vp.width / 2)).toBeLessThan(vp.width * 0.25);
    }
    await expect(page.getByTestId("strain-next")).toBeDisabled();
  });

  test("初期データ0件の株(s06): 株の視点で目盛りはない。遺伝子を URL で開くと灰色の遺伝子が出てパネルが開く", async ({
    page,
  }) => {
    const opened = await open(page, `${MANY_STRAINS}?strain=${S(6)}`);
    await settle(page);
    // s06 の DNA 分子には名前も目盛りもない(隣の株の目盛りは描かれていてよい)
    expect((await labels(page)).filter((l) => l.replicon.startsWith(`${S(6)}:`))).toEqual([]);
    expect((await markIds(page)).filter((id) => id.startsWith("test:fx6"))).toEqual([]);
    await open(page, `${MANY_STRAINS}?strain=${S(6)}&gene=TEST_0600_003`);
    await expect(page.getByTestId("gene-panel")).toBeVisible();
    await expect(page.locator(".gene-panel-symbol")).toHaveText("nb6chrc");
    await expect(page.getByTestId("gene-panel-origin")).toHaveText("周辺の遺伝子");
    expect(opened.errors).toEqual([]);
  });

  test("初期データ0件の株(s04): 名前で探して寄ると灰色の遺伝子が出て、隣の灰色の遺伝子も押せる", async ({ page }) => {
    // 開発サーバーでは、URL で遺伝子を開いたあとに押せない不具合がある(StrictMode。PROGRESS.md 保留事項)ので、探して寄る
    await open(page, `${MANY_STRAINS}?strain=${S(4)}`);
    await settle(page);
    await page.getByTestId("search-button").click();
    await page.getByTestId("search-input").fill("nb4chrf");
    await page.locator('[data-testid="search-results"] .search-option').first().click();
    await expect.poll(() => focus(page)).toBe("gene:ncbi:TEST_0400_006");
    // 探した結果の印を消すと、ほかの遺伝子の名前も出る
    await page.getByTestId("search-clear").click();
    await settle(page);
    await expect
      .poll(async () => (await labels(page)).map((x) => x.text), { message: "隣の灰色の遺伝子の名前が出ている" })
      .toContain("nb4chre");
    const target = (await labels(page)).find((x) => x.text === "nb4chre");
    await pressGene(page, target!);
    await expect.poll(() => focus(page)).toBe("gene:ncbi:TEST_0400_005");
    await expect(page.locator(".gene-panel-symbol")).toHaveText("nb4chre");
  });

  test("名前で探す: 2行目の株(s09)の灰色の遺伝子が見つかり、選ぶとその株の遺伝子へ寄る", async ({ page }) => {
    await open(page, MANY_STRAINS);
    await settle(page);
    await page.getByTestId("search-button").click();
    await page.getByTestId("search-input").fill("nb9p2b");
    const opt = page.locator('[data-testid="search-results"] .search-option').first();
    await expect(opt).toContainText("nb9p2b");
    await opt.click();
    await expect.poll(() => focus(page)).toBe("gene:ncbi:TEST_0902_002");
    await expect(page.getByTestId("gene-panel")).toBeVisible();
  });
});

for (const size of SIZES) {
  test.describe(`架空の10株の一覧で重ならない(${size.width}×${size.height})`, () => {
    test.use({ reducedMotion: "reduce", viewport: size });
    test.beforeEach(() => {
      test.skip(test.info().project.name !== "desktop", "大きさを指定するので、パソコンの設定だけで流す");
    });

    test("体・株の名前・画面の部品が重ならず、名前は画面に収まる", async ({ page }) => {
      await open(page, MANY_STRAINS);
      await settle(page);
      await page.waitForTimeout(300);
      const bs = await bodies(page);
      const ns = await names(page);
      const ui = await uiParts(page);
      const bad: string[] = [];
      for (const n of ns) {
        for (const o of [...bs, ...ui, ...ns]) if (o !== n && hit(n, o)) bad.push(`${n.id} と ${o.id}`);
        expect(n.x).toBeGreaterThanOrEqual(0);
        expect(n.x + n.w).toBeLessThanOrEqual(size.width);
      }
      // 体は画面の部品(左上のボタンなど)にかからない
      for (const b of bs) for (const o of ui) if (hit(b, o)) bad.push(`${b.id} と ${o.id}`);
      expect(bad).toEqual([]);
      // 一覧では株の中身(遺伝子のラベル・目盛り)を出さない(P5-1、A案)
      expect(await labels(page)).toEqual([]);
      expect(await markIds(page)).toEqual([]);
      // 名前を1つも出せないほど詰まってはいない
      expect(ns.length).toBeGreaterThan(0);
    });
  });
}

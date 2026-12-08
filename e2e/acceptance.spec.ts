// P2 の受け入れ確認(PLAN.md P2 T7)。SPEC.md 5章の F-01〜F-04 の受け入れ基準と、P2 の完了の定義
// 「初期20遺伝子がマップ上に表示される」を、1つずつ確かめる。
// パソコン、スマートフォン縦、スマートフォン横(playwright.config.ts の mobile-landscape)の3通りで流す。
// 今あるテスト(focus・l1・l2・map)と重なる所もあるが、受け入れ確認として1か所で読めるように、ここにもまとめる。

import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import {
  bodyCenter,
  chooseTag,
  SMALL_TAG,
  bodyRect,
  camera,
  chromosome,
  drag,
  focus,
  freeArea,
  labels,
  markNoReload,
  MG,
  MG_LENGTH,
  noReloadHappened,
  open,
  pixel,
  pointOnChromosome,
  press,
  pressGene,
  settle,
  waitLabel,
  markIds,
  zoomAt,
} from "./helpers.js";

interface InitialGene {
  symbol: string;
  proteinName: string | null;
  locusTag: string;
  position: { start: number; end: number; strand: "+" | "-" };
}

const INITIAL: InitialGene[] = JSON.parse(readFileSync("data/genes_initial.json", "utf8")).genes;
const NO_PLASMID = "この株にはプラスミドなし";

/** パネルの「位置」の期待値(例「363,231–366,305 / −鎖 / 3,075 bp」)。原点をまたがない遺伝子だけ(初期20個はすべてそう) */
function expectedPosition(g: InitialGene): string {
  const n = (x: number) => x.toLocaleString("en-US");
  const { start, end, strand } = g.position;
  return `${n(start)}–${n(end)} / ${strand === "+" ? "+鎖" : "−鎖"} / ${n(end - start + 1)} bp`;
}

/** 遺伝子の中心が、詳細パネルが覆う分を除いた画面の中にあるか */
async function geneInFreeArea(page: Page, g: InitialGene) {
  const p = await pointOnChromosome(page, (g.position.start + g.position.end) / 2);
  const a = freeArea(page);
  return p.x > 0 && p.y > 0 && p.x < a.width && p.y < a.height;
}

/** 株の視点へ(一覧で MG1655 を押す) */
async function toStrain(page: Page) {
  await press(page, await bodyCenter(page));
  await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
  await settle(page);
}

const center = (page: Page) => {
  const a = freeArea(page);
  return { x: a.width / 2, y: a.height / 2 };
};

test.describe("F-01: 細菌一覧から MG1655 を選び、ズームインを続ける → 画面遷移なしで 環状DNA → 遺伝子フォーカス まで到達できる", () => {
  test("(a) 押していく道: 一覧 → 株(環と手がかり)→ タグで遺伝子を出す → 遺伝子(詳細パネル)", async ({ page }) => {
    const { errors } = await open(page);
    await markNoReload(page);
    expect(await focus(page)).toBe("list");

    await toStrain(page);
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}$`));
    expect((await chromosome(page)).r).toBeGreaterThanOrEqual(80);
    // P5-1b: 株の視点は環と原点の印だけ。遺伝子の出し方の手がかりが出る
    expect(await markIds(page)).toEqual([]);
    const narrow = page.viewportSize()!.width <= 560;
    await expect(page.getByTestId(narrow ? "gene-hint-narrow" : "gene-hint")).toBeVisible();

    await chooseTag(page, SMALL_TAG.gyrA!);
    await expect(page.getByTestId("gene-hint")).toBeHidden();
    await expect(page.getByTestId("gene-hint-narrow")).toBeHidden();
    await pressGene(page, await waitLabel(page, "gyrA"));
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}&gene=b2231&tags=${SMALL_TAG.gyrA}$`));
    await settle(page);
    expect(await focus(page)).toMatch(/^gene:/);
    await expect(page.getByTestId("gene-panel")).toContainText("gyrA");
    await expect(page.getByTestId("scale-bar")).toHaveText(/^\d+ (bp|kbp)/);

    expect(await noReloadHappened(page)).toBe(true);
    expect(errors).toEqual([]);
  });

  test("(b) ズームだけの道: 押さずに、ホイール(スマートフォンはピンチ)だけで lacZ の位置へ寄り続ける", async ({
    page,
  }) => {
    const { errors } = await open(page);
    await markNoReload(page);
    const lacZ = INITIAL.find((g) => g.symbol === "lacZ")!;
    const mid = (lacZ.position.start + lacZ.position.end) / 2;
    let sawL1 = false;
    let reachedL2 = false;
    for (let i = 0; i < 30 && !reachedL2; i++) {
      // 寄る中心は、毎回 lacZ の真ん中の位置に置き直す(画面に収まるように丸める)
      const p = await pointOnChromosome(page, mid);
      const vp = page.viewportSize()!;
      const at = { x: Math.min(vp.width - 20, Math.max(20, p.x)), y: Math.min(vp.height - 20, Math.max(20, p.y)) };
      await zoomAt(page, at, 2);
      await page.waitForTimeout(60);
      const ls = await labels(page);
      // L1: 遺伝子はまだ出ない(環と原点の印だけ。P5-1b)
      if (ls.length === 0 && (await markIds(page)).length === 0) sawL1 = true;
      // L2: lacZ が1つの名前になり、まわりに周辺の遺伝子が並ぶ
      reachedL2 =
        ls.some((l) => l.symbols.length === 1 && l.symbols[0] === "lacZ") && ls.some((l) => l.origin === "neighbor");
    }
    expect(sawL1).toBe(true);
    expect(reachedL2).toBe(true);
    await expect(page.getByTestId("scale-bar")).toHaveText(/^\d+ (bp|kbp)/);
    // 自由なズームでは注目点も URL も変わらない(SPEC.md 4章)
    expect(await focus(page)).toBe("list");
    expect(new URL(page.url()).search).toBe("");
    expect(await noReloadHappened(page)).toBe(true);
    expect(errors).toEqual([]);
  });
});

test.describe("F-02: キャンバスをドラッグ/ズームする → 手順に関係なく自由に動かせる", () => {
  test.use({ reducedMotion: "reduce" });

  /** いまの状態で、ドラッグ・拡大・縮小ができ、注目点と URL は変わらない */
  async function freelyMovable(page: Page, from: { x: number; y: number }) {
    const f = await focus(page);
    const url = page.url();
    const c0 = await camera(page);
    await drag(page, from, 60, 40);
    await expect.poll(async () => (await camera(page)).x - c0.x).toBeCloseTo(60, 0);
    const c1 = await camera(page);
    expect(c1.y - c0.y).toBeCloseTo(40, 0);
    expect(c1.k).toBeCloseTo(c0.k, 6);

    await zoomAt(page, from, 2);
    await expect.poll(async () => (await camera(page)).k / c1.k).toBeGreaterThan(1.6);
    const c2 = await camera(page);
    await zoomAt(page, from, 0.5);
    await expect.poll(async () => (await camera(page)).k / c2.k).toBeLessThan(0.65);

    expect(await focus(page)).toBe(f);
    expect(page.url()).toBe(url);
  }

  test("一覧・株の視点・遺伝子の視点(詳細パネルが開いた状態)のどこでも動かせる", async ({ page }) => {
    const { errors } = await open(page);
    await markNoReload(page);
    const vp = page.viewportSize()!;
    // 一覧: 菌の下の何もない所から
    await freelyMovable(page, { x: vp.width / 2, y: vp.height * 0.85 });

    await open(page);
    await toStrain(page);
    await freelyMovable(page, center(page));

    await open(page);
    await toStrain(page);
    await chooseTag(page, SMALL_TAG.gyrA!);
    await pressGene(page, await waitLabel(page, "gyrA"));
    await settle(page);
    await expect(page.getByTestId("gene-panel")).toBeVisible();
    // パネルの外(地図の見えている部分)で動かす
    await freelyMovable(page, center(page));
    await expect(page.getByTestId("gene-panel")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test.describe("アニメーションあり", () => {
    test.use({ reducedMotion: "no-preference" });

    test("寄るアニメーションの途中でも、触るとそこで止まり、動かせる", async ({ page }) => {
      await open(page);
      await press(page, await bodyCenter(page));
      await expect(page.getByTestId("map")).toHaveAttribute("data-animating", "true");
      const c0 = await camera(page);
      const vp = page.viewportSize()!;
      await drag(page, { x: vp.width / 2, y: vp.height * 0.8 }, -50, -30);
      await expect(page.getByTestId("map")).not.toHaveAttribute("data-animating", /.*/);
      const c1 = await camera(page);
      await page.waitForTimeout(300);
      // 止まった後は、もう勝手に動かない
      expect(await camera(page)).toEqual(c1);
      expect(c1).not.toEqual(c0);
    });
  });

  test("遺伝子の視点から、ズームだけで一覧まで引ける。大きくドラッグしても、動ける範囲で止まる", async ({ page }) => {
    await open(page, `/?strain=${MG}&gene=b2231`);
    await settle(page);
    const at = center(page);
    await zoomAt(page, at, 1e-6);
    await expect.poll(async () => (await camera(page)).k / (await camera(page)).fitK).toBeCloseTo(0.5, 2);
    // いちばん引くと、MG1655 の体が画面に入っている
    const vp = page.viewportSize()!;
    const [x, y, w, h] = await bodyRect(page);
    expect(x! + w!).toBeGreaterThan(0);
    expect(x!).toBeLessThan(vp.width);
    expect(y! + h!).toBeGreaterThan(0);
    expect(y!).toBeLessThan(vp.height);

    // 同じ向きにドラッグし続けると、どこかで止まる(地図が際限なく遠くへ行かない)
    let last = (await camera(page)).x;
    let moved = Infinity;
    for (let i = 0; i < 12 && moved > 0.5; i++) {
      await drag(page, { x: vp.width * 0.2, y: vp.height / 2 }, vp.width * 0.6, 0);
      await page.waitForTimeout(50);
      const now = (await camera(page)).x;
      moved = now - last;
      last = now;
    }
    expect(moved).toBeLessThanOrEqual(0.5);
  });
});

test.describe("F-03: 遺伝子名をクリックする → その遺伝子領域にフォーカスし、詳細が表示される", () => {
  test("gyrA と、「lac ×3」を分けた後の lacZ を押す", async ({ page }) => {
    const { errors } = await open(page);
    await toStrain(page);
    // タグ「DNAトポロジー」と「ラクトース分解」で出す(または)
    await chooseTag(page, SMALL_TAG.gyrA!);
    await chooseTag(page, SMALL_TAG.lacZ!);
    for (const symbol of ["gyrA", "lacZ"]) {
      const g = INITIAL.find((x) => x.symbol === symbol)!;
      if (symbol === "lacZ") {
        // 株の視点へ戻り、まとまり「lac ×3」を押して分ける(URL は変わらない)
        await page.getByTestId("back").click();
        await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
        await settle(page);
        const lac = await waitLabel(page, (s) => s.includes("lacZ"));
        if (lac.symbols.length > 1) {
          await press(page, lac);
          await settle(page);
        }
      }
      await pressGene(page, await waitLabel(page, symbol));
      await expect(page).toHaveURL(new RegExp(`gene=${g.locusTag}&tags=`));
      await settle(page);
      const panel = page.getByTestId("gene-panel");
      await expect(panel).toContainText(g.symbol);
      await expect(panel).toContainText(g.proteinName!);
      await expect(panel).toContainText(g.locusTag);
      await expect(panel).toContainText(expectedPosition(g));
      expect(await geneInFreeArea(page, g)).toBe(true);
    }
    expect(errors).toEqual([]);
  });

  test.describe("初期20遺伝子すべて", () => {
    test.use({ reducedMotion: "reduce" });

    test("URL で開くと、その遺伝子へ寄り、名前・タンパク質名・b番号・位置と鎖が出る。遺伝子はパネルに隠れない", async ({
      page,
    }) => {
      expect(INITIAL).toHaveLength(20);
      const { errors } = await open(page);
      for (const g of INITIAL) {
        await page.goto(`/?strain=${MG}&gene=${g.locusTag}`);
        await expect(page.getByTestId("map")).toHaveAttribute("data-camera", /,/);
        await settle(page);
        const panel = page.getByTestId("gene-panel");
        await expect(panel, g.symbol).toContainText(g.symbol);
        if (g.proteinName) await expect(panel, g.symbol).toContainText(g.proteinName);
        await expect(panel, g.symbol).toContainText(g.locusTag);
        await expect(panel, g.symbol).toContainText(expectedPosition(g));
        expect(await geneInFreeArea(page, g), g.symbol).toBe(true);
        // 注目している遺伝子のラベルが描かれている
        await expect(page.locator('[data-testid="gene-labels"] li[data-focused="true"]'), g.symbol).toHaveAttribute(
          "data-symbols",
          new RegExp(`(^|,)${g.symbol}(,|$)`),
        );
      }
      expect(errors).toEqual([]);
    });
  });
});

test.describe("F-04: MG1655 のプラスミド表示を開く → 「この株にはプラスミドなし」と表示される", () => {
  test("株の視点で、点線の枠の下に文が描かれ、画面の中にある。さらに寄っても崩れない", async ({ page }) => {
    const { errors } = await open(page);
    await toStrain(page);
    // 隣の菌(PCC 6803)のプラスミドの名前も注記なので、MG1655 の分だけを見る
    const note = page.locator(`[data-testid="gene-labels"] li[data-kind="note"][data-replicon^="${MG}:"]`);
    await expect(note).toHaveCount(1);
    await expect(note).toHaveText(NO_PLASMID);
    const rings = await page
      .locator(`li[data-strain="${MG}"]`)
      .evaluate((li: HTMLElement) => (li.dataset.rings ?? "").split(";").map((p) => p.split(",")));
    const frame = rings.find((r) => r[0] === `${MG}:plasmid`)!.map(Number);
    const [, fx, fy, fr] = frame;
    const [nx, ny] = ((await note.getAttribute("data-pos")) ?? "").split(",").map(Number);
    const vp = page.viewportSize()!;
    // 枠の下にあり、画面の中
    expect(ny!).toBeGreaterThan(fy! + fr!);
    expect(Math.abs(nx! - fx!)).toBeLessThan(fr! + 1);
    expect(nx!).toBeGreaterThan(0);
    expect(nx!).toBeLessThan(vp.width);
    expect(ny!).toBeLessThan(vp.height);
    // 文字が画素として描かれている
    let dark = 0;
    for (let dy = -3; dy <= 3; dy += 1.5)
      for (let dx = -40; dx <= 40; dx += 2) {
        const [r, g, b] = await pixel(page, nx! + dx, ny! + dy);
        if (r! + g! + b! < 600) dark++;
      }
    expect(dark).toBeGreaterThan(0);

    // 枠のあたりへさらに寄っても、文は出続けるか消えるかのどちらか(崩れない・エラーにならない)
    await zoomAt(page, { x: fx!, y: fy! }, 4);
    await page.waitForTimeout(200);
    const count = await note.count();
    if (count > 0) await expect(note).toHaveText(NO_PLASMID);
    expect(errors).toEqual([]);
  });
});

test.describe("P2 の完了の定義: 初期20遺伝子がマップ上に表示される", () => {
  // 2026-12-07 P5-1b の読み替え(PLAN.md): 株の視点で最初から出すことはしない。寄るか、タグ・探す・URL で出せる。
  // ここでは、初期20遺伝子が持つタグをすべて選ぶと、20個とも目盛りが出ることを確かめる(URL の tags で開く)
  test("初期20遺伝子のタグをすべて選ぶと、20個とも目盛りが出る(株の視点)", async ({ page }) => {
    const index = JSON.parse(readFileSync(`public/tags/${MG}.json`, "utf8")) as { tags: Record<string, string[]> };
    const tags = Object.entries(index.tags)
      .filter(([, loci]) => INITIAL.some((g) => loci.includes(g.locusTag)))
      .map(([id]) => id);
    await open(page, `/?strain=${MG}&tags=${tags.join(",")}`);
    await settle(page);
    await expect.poll(async () => (await markIds(page)).filter((id) => /^init:[^:]+$/.test(id)).length).toBe(20);
    const marks = new Set(await markIds(page));
    for (const g of INITIAL) expect(marks.has(`init:${g.symbol}`), g.symbol).toBe(true);
  });
});

// 長さの定数が data と合っているか(位置の計算の前提)
test("前提: MG1655 の染色体の長さ", () => {
  const strains = JSON.parse(readFileSync("data/strains.json", "utf8"));
  const list = Array.isArray(strains) ? strains : strains.strains;
  const chr = list
    .flatMap((s: { replicons: { id: string; length: number }[] }) => s.replicons)
    .find((r: { id: string }) => r.id === `${MG}:chr`);
  expect(chr.length).toBe(MG_LENGTH);
});

// 第2株 Synechocystis sp. PCC 6803 の受け入れ確認(PLAN.md P3 の最初のタスク、SPEC.md Q-18)。
// MG1655 の受け入れ確認(acceptance.spec.ts)と同じ F-01〜F-04 を、プラスミドを4本持つ株で確かめる。
// あわせて、このタスクの目的の URL(Kazusa の番号)と「戻る」を確かめる。
// パソコン、スマートフォン縦、スマートフォン横の3通りで流す(playwright.config.ts)。

import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import {
  bodyCenter,
  camera,
  drag,
  focus,
  freeArea,
  labels,
  markNoReload,
  MG,
  noReloadHappened,
  open,
  press,
  pressGene,
  settle,
  showBySearch,
  waitLabel,
  zoomAt,
} from "./helpers.js";

const SYN = "synechocystis-pcc6803";

interface InitialGene {
  symbol: string;
  proteinName: string | null;
  locusTag: string;
  refSeqLocusTag: string;
  repliconId: string;
  position: { start: number; end: number; strand: "+" | "-" };
}

const INITIAL: InitialGene[] = JSON.parse(readFileSync("data/genes_initial.synechocystis-pcc6803.json", "utf8")).genes;
const STRAIN = (
  JSON.parse(readFileSync("data/strains.json", "utf8")).strains as {
    id: string;
    replicons: { id: string; name: string; length: number; kind: string }[];
  }[]
).find((s) => s.id === SYN)!;
const LENGTH = new Map(STRAIN.replicons.map((r) => [r.id, r.length]));
const PLASMIDS = STRAIN.replicons.filter((r) => r.kind === "plasmid");

/** パネルの「位置」の期待値。原点をまたぐ遺伝子(recD2)は、またいだ長さ */
function expectedPosition(g: InitialGene): string {
  const n = (x: number) => x.toLocaleString("en-US");
  const { start, end, strand } = g.position;
  const len = start <= end ? end - start + 1 : LENGTH.get(g.repliconId)! - start + 1 + end;
  return `${n(start)}–${n(end)} / ${strand === "+" ? "+鎖" : "−鎖"} / ${n(len)} bp`;
}

/** PCC 6803 の環(画面上の中心と半径)。DNA 分子の id → 環 */
async function rings(page: Page) {
  const list = await page
    .locator(`li[data-strain="${SYN}"]`)
    .evaluate((li: HTMLElement) => (li.dataset.rings ?? "").split(";").map((p) => p.split(",")));
  return new Map(list.map(([id, x, y, r]) => [id!, { cx: Number(x), cy: Number(y), r: Number(r) }]));
}

/** 環の上の塩基 bp の画面上の位置 */
async function pointOnRing(page: Page, repliconId: string, bp: number) {
  const c = (await rings(page)).get(repliconId)!;
  const a = ((bp - 1) / LENGTH.get(repliconId)!) * 2 * Math.PI;
  return { x: c.cx + c.r * Math.sin(a), y: c.cy - c.r * Math.cos(a) };
}

async function toStrain(page: Page) {
  await press(page, await bodyCenter(page, SYN));
  await expect.poll(() => focus(page)).toBe(`strain:${SYN}`);
  await settle(page);
}

const center = (page: Page) => {
  const a = freeArea(page);
  return { x: a.width / 2, y: a.height / 2 };
};

const gene = (symbol: string) => INITIAL.find((g) => g.symbol === symbol)!;

test.describe("F-01(PCC 6803): 一覧から選び、ズームインを続ける → 画面遷移なしで 環状DNA・プラスミド → 遺伝子フォーカス", () => {
  test("(a) 押していく道: 一覧 → 株(染色体とプラスミド4本)→ プラスミドの遺伝子(詳細パネル)", async ({ page }) => {
    const { errors } = await open(page);
    await markNoReload(page);
    await toStrain(page);
    await expect(page).toHaveURL(new RegExp(`\\?strain=${SYN}$`));
    expect((await rings(page)).size).toBe(5);

    const chrA = gene("chrA");
    // 株の視点は「探す」かタグで選ぶまで遺伝子が出ない(P5-1b)。探す文字は URL に入らない
    await showBySearch(page, "chrA");
    await pressGene(page, await waitLabel(page, "chrA"));
    await expect(page).toHaveURL(new RegExp(`\\?strain=${SYN}&gene=${chrA.locusTag}$`));
    await settle(page);
    const panel = page.getByTestId("gene-panel");
    await expect(panel).toContainText("chrA");
    await expect(panel).toContainText("遺伝子番号(Kazusa)");
    await expect(panel).toContainText("pSYSM");
    await expect(page.getByTestId("scale-bar")).toHaveText(/（pSYSM）/);
    expect(await noReloadHappened(page)).toBe(true);
    expect(errors).toEqual([]);
  });

  test("(b) ズームだけの道: 押さずに、プラスミド pSYSX の rppA の位置へ寄り続ける", async ({ page }) => {
    const { errors } = await open(page);
    await markNoReload(page);
    const rppA = gene("rppA");
    const mid = (rppA.position.start + rppA.position.end) / 2;
    let reachedL2 = false;
    for (let i = 0; i < 40 && !reachedL2; i++) {
      const p = await pointOnRing(page, rppA.repliconId, mid);
      const vp = page.viewportSize()!;
      const at = { x: Math.min(vp.width - 20, Math.max(20, p.x)), y: Math.min(vp.height - 20, Math.max(20, p.y)) };
      await zoomAt(page, at, 2);
      await page.waitForTimeout(60);
      const ls = await labels(page);
      reachedL2 =
        ls.some((l) => l.symbols.length === 1 && l.symbols[0] === "rppA") && ls.some((l) => l.origin === "neighbor");
    }
    expect(reachedL2).toBe(true);
    await expect(page.getByTestId("scale-bar")).toHaveText(/（pSYSX）/);
    expect(await focus(page)).toBe("list");
    expect(new URL(page.url()).search).toBe("");
    expect(await noReloadHappened(page)).toBe(true);
    expect(errors).toEqual([]);
  });
});

test.describe("F-02(PCC 6803): キャンバスをドラッグ/ズームする → 自由に動かせる", () => {
  test.use({ reducedMotion: "reduce" });

  async function freelyMovable(page: Page, from: { x: number; y: number }) {
    const f = await focus(page);
    const url = page.url();
    const c0 = await camera(page);
    await drag(page, from, 60, 40);
    await expect.poll(async () => (await camera(page)).x - c0.x).toBeCloseTo(60, 0);
    const c1 = await camera(page);
    await zoomAt(page, from, 2);
    await expect.poll(async () => (await camera(page)).k / c1.k).toBeGreaterThan(1.6);
    const c2 = await camera(page);
    await zoomAt(page, from, 0.5);
    await expect.poll(async () => (await camera(page)).k / c2.k).toBeLessThan(0.65);
    expect(await focus(page)).toBe(f);
    expect(page.url()).toBe(url);
  }

  test("株の視点と、プラスミドの遺伝子の視点(詳細パネルが開いた状態)で動かせる", async ({ page }) => {
    const { errors } = await open(page, `/?strain=${SYN}`);
    await settle(page);
    await freelyMovable(page, center(page));
    await open(page, `/?strain=${SYN}&gene=${gene("darT").locusTag}`);
    await settle(page);
    await expect(page.getByTestId("gene-panel")).toBeVisible();
    await freelyMovable(page, center(page));
    expect(errors).toEqual([]);
  });
});

test.describe("F-03(PCC 6803): 遺伝子にフォーカスし、詳細が表示される", () => {
  test.use({ reducedMotion: "reduce" });

  test("初期20遺伝子すべてを URL(Kazusa の番号)で開くと、名前・タンパク質名・番号・位置と鎖が出て、遺伝子はパネルに隠れない", async ({
    page,
  }) => {
    expect(INITIAL).toHaveLength(20);
    const { errors } = await open(page);
    for (const g of INITIAL) {
      await page.goto(`/?strain=${SYN}&gene=${g.locusTag}`);
      await expect(page.getByTestId("map")).toHaveAttribute("data-camera", /,/);
      await settle(page);
      const panel = page.getByTestId("gene-panel");
      await expect(panel, g.symbol).toContainText(g.symbol);
      if (g.proteinName) await expect(panel, g.symbol).toContainText(g.proteinName);
      await expect(panel, g.symbol).toContainText(g.locusTag);
      await expect(panel, g.symbol).toContainText(g.refSeqLocusTag);
      await expect(panel, g.symbol).toContainText(expectedPosition(g));
      // 注目している遺伝子のラベルが、パネルが覆う分を除いた画面の中に描かれている
      const focused = page.locator('[data-testid="gene-labels"] li[data-focused="true"]');
      await expect(focused, g.symbol).toHaveAttribute("data-symbols", new RegExp(`(^|,)${g.symbol}(,|$)`));
      await expect(focused, g.symbol).toHaveAttribute("data-replicon", g.repliconId);
      const [x, y, w, h] = ((await focused.getAttribute("data-box")) ?? "").split(",").map(Number);
      const a = freeArea(page);
      expect(x! + w! / 2, g.symbol).toBeGreaterThan(0);
      expect(x! + w! / 2, g.symbol).toBeLessThan(a.width);
      expect(y! + h! / 2, g.symbol).toBeGreaterThan(0);
      expect(y! + h! / 2, g.symbol).toBeLessThan(a.height);
    }
    expect(errors).toEqual([]);
  });

  test("原点をまたぐ recD2(pSYSA): 長さはまたいだ分(1,869 bp)", async ({ page }) => {
    await open(page, `/?strain=${SYN}&gene=sll7106`);
    await settle(page);
    await expect(page.getByTestId("gene-panel")).toContainText("101,524–85 / −鎖 / 1,869 bp");
  });
});

test.describe("F-04(PCC 6803): プラスミドがある株のプラスミド表示", () => {
  test("「プラスミドなし」は出ず、プラスミド4本が重ならずに描かれ、環の中に名前と長さが出る", async ({ page }) => {
    const { errors } = await open(page, `/?strain=${SYN}`);
    await settle(page);
    // 隣の菌(MG1655)の注記が画面に入ることがあるので、この株の DNA 分子の注記だけを見る
    const notes = page.locator(`[data-testid="gene-labels"] li[data-kind="note"][data-replicon^="${SYN}:"]`);
    await expect(notes.filter({ hasText: "プラスミドなし" })).toHaveCount(0);
    const rs = await rings(page);
    const list = [...rs.values()];
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!;
        const b = list[j]!;
        expect(Math.hypot(a.cx - b.cx, a.cy - b.cy)).toBeGreaterThan(a.r + b.r);
      }
    // 名前は、環が小さすぎない(半径 28px 以上)ときだけ出す
    for (const p of PLASMIDS) {
      const ring = rs.get(p.id)!;
      const note = notes.filter({ hasText: new RegExp(`^${p.name} \\d+ kbp$`) });
      if (ring.r >= 28) {
        await expect(note, p.name).toHaveCount(1);
        const [nx, ny] = ((await note.getAttribute("data-pos")) ?? "").split(",").map(Number);
        expect(Math.hypot(nx! - ring.cx, ny! - ring.cy)).toBeLessThan(1);
      } else {
        await expect(note, p.name).toHaveCount(0);
      }
    }
    // パソコンでは4本とも名前が出る
    if (page.viewportSize()!.width >= 1000) await expect(notes).toHaveCount(4);
    expect(errors).toEqual([]);
  });

  test("MG1655 には、今までどおり「この株にはプラスミドなし」が出る", async ({ page }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    await expect(page.locator(`[data-testid="gene-labels"] li[data-kind="note"][data-replicon^="${MG}:"]`)).toHaveText([
      "この株にはプラスミドなし",
    ]);
  });
});

test.describe("URL と「戻る」(PCC 6803)", () => {
  test.use({ reducedMotion: "reduce" });

  test("一覧 → PCC 6803 → 遺伝子と進み、ブラウザの「戻る」で1段ずつ戻る。MG1655 と行き来しても正しく動く", async ({
    page,
  }) => {
    const { errors } = await open(page);
    await toStrain(page);
    await showBySearch(page, "chrA");
    await pressGene(page, await waitLabel(page, "chrA"));
    await expect(page).toHaveURL(new RegExp(`gene=${gene("chrA").locusTag}$`));
    await settle(page);

    await page.goBack();
    await expect.poll(() => focus(page)).toBe(`strain:${SYN}`);
    await expect(page).toHaveURL(new RegExp(`\\?strain=${SYN}$`));
    await expect(page.getByTestId("gene-panel")).toHaveCount(0);
    await page.goBack();
    await expect.poll(() => focus(page)).toBe("list");
    await settle(page);

    // MG1655 へ寄って一覧へ戻り、もう一度 PCC 6803 へ
    await press(page, await bodyCenter(page, MG));
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await settle(page);
    await page.getByTestId("back").click();
    await expect.poll(() => focus(page)).toBe("list");
    await settle(page);
    await toStrain(page);
    await expect(page).toHaveURL(new RegExp(`\\?strain=${SYN}$`));
    await expect(page.getByTestId("back")).toHaveText(/一覧/);
    expect(errors).toEqual([]);
  });

  test("大文字や RefSeq の番号で開いても見つかり、URL は Kazusa の番号に直る", async ({ page }) => {
    for (const q of ["SLL7106", "SGL_RS00625"]) {
      await open(page, `/?strain=${SYN}&gene=${q}`);
      await settle(page);
      await expect(page).toHaveURL(new RegExp(`\\?strain=${SYN}&gene=sll7106$`));
      await expect(page.getByTestId("gene-panel")).toContainText("recD2");
    }
  });

  test("別の株の遺伝子を指した URL は、株のレベルで「見つかりませんでした」", async ({ page }) => {
    await open(page, `/?strain=${SYN}&gene=b0344`);
    await expect.poll(() => focus(page)).toBe(`strain:${SYN}`);
    await expect(page.getByRole("status")).toContainText("この遺伝子は見つかりませんでした");
    await expect(page).toHaveURL(new RegExp(`\\?strain=${SYN}$`));
  });
});
